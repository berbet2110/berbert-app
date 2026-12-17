// Nota fiscal (servidor): cofre do certificado digital A1 e emissão da NFS-e Nacional.
//   { acao: 'certificado-info' }                          -> resumo do certificado guardado (qualquer usuário ativo)
//   { acao: 'certificado-enviar', pfx: base64, senha }    -> valida e guarda o certificado (só administrador)
//   { acao: 'nfse-config' }                               -> parâmetros da NFS-e (qualquer usuário ativo)
//   { acao: 'nfse-salvar-config', config }                -> altera os parâmetros (só administrador)
//   { acao: 'nfse-emitir', clienteId, osId?, valor, descricao } -> monta, assina e envia a DPS; grava em notas (e na OS)
//   { acao: 'nfse-pdf', chave, ambiente }                 -> DANFSe (PDF) oficial da nota (só produção)
//   { acao: 'nfse-xml', chave }                           -> XML autorizado da nota (NFS-e ou NF-e, para o DANFSe/DANFE)
//   { acao: 'nfe-config' } / { acao: 'nfe-salvar-config', config } -> parâmetros da NF-e de venda (SEFAZ-PR)
//   { acao: 'nfe-emitir', clienteId, itens:[...], tPag, infCpl?, osId? } -> monta, assina e envia a NF-e (modelo 55)
//   { acao: 'nfe-cancelar', chave, justificativa }        -> evento de cancelamento na SEFAZ-PR
// A ida e volta com a Receita passa pelo repassador do Vercel (api/sefin.js), porque o servidor da
// Receita pede o certificado no meio da conexão e o Deno não aceita isso.
// O .pfx fica na pasta privada "certificados" e a senha criptografada (AES-GCM com o segredo FISCAL_CHAVE)
// na tabela fiscal_segredos; nenhum dos dois volta para o navegador.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import forge from 'npm:node-forge@1.3.1';
import { montarDPS, assinarDPS, agoraBrasilia } from './dps.ts';
import { montarNFe, assinarNFe, envelopeAutorizacao, eventoCancelamento, pegar, NS_NFE } from './nfe.ts';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const SERVICO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(URL_SB, SERVICO, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Quem está chamando (pelo login do sistema) e se é administrador ativo.
async function usuarioDe(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  if (!data?.user) return null;
  const { data: perfil } = await admin.from('perfis').select('admin, ativo, permissoes').eq('id', data.user.id).single();
  return perfil && perfil.ativo ? { id: data.user.id, admin: perfil.admin, permissoes: perfil.permissoes || [], token } : null;
}

async function chaveAes() {
  const bruto = Uint8Array.from(atob(Deno.env.get('FISCAL_CHAVE')!), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('raw', bruto, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function cifrar(texto: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveAes(), new TextEncoder().encode(texto)));
  return btoa(String.fromCharCode(...iv)) + '.' + btoa(String.fromCharCode(...dados));
}

async function decifrar(t: string) {
  const [iv, d] = t.split('.').map((x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0)));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await chaveAes(), d));
}

// Lê o .pfx: chave privada, certificado do titular, nome, CNPJ (e-CNPJ ICP-Brasil) e validade.
function lerPfx(bytes: Uint8Array, senha: string) {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.binary.raw.encode(bytes)), senha);
  const bags = (tipo: string) => p12.getBags({ bagType: tipo })[tipo] || [];
  const chave = bags(forge.pki.oids.pkcs8ShroudedKeyBag)[0] || bags(forge.pki.oids.keyBag)[0];
  if (!chave) throw new Error('O arquivo não tem a chave privada do certificado.');
  const certs = bags(forge.pki.oids.certBag).map((b: { cert: forge.pki.Certificate }) => b.cert);
  // O certificado do titular é o que combina com a chave privada.
  const pub = forge.pki.setRsaPublicKey(chave.key.n, chave.key.e);
  const titular = certs.find((c: forge.pki.Certificate) => forge.pki.publicKeyToPem(c.publicKey) === forge.pki.publicKeyToPem(pub)) || certs[0];
  const cn = String(titular.subject.getField('CN')?.value || '');
  // e-CNPJ: o CNPJ vem no CN ("RAZAO SOCIAL:00000000000000") ou no campo OID 2.16.76.1.3.3.
  let cnpj = (cn.match(/:(\d{14})$/) || [])[1] || '';
  if (!cnpj) {
    const der = forge.asn1.toDer(forge.pki.certificateToAsn1(titular)).getBytes();
    const oid = forge.asn1.oidToDer('2.16.76.1.3.3').getBytes();
    const i = der.indexOf(oid);
    if (i >= 0) cnpj = (der.slice(i, i + 60).match(/\d{14}/) || [])[0] || '';
  }
  return {
    nome: cn.replace(/:\d{11,14}$/, ''), cnpj,
    validoDe: titular.validity.notBefore.toISOString(), validoAte: titular.validity.notAfter.toISOString(),
    emissor: String(titular.issuer.getField('CN')?.value || ''),
  };
}

// ---------- NFS-e Nacional ----------
const PADRAO_NFSE = {
  ambiente: 2,            // 2 = testes (produção restrita, sem valor fiscal); 1 = produção (nota de verdade)
  serie: 1,               // faixa de série de sistema próprio (a 70000 é do emissor do portal)
  proximo: { '1': 1, '2': 1 },
  aliqSN: 3.73,           // alíquota do Simples Nacional do mês (Anexo IX) — muda todo mês
  // Totais aproximados dos tributos (Lei 12.741/2012), os mesmos das notas feitas no portal.
  pTot: { fed: 13.45, est: 0, mun: 4.78 },
  cTribNac: '071301',
  cNBS: '118032100',
  descricao: 'Dedetização, desinfecção, desinsetização, imunização, higienização, desratização, pulverização e congêneres.',
  infoCompl: 'Inf. Cont.: Dedetizadora Berbert Ltda - Me Banco 756 / Ag 4340 / C/C 24.828 - 2 PIX 04.608.480/0001-29',
  im: '9973',
  informarIM: false,      // o cadastro nacional (CNC) do município não tem a IM; se pedir, a emissão tenta de novo
  cMun: '4104303',        // Campo Mourão
  cnpj: '04608480000129',
  fone: '4435235927',
  email: '',
};
const SEFIN = { '1': 'https://sefin.nfse.gov.br/SefinNacional', '2': 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional' };
const ADN = { '1': 'https://adn.nfse.gov.br', '2': 'https://adn.producaorestrita.nfse.gov.br' };

async function lerConfigNfse() {
  const { data } = await admin.from('config').select('valor').eq('chave', 'nfse').maybeSingle();
  const v = data?.valor || {};
  return { ...PADRAO_NFSE, ...v, proximo: { ...PADRAO_NFSE.proximo, ...(v.proximo || {}) } };
}
async function gravarConfigNfse(cfg: Record<string, unknown>) {
  const r = await admin.from('config').upsert({ chave: 'nfse', valor: cfg });
  if (r.error) throw r.error;
}

// Chave privada e certificado do titular (PEM) a partir do .pfx guardado.
async function certificadoPem() {
  const { data: arq, error } = await admin.storage.from('certificados').download('a1.pfx');
  if (error || !arq) throw new Error('Certificado digital não encontrado. Envie o A1 em Notas fiscais → Configurações da nota.');
  const { data: s } = await admin.from('fiscal_segredos').select('valor').eq('chave', 'senha_a1').single();
  const senha = await decifrar(s!.valor);
  const bytes = new Uint8Array(await arq.arrayBuffer());
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.binary.raw.encode(bytes)), senha);
  const bags = (tipo: string) => p12.getBags({ bagType: tipo })[tipo] || [];
  const chave = bags(forge.pki.oids.pkcs8ShroudedKeyBag)[0] || bags(forge.pki.oids.keyBag)[0];
  const certs = bags(forge.pki.oids.certBag).map((b: { cert: forge.pki.Certificate }) => b.cert);
  const pub = forge.pki.publicKeyToPem(forge.pki.setRsaPublicKey(chave.key.n, chave.key.e));
  const titular = certs.find((c: forge.pki.Certificate) => forge.pki.publicKeyToPem(c.publicKey) === pub) || certs[0];
  if (new Date(titular.validity.notAfter) < new Date()) throw new Error('O certificado digital venceu. Envie o novo em Notas fiscais → Configurações da nota.');
  return { key: forge.pki.privateKeyToPem(chave.key), cert: forge.pki.certificateToPem(titular) };
}

// Ida e volta com a Receita pelo repassador do Vercel.
async function receita(token: string, url: string, metodo = 'GET', corpo?: string, tipo?: string) {
  const pem = await certificadoPem();
  const r = await fetch('https://sistema-berbert.vercel.app/api/sefin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: Deno.env.get('SUPABASE_ANON_KEY')! },
    body: JSON.stringify({ url, metodo, corpo, tipo, ...pem }),
  });
  const j = await r.json().catch(() => ({ erro: 'Resposta inválida do repassador (' + r.status + ').' }));
  if (j.erro) throw new Error(j.erro);
  return j as { status: number; tipo: string; texto?: string; base64?: string };
}

const digitos = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Código IBGE do município do cliente: pelo CEP (ViaCEP) ou pelo nome "Cidade/UF" (IBGE).
async function codigoIbge(cep: string, cidade: string) {
  const c = digitos(cep);
  if (c.length === 8) {
    try {
      const r = await fetch(`https://viacep.com.br/ws/${c}/json/`);
      const j = await r.json();
      if (j?.ibge) return { cMun: String(j.ibge), cep: c, rua: j.logradouro, bairro: j.bairro };
    } catch { /* tenta pelo nome */ }
  }
  const [nome, uf] = String(cidade || '').split(/\s*[\/-]\s*/);
  if (nome) {
    try {
      const url = uf ? `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf.trim()}/municipios`
        : 'https://servicodados.ibge.gov.br/api/v1/localidades/estados/PR/municipios';
      const lista = await (await fetch(url)).json();
      const m = lista.find((x: { nome: string }) => semAcento(x.nome) === semAcento(nome));
      if (m) return { cMun: String(m.id), cep: c };
    } catch { /* sem município */ }
  }
  return null;
}

const ERROS_AJUDA: Record<string, string> = {
  E0120: 'A Receita pediu para não informar a inscrição municipal.',
};

async function emitirNfse(quem: { token: string }, corpo: Record<string, unknown>) {
  const cfg = await lerConfigNfse();
  const amb = String(cfg.ambiente) === '1' ? '1' : '2';
  // A nota pode ser ligada a uma ordem de serviço (opcional) ou avulsa, só com o cliente.
  const osId = String(corpo.osId || '');
  let os: Record<string, any> | null = null;
  if (osId) {
    const { data: linha } = await admin.from('orcamentos').select('dados').eq('id', osId).maybeSingle();
    if (!linha) throw new Error('Ordem de serviço não encontrada.');
    os = linha.dados || {};
    if (os!.nfse?.chave && String(os!.nfse.ambiente) === amb) throw new Error(`Esta ordem já tem a NFS-e nº ${os!.nfse.numero || ''}.`);
  }
  const clienteId = String(os?.clienteId || corpo.clienteId || '');
  if (!clienteId) throw new Error('Escolha o cliente da nota.');
  const { data: cl } = await admin.from('clientes').select('dados').eq('id', clienteId).maybeSingle();
  if (!cl) throw new Error('Cliente não encontrado.');
  const cli = cl?.dados || {};
  const doc = digitos(cli.documento);
  if (doc && doc.length !== 11 && doc.length !== 14) throw new Error('O CPF/CNPJ do cliente está incompleto. Corrija no cadastro do cliente.');
  const valor = Math.round(Number(corpo.valor) * 100) / 100;
  if (!(valor > 0)) throw new Error('O valor da nota precisa ser maior que zero.');
  const loc = await codigoIbge(cli.cep, cli.cidade);
  const toma = doc ? {
    doc, nome: cli.nome, fone: cli.telefone, email: cli.email,
    ...(loc ? { cMun: loc.cMun, cep: loc.cep || '', rua: cli.logradouro || cli.endereco || loc.rua, numero: cli.numero, compl: cli.complemento, bairro: cli.bairro || loc.bairro } : {}),
  } : null;
  if (toma && !toma.cep) { delete (toma as Record<string, unknown>).cMun; }
  const descricao = String(corpo.descricao || '').trim() || cfg.descricao;

  const numero = Number(cfg.proximo[amb]) || 1;
  const tentar = async (comIM: boolean) => {
    const dhEmi = agoraBrasilia();
    // Produção ainda está no leiaute 1.01 antigo (sem finNFSe/indDest); o ambiente de testes já usa o 1.02.
    const versao = cfg.versaoDPS || (amb === '1' ? '1.01' : '1.02');
    const dps = montarDPS({ versao,
      amb: Number(amb), dhEmi, serie: cfg.serie, numero, competencia: dhEmi.slice(0, 10),
      prest: { cnpj: cfg.cnpj, im: comIM ? cfg.im : '', fone: cfg.fone, email: cfg.email, cMun: cfg.cMun },
      toma,
      serv: { cLocPrest: loc?.cMun || cfg.cMun, cTribNac: cfg.cTribNac, descricao, cNBS: cfg.cNBS, infoCompl: cfg.infoCompl },
      valor, aliqSN: cfg.aliqSN, pTot: cfg.pTot,
    });
    const { key, cert } = await certificadoPem();
    const xml = assinarDPS(dps, key, cert, forge, 'sha1', versao);
    const gz = new Uint8Array(await new Response(new Blob([xml]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    let bin = ''; gz.forEach((b) => (bin += String.fromCharCode(b)));
    const r = await receita(quem.token, SEFIN[amb] + '/nfse', 'POST', JSON.stringify({ dpsXmlGZipB64: btoa(bin) }));
    let j: Record<string, any> = {};
    try { j = JSON.parse(r.texto || '{}'); } catch { /* */ }
    return { r, j };
  };
  let { r, j } = await tentar(!!cfg.informarIM);
  const codigos = (j.erros || []).map((e: { Codigo: string }) => e.Codigo);
  if (codigos.includes('E0120') && cfg.informarIM) ({ r, j } = await tentar(false));
  else if (!cfg.informarIM && (j.erros || []).some((e: { Descricao: string }) => /IM do prestador.*(deve|obrigat)/i.test(e.Descricao) && !/não deve/i.test(e.Descricao))) ({ r, j } = await tentar(true));

  if (r.status !== 201 || !j.chaveAcesso) {
    const erros = (j.erros || []).map((e: { Codigo: string; Descricao: string; Complemento?: string }) =>
      `${e.Codigo}: ${e.Descricao}${e.Complemento ? ' (' + e.Complemento + ')' : ''}`);
    throw new Error('A Receita recusou a nota. ' + (erros.join(' | ') || `Resposta ${r.status}: ${(r.texto || '').slice(0, 200)}`));
  }
  // Nota gerada: guarda o XML, avança o número e grava na OS.
  const xmlNota = new TextDecoder().decode(new Uint8Array(await new Response(
    new Blob([Uint8Array.from(atob(j.nfseXmlGZipB64), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
  await admin.storage.from('certificados').upload(`notas/${j.chaveAcesso}.xml`, new Blob([xmlNota], { type: 'application/xml' }), { upsert: true });
  cfg.proximo[amb] = numero + 1;
  await gravarConfigNfse(cfg);
  const nfse = {
    chave: j.chaveAcesso, numero: (xmlNota.match(/<nNFSe>(\d+)<\/nNFSe>/) || [])[1] || '', nDPS: numero, serie: cfg.serie,
    ambiente: Number(amb), valor, emitidaEm: new Date().toISOString(), descricao,
  };
  const agora = new Date().toISOString();
  const nota = { ...nfse, situacao: 'emitida', clienteId, clienteNome: cli.nome || '', clienteDoc: doc, osId: osId || null, osNumero: os?.numero || null };
  const gravou = await admin.from('notas').upsert({ id: nfse.chave, dados: nota, atualizado_em: agora });
  if (gravou.error) console.error('nota não gravada na tabela notas', gravou.error);
  if (os) await admin.from('orcamentos').update({ dados: { ...os, nfse, notaFiscal: 'com' }, atualizado_em: agora }).eq('id', osId);
  return { nfse, nota: { id: nfse.chave, ...nota }, alertas: j.alertas || null };
}

// ---------- NF-e de venda (modelo 55, SEFAZ-PR) ----------
const PADRAO_NFE = {
  ambiente: 2,            // 2 = homologação (sem valor fiscal); 1 = produção
  serie: 1,
  proximo: { '1': 351, '2': 50001 }, // produção continua a numeração do Lira; homologação começa alto (os baixos já foram usados em testes antigos)
  natOp: 'VENDA DE MERCADORIA',
  csosn: '102',           // Simples Nacional sem permissão de crédito (como no sistema anterior)
  tPag: '01',
  infCpl: 'DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL. NAO GERA DIREITO A CREDITO FISCAL DE IPI. Dedetizadora Berbert Ltda - Banco 756 / Ag 4340 / C/C 24.828-2 - PIX 04.608.480/0001-29',
  emit: {
    cnpj: '04608480000129', nome: 'DEDETIZADORA BERBERT LTDA', fantasia: 'BERBERT PEST CONTROL', ie: '9048745404', crt: 1,
    lgr: 'RUA PANAMBI', nro: '3166', bairro: 'JARDIM CIDADE ALTA II', cMun: '4104303', xMun: 'Campo Mourao', uf: 'PR', cep: '87307822', fone: '4435235927',
  },
  respTec: { cnpj: '04608480000129', contato: 'DEDETIZADORA BERBERT', email: 'DDBERBERT@HOTMAIL.COM', fone: '4435235927' },
};
const SEFAZ_PR = {
  '1': { aut: 'https://nfe.sefa.pr.gov.br/nfe/NFeAutorizacao4', evento: 'https://nfe.sefa.pr.gov.br/nfe/NFeRecepcaoEvento4' },
  '2': { aut: 'https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeAutorizacao4', evento: 'https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeRecepcaoEvento4' },
};
const TPAG = new Set(['01', '02', '03', '04', '05', '10', '11', '12', '13', '15', '16', '17', '18', '19', '90', '99']);

async function lerConfigNfe() {
  const { data } = await admin.from('config').select('valor').eq('chave', 'nfe').maybeSingle();
  const v = data?.valor || {};
  return { ...PADRAO_NFE, ...v, proximo: { ...PADRAO_NFE.proximo, ...(v.proximo || {}) }, emit: { ...PADRAO_NFE.emit, ...(v.emit || {}) }, respTec: { ...PADRAO_NFE.respTec, ...(v.respTec || {}) } };
}
async function gravarConfigNfe(cfg: Record<string, unknown>) {
  const r = await admin.from('config').upsert({ chave: 'nfe', valor: cfg });
  if (r.error) throw r.error;
}

// Nome do município sem acento (como a SEFAZ costuma mostrar) a partir do código IBGE.
async function nomeMunicipio(cMun: string) {
  try {
    const j = await (await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${cMun}`)).json();
    const uf = j?.microrregiao?.mesorregiao?.UF?.sigla || j?.['regiao-imediata']?.['regiao-intermediaria']?.UF?.sigla || '';
    return { nome: String(j?.nome || ''), uf };
  } catch { return { nome: '', uf: '' }; }
}

async function soapSefaz(token: string, url: string, envelope: string) {
  const r = await receita(token, url, 'POST', envelope, 'soap');
  const t = r.texto || '';
  if (r.status !== 200 && !/cStat/.test(t)) throw new Error(`A SEFAZ não respondeu agora (HTTP ${r.status}). Tente de novo em alguns minutos.`);
  return t;
}

async function emitirNfe(quem: { token: string }, corpo: Record<string, any>) {
  const cfg = await lerConfigNfe();
  const amb = String(cfg.ambiente) === '1' ? '1' : '2';
  const clienteId = String(corpo.clienteId || '');
  if (!clienteId) throw new Error('Escolha o cliente da nota.');
  const { data: cl } = await admin.from('clientes').select('dados').eq('id', clienteId).maybeSingle();
  if (!cl) throw new Error('Cliente não encontrado.');
  const cli = cl.dados || {};
  const doc = digitos(cli.documento);
  if (doc.length !== 11 && doc.length !== 14) throw new Error('A nota de venda precisa do CPF ou CNPJ do cliente. Corrija no cadastro do cliente.');
  const loc = await codigoIbge(cli.cep, cli.cidade);
  if (!loc) throw new Error('Não achei o município do cliente. Confira o CEP e a cidade no cadastro.');
  const mun = await nomeMunicipio(loc.cMun);
  const itens = (Array.isArray(corpo.itens) ? corpo.itens : []).map((i: any) => ({
    codigo: String(i.codigo || '').slice(0, 60), descricao: String(i.descricao || '').trim(), ncm: digitos(i.ncm),
    unidade: String(i.unidade || 'UN').toUpperCase().slice(0, 6), qtd: Number(i.qtd), valorUnit: Number(i.valorUnit),
  }));
  if (!itens.length) throw new Error('Inclua pelo menos um produto.');
  for (const i of itens) {
    if (!i.descricao) throw new Error('Um dos produtos está sem descrição.');
    if (i.ncm.length !== 8) throw new Error(`O produto "${i.descricao}" está sem NCM válido (8 dígitos). Corrija em Cadastros → Produtos.`);
    if (!(i.qtd > 0) || !(i.valorUnit > 0)) throw new Error(`Confira a quantidade e o preço de "${i.descricao}".`);
  }
  // O campo do cadastro é "RG / Inscrição estadual": só vale como IE para CNPJ (pessoa física nunca leva IE).
  const ieBruto = digitos(cli.ie);
  const ie = doc.length === 14 && ieBruto.length >= 8 && ieBruto.length <= 14 ? ieBruto : '';
  const tPag = String(corpo.tPag || cfg.tPag).padStart(2, '0');
  if (!TPAG.has(tPag)) throw new Error('Forma de pagamento inválida.');
  const infCpl = [String(corpo.infCpl || '').trim(), cfg.infCpl].filter(Boolean).join(' ');
  const { key, cert } = await certificadoPem();

  let numero = Number(cfg.proximo[amb]) || 1;
  let ultimoMotivo = '';
  // O grupo do responsável técnico só vai se a SEFAZ exigir (972): o CNPJ informado precisa estar
  // credenciado na SEFAZ-PR como desenvolvedor, senão ela recusa (974).
  let comRespTec = !!cfg.enviarRespTec;
  // CSRT (código de segurança do responsável técnico, dado pela SEFAZ no credenciamento): fica cifrado.
  const { data: segCsrt } = await admin.from('fiscal_segredos').select('valor').eq('chave', 'csrt').maybeSingle();
  const csrt = segCsrt?.valor ? await decifrar(segCsrt.valor) : '';
  const respTec = { ...cfg.respTec, ...(csrt && cfg.respTec?.idCSRT ? {
    hashCSRT: (ch: string) => { const h = forge.md.sha1.create(); h.update(csrt + ch, 'utf8'); return forge.util.encode64(h.digest().getBytes()); },
  } : {}) };
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    const dhEmi = agoraBrasilia();
    const cNF = String(Math.floor(10000000 + Math.random() * 89999999));
    const n = montarNFe({
      amb: Number(amb), dhEmi, serie: cfg.serie, nNF: numero, cNF, natOp: cfg.natOp, csosn: cfg.csosn, emit: cfg.emit,
      dest: { doc, nome: cli.nome, ie, lgr: cli.logradouro || cli.endereco || loc.rua, nro: cli.numero, cpl: cli.complemento,
        bairro: cli.bairro || loc.bairro, cMun: loc.cMun, xMun: mun.nome || String(cli.cidade || '').split(/[\/-]/)[0], uf: mun.uf || 'PR', cep: loc.cep, fone: cli.telefone, email: cli.email },
      itens, pag: { tPag, indPag: 0 }, infCpl, respTec: comRespTec ? respTec : null,
    });
    const nfe = assinarNFe(n, key, cert, forge);
    const resp = await soapSefaz(quem.token, SEFAZ_PR[amb].aut, envelopeAutorizacao(nfe, String(Date.now()).slice(-15)));
    const cLote = pegar(resp, 'cStat');
    const prot = (resp.match(/<protNFe[\s\S]*?<\/protNFe>/) || [])[0] || '';
    const cStat = prot ? pegar(prot, 'cStat') : cLote;
    const xMotivo = prot ? pegar(prot, 'xMotivo') : pegar(resp, 'xMotivo');
    // Número já usado (duplicidade): pula para o próximo e tenta de novo.
    if (['204', '539'].includes(cStat)) {
      ultimoMotivo = `${cStat}: ${xMotivo}`;
      numero++;
      cfg.proximo[amb] = numero;      // guarda o avanço, para a próxima tentativa não repetir os mesmos números
      await gravarConfigNfe(cfg);
      continue;
    }
    if (cStat === '972' && !comRespTec) { comRespTec = true; continue; }
    if (['974', '975', '976', '977', '978'].includes(cStat)) throw new Error(`A SEFAZ-PR recusou o responsável técnico (${cStat}: ${xMotivo}). Confira em Notas fiscais → Configurações da nota → Responsável técnico (CNPJ credenciado, ID e código CSRT).`);
    if (cStat !== '100') throw new Error(`A SEFAZ recusou a nota. ${cStat}: ${xMotivo || resp.slice(0, 300)}`);
    const nProt = pegar(prot, 'nProt');
    const protOk = /<protNFe[^>]*xmlns=/.test(prot) ? prot : prot.replace(/^<protNFe/, `<protNFe xmlns="${NS_NFE}"`);
    const proc = `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="${NS_NFE}" versao="4.00">${nfe}${protOk}</nfeProc>`;
    await admin.storage.from('certificados').upload(`notas/${n.chave}.xml`, new Blob([proc], { type: 'application/xml' }), { upsert: true });
    cfg.proximo[amb] = numero + 1;
    await gravarConfigNfe(cfg);
    const agora = new Date().toISOString();
    const nota = {
      tipo: 'nfe', chave: n.chave, numero: String(numero), serie: cfg.serie, ambiente: Number(amb), valor: n.vNF, emitidaEm: agora,
      protocolo: nProt, descricao: itens.map((i: any) => `${i.qtd} ${i.unidade} ${i.descricao}`).join('; '), itens, tPag,
      situacao: 'emitida', clienteId, clienteNome: cli.nome || '', clienteDoc: doc, osId: corpo.osId || null, osNumero: corpo.osNumero || null,
    };
    const gravou = await admin.from('notas').upsert({ id: n.chave, dados: nota, atualizado_em: agora });
    if (gravou.error) console.error('nota não gravada na tabela notas', gravou.error);
    return { nota: { id: n.chave, ...nota } };
  }
  throw new Error(`A SEFAZ diz que os números até o ${numero - 1} já foram usados (${ultimoMotivo}). Ajuste o "próximo número" em Notas fiscais → Configurações da nota e tente de novo.`);
}

async function cancelarNfe(quem: { token: string }, corpo: Record<string, any>) {
  const chave = digitos(corpo.chave);
  const just = String(corpo.justificativa || '').trim();
  if (just.length < 15) throw new Error('Escreva o motivo do cancelamento (mínimo 15 letras).');
  const { data: linha } = await admin.from('notas').select('dados').eq('id', chave).maybeSingle();
  const nota = linha?.dados;
  if (!nota || nota.tipo !== 'nfe') throw new Error('Nota de venda não encontrada.');
  if (nota.situacao === 'cancelada') throw new Error('Esta nota já está cancelada.');
  const cfg = await lerConfigNfe();
  const { key, cert } = await certificadoPem();
  const amb = String(nota.ambiente) === '1' ? '1' : '2';
  const ev = eventoCancelamento({ amb, cnpj: cfg.emit.cnpj, chave, nProt: nota.protocolo, xJust: just, dhEvento: agoraBrasilia(30) }, key, cert, forge);
  const resp = await soapSefaz(quem.token, SEFAZ_PR[amb].evento, ev.soap);
  const ret = (resp.match(/<retEvento[\s\S]*?<\/retEvento>/) || [])[0] || resp;
  const cStat = pegar(ret, 'cStat');
  if (!['135', '155'].includes(cStat)) throw new Error(`A SEFAZ não cancelou. ${cStat}: ${pegar(ret, 'xMotivo') || pegar(resp, 'xMotivo')}`);
  const agora = new Date().toISOString();
  const nova = { ...nota, situacao: 'cancelada', canceladaEm: agora, motivoCancelamento: just, protocoloCancelamento: pegar(ret, 'nProt') };
  await admin.from('notas').upsert({ id: chave, dados: nova, atualizado_em: agora });
  await admin.storage.from('certificados').upload(`notas/${chave}-canc.xml`, new Blob([`<?xml version="1.0" encoding="UTF-8"?><procEventoNFe xmlns="${NS_NFE}" versao="1.00">${ev.evento}${ret}</procEventoNFe>`], { type: 'application/xml' }), { upsert: true });
  return { nota: { id: chave, ...nova } };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const quem = await usuarioDe(req);
    if (!quem) return resposta({ erro: 'Faça login no sistema.' }, 401);
    const corpo = await req.json().catch(() => ({}));

    if (corpo.acao === 'certificado-info') {
      const { data } = await admin.from('config').select('valor').eq('chave', 'certificado_info').maybeSingle();
      return resposta({ certificado: data?.valor || null });
    }

    if (corpo.acao === 'certificado-enviar') {
      if (!quem.admin) return resposta({ erro: 'Só o administrador pode enviar o certificado.' }, 403);
      const senha = String(corpo.senha || '');
      const bytes = Uint8Array.from(atob(String(corpo.pfx || '')), (c) => c.charCodeAt(0));
      if (!bytes.length || bytes.length > 100_000) return resposta({ erro: 'Arquivo de certificado inválido.' }, 400);
      let info;
      try { info = lerPfx(bytes, senha); } catch (e) {
        const m = String(e);
        return resposta({ erro: /password|MAC|Invalid/i.test(m) ? 'Senha do certificado incorreta.' : 'Não foi possível ler o certificado: ' + m.slice(0, 160) }, 400);
      }
      if (new Date(info.validoAte) < new Date()) return resposta({ erro: `Este certificado venceu em ${info.validoAte.slice(0, 10).split('-').reverse().join('/')}.` }, 400);
      const up = await admin.storage.from('certificados').upload('a1.pfx', bytes, { upsert: true, contentType: 'application/x-pkcs12' });
      if (up.error) throw up.error;
      const seg = await admin.from('fiscal_segredos').upsert({ chave: 'senha_a1', valor: await cifrar(senha), atualizado_em: new Date().toISOString() });
      if (seg.error) throw seg.error;
      const resumo = { ...info, enviadoEm: new Date().toISOString() };
      const cfg = await admin.from('config').upsert({ chave: 'certificado_info', valor: resumo });
      if (cfg.error) throw cfg.error;
      return resposta({ certificado: resumo });
    }

    if (corpo.acao === 'nfse-config') {
      const cfg = await lerConfigNfse();
      return resposta({ config: cfg });
    }

    if (corpo.acao === 'nfse-salvar-config') {
      if (!quem.admin) return resposta({ erro: 'Só o administrador pode alterar os dados da nota fiscal.' }, 403);
      const atual = await lerConfigNfse();
      const n = corpo.config || {};
      const novo = { ...atual };
      if (n.ambiente !== undefined) novo.ambiente = String(n.ambiente) === '1' ? 1 : 2;
      if (n.aliqSN !== undefined) {
        const a = Number(String(n.aliqSN).replace(',', '.'));
        if (!(a >= 0 && a <= 33)) return resposta({ erro: 'Alíquota do Simples inválida.' }, 400);
        novo.aliqSN = a;
      }
      if (n.pTot && typeof n.pTot === 'object') {
        const pc = (v: unknown) => Math.max(0, Math.min(99.99, Number(String(v ?? 0).replace(',', '.')) || 0));
        novo.pTot = { fed: pc(n.pTot.fed), est: pc(n.pTot.est), mun: pc(n.pTot.mun) };
      }
      for (const k of ['descricao', 'infoCompl', 'email'] as const) if (typeof n[k] === 'string') novo[k] = n[k].trim().slice(0, 2000);
      if (n.proximo && typeof n.proximo === 'object') for (const a of ['1', '2']) if (Number(n.proximo[a]) >= 1) novo.proximo[a] = Math.floor(Number(n.proximo[a]));
      await gravarConfigNfse(novo);
      return resposta({ config: novo });
    }

    if (corpo.acao === 'nfse-emitir') {
      if (!quem.admin && !quem.permissoes.includes('notas'))
        return resposta({ erro: 'Você não tem permissão para emitir nota fiscal.' }, 403);
      try { return resposta(await emitirNfse(quem, corpo)); } catch (e) { return resposta({ erro: String(e?.message || e) }, 400); }
    }

    if (corpo.acao === 'nfe-config') return resposta({ config: await lerConfigNfe() });

    if (corpo.acao === 'nfe-salvar-config') {
      if (!quem.admin) return resposta({ erro: 'Só o administrador pode alterar os dados da nota fiscal.' }, 403);
      const novo = await lerConfigNfe();
      const n = corpo.config || {};
      if (n.ambiente !== undefined) novo.ambiente = String(n.ambiente) === '1' ? 1 : 2;
      if (n.proximo && typeof n.proximo === 'object') for (const a of ['1', '2']) if (Number(n.proximo[a]) >= 1) novo.proximo[a] = Math.floor(Number(n.proximo[a]));
      if (typeof n.infCpl === 'string') novo.infCpl = n.infCpl.trim().slice(0, 2000);
      if (typeof n.natOp === 'string' && n.natOp.trim()) novo.natOp = n.natOp.trim().slice(0, 60);
      if (n.tPag && TPAG.has(String(n.tPag))) novo.tPag = String(n.tPag);
      if (n.respTec && typeof n.respTec === 'object') {
        const r = n.respTec;
        novo.respTec = { cnpj: digitos(r.cnpj).slice(0, 14), contato: String(r.contato || '').trim().slice(0, 60),
          email: String(r.email || '').trim().slice(0, 60), fone: digitos(r.fone).slice(0, 14), idCSRT: digitos(r.idCSRT).slice(0, 2) };
        novo.enviarRespTec = !!n.enviarRespTec;
      }
      if (typeof n.csrt === 'string' && n.csrt.trim()) {
        const seg = await admin.from('fiscal_segredos').upsert({ chave: 'csrt', valor: await cifrar(n.csrt.trim()), atualizado_em: new Date().toISOString() });
        if (seg.error) throw seg.error;
        novo.temCSRT = true;
      }
      await gravarConfigNfe(novo);
      return resposta({ config: novo });
    }

    if (corpo.acao === 'nfe-emitir' || corpo.acao === 'nfe-cancelar') {
      if (!quem.admin && !quem.permissoes.includes('notas'))
        return resposta({ erro: 'Você não tem permissão para emitir nota fiscal.' }, 403);
      try { return resposta(corpo.acao === 'nfe-emitir' ? await emitirNfe(quem, corpo) : await cancelarNfe(quem, corpo)); }
      catch (e) { return resposta({ erro: String(e?.message || e) }, 400); }
    }

    if (corpo.acao === 'nfse-xml') {
      const chave = String(corpo.chave || '').replace(/[^0-9A-Za-z]/g, '');
      if (chave.length !== 50 && chave.length !== 44) return resposta({ erro: 'Chave da nota inválida.' }, 400);
      const { data: arq, error } = await admin.storage.from('certificados').download(`notas/${chave}.xml`);
      if (error || !arq) return resposta({ erro: 'XML da nota não encontrado.' }, 404);
      return resposta({ xml: await arq.text() });
    }

    if (corpo.acao === 'nfse-pdf') {
      const chave = String(corpo.chave || '').replace(/[^0-9A-Za-z]/g, '');
      if (chave.length !== 50) return resposta({ erro: 'Chave da nota inválida.' }, 400);
      const amb = String(corpo.ambiente) === '1' ? '1' : '2';
      const r = await receita(quem.token, `${ADN[amb]}/danfse/${chave}`);
      if (r.status !== 200 || !r.base64) return resposta({ erro: `A Receita não devolveu o PDF agora (${r.status}). Tente de novo em alguns minutos.`, detalhe: (r.texto || '').slice(0, 300) }, 502);
      return resposta({ pdf: r.base64 });
    }

    return resposta({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    return resposta({ erro: 'Erro no servidor: ' + String(e?.message || e).slice(0, 200) }, 500);
  }
});
