// deno-lint-ignore-file no-explicit-any
// Monta e assina a NF-e (modelo 55, leiaute 4.00) de venda de mercadoria — empresa do Simples Nacional.
// Serve no Node (testes) e no Deno (função do Supabase): recebe o node-forge por parâmetro.

// Texto como a canonização (C14N) escreve: só &, < e > viram entidades. Aspas ficam como estão,
// senão o resumo (digest) calculado aqui não bate com o da SEFAZ.
const esc = (s: unknown) => String(s ?? '')
  .normalize('NFC').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const so = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const tag = (nome: string, valor: unknown) => (valor === undefined || valor === null || String(valor).trim() === '' ? '' : `<${nome}>${esc(valor)}</${nome}>`);
const grupo = (nome: string, miolo: string) => (miolo ? `<${nome}>${miolo}</${nome}>` : '');
const d2 = (v: unknown) => (Math.round(Number(v || 0) * 100) / 100).toFixed(2);
const d4 = (v: unknown) => Number(v || 0).toFixed(4);
const corta = (s: unknown, n: number) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, n);

// Só o miolo base64 do certificado (ignora cabeçalhos/atributos que alguns PEM trazem).
const certBase64 = (pem: string) => ((pem.match(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/) || [])[1] || pem).replace(/\s+/g, '');

export const NS_NFE = 'http://www.portalfiscal.inf.br/nfe';
const NS_DS = 'http://www.w3.org/2000/09/xmldsig#';
export const HOMOLOG_NOME = 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';

// Dígito verificador da chave de acesso (módulo 11, pesos 2..9 da direita para a esquerda).
export function dvChave(c43: string) {
  let soma = 0, peso = 2;
  for (let i = c43.length - 1; i >= 0; i--) { soma += Number(c43[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

export function chaveNFe({ cUF, dhEmi, cnpj, serie, nNF, tpEmis = 1, cNF }: { cUF: string; dhEmi: string; cnpj: string; serie: number; nNF: number; tpEmis?: number; cNF: string }) {
  const aamm = dhEmi.slice(2, 4) + dhEmi.slice(5, 7);
  const c43 = cUF + aamm + so(cnpj).padStart(14, '0') + '55' + String(serie).padStart(3, '0') + String(nNF).padStart(9, '0') + String(tpEmis) + cNF;
  return c43 + dvChave(c43);
}

// d = { amb, dhEmi, serie, nNF, cNF, natOp, emit:{cnpj,nome,fantasia,ie,crt,lgr,nro,bairro,cMun,xMun,uf,cep,fone},
//       dest:{doc,nome,ie,lgr,nro,cpl,bairro,cMun,xMun,uf,cep,fone,email},
//       itens:[{codigo,descricao,ncm,cfop,unidade,qtd,valorUnit}], pag:{tPag,indPag}, infCpl, respTec:{cnpj,contato,email,fone} }
export function montarNFe(d: any) {
  const e = d.emit, t = d.dest || {};
  const interno = !t.uf || t.uf === e.uf;
  const chave = chaveNFe({ cUF: '41', dhEmi: d.dhEmi, cnpj: e.cnpj, serie: d.serie, nNF: d.nNF, cNF: d.cNF });
  const docT = so(t.doc);
  const ieT = so(t.ie);
  // Destinatário com IE = contribuinte (1); sem IE = não contribuinte (9), consumidor final.
  const indIEDest = ieT ? 1 : 9;
  const indFinal = ieT ? 0 : 1;
  const nomeDest = d.amb === 2 ? HOMOLOG_NOME : corta(t.nome, 60);

  const ide =
    tag('cUF', '41') + tag('cNF', d.cNF) + tag('natOp', corta(d.natOp || 'VENDA DE MERCADORIA', 60)) + tag('mod', 55) +
    tag('serie', d.serie) + tag('nNF', d.nNF) + tag('dhEmi', d.dhEmi) + tag('dhSaiEnt', d.dhEmi) + tag('tpNF', 1) +
    tag('idDest', interno ? 1 : 2) + tag('cMunFG', e.cMun) + tag('tpImp', 1) + tag('tpEmis', 1) + tag('cDV', chave.slice(-1)) +
    tag('tpAmb', d.amb) + tag('finNFe', 1) + tag('indFinal', indFinal) + tag('indPres', d.indPres || 1) +
    tag('procEmi', 0) + tag('verProc', 'SistemaBerbert1.0');

  const emit =
    tag('CNPJ', so(e.cnpj)) + tag('xNome', corta(e.nome, 60)) + tag('xFant', corta(e.fantasia, 60)) +
    grupo('enderEmit', tag('xLgr', corta(e.lgr, 60)) + tag('nro', corta(e.nro, 60)) + tag('xBairro', corta(e.bairro, 60)) +
      tag('cMun', e.cMun) + tag('xMun', corta(e.xMun, 60)) + tag('UF', e.uf) + tag('CEP', so(e.cep)) +
      tag('cPais', 1058) + tag('xPais', 'BRASIL') + tag('fone', so(e.fone))) +
    tag('IE', so(e.ie)) + tag('CRT', e.crt || 1);

  const dest = docT ? grupo('dest',
    (docT.length === 14 ? tag('CNPJ', docT) : tag('CPF', docT)) + tag('xNome', nomeDest) +
    grupo('enderDest', tag('xLgr', corta(t.lgr || 'NAO INFORMADO', 60)) + tag('nro', corta(t.nro || 'S/N', 60)) + tag('xCpl', corta(t.cpl, 60)) +
      tag('xBairro', corta(t.bairro || 'NAO INFORMADO', 60)) + tag('cMun', t.cMun) + tag('xMun', corta(t.xMun, 60)) + tag('UF', t.uf) +
      tag('CEP', so(t.cep)) + tag('cPais', 1058) + tag('xPais', 'BRASIL') + tag('fone', so(t.fone).slice(-11) || undefined)) +
    tag('indIEDest', indIEDest) + (ieT ? tag('IE', ieT) : '') + tag('email', corta(t.email, 60))) : '';

  let vProd = 0;
  const det = (d.itens || []).map((it: any, i: number) => {
    const v = Math.round(Number(it.qtd) * Number(it.valorUnit) * 100) / 100;
    vProd += v;
    const prod =
      tag('cProd', corta(it.codigo || String(i + 1), 60)) + tag('cEAN', 'SEM GTIN') + tag('xProd', corta(i === 0 && d.amb === 2 ? HOMOLOG_NOME.replace('NF-E', 'NOTA FISCAL') : it.descricao, 120)) +
      tag('NCM', so(it.ncm)) + tag('CFOP', it.cfop || (interno ? '5102' : '6102')) + tag('uCom', corta(it.unidade || 'UN', 6)) +
      tag('qCom', d4(it.qtd)) + tag('vUnCom', Number(it.valorUnit).toFixed(4)) + tag('vProd', d2(v)) +
      tag('cEANTrib', 'SEM GTIN') + tag('uTrib', corta(it.unidade || 'UN', 6)) + tag('qTrib', d4(it.qtd)) +
      tag('vUnTrib', Number(it.valorUnit).toFixed(4)) + tag('indTot', 1);
    const imposto =
      grupo('ICMS', grupo('ICMSSN102', tag('orig', 0) + tag('CSOSN', d.csosn || '102'))) +
      grupo('PIS', grupo('PISOutr', tag('CST', '99') + tag('vBC', '0.00') + tag('pPIS', '0.0000') + tag('vPIS', '0.00'))) +
      grupo('COFINS', grupo('COFINSOutr', tag('CST', '99') + tag('vBC', '0.00') + tag('pCOFINS', '0.0000') + tag('vCOFINS', '0.00')));
    return `<det nItem="${i + 1}">${grupo('prod', prod)}${grupo('imposto', imposto)}</det>`;
  }).join('');
  vProd = Math.round(vProd * 100) / 100;

  const zeros = (ns: string[]) => ns.map((n) => tag(n, '0.00')).join('');
  const total = grupo('ICMSTot',
    zeros(['vBC', 'vICMS', 'vICMSDeson', 'vFCP', 'vBCST', 'vST', 'vFCPST', 'vFCPSTRet']) + tag('vProd', d2(vProd)) +
    zeros(['vFrete', 'vSeg', 'vDesc', 'vII', 'vIPI', 'vIPIDevol', 'vPIS', 'vCOFINS', 'vOutro']) + tag('vNF', d2(vProd)));

  const p = d.pag || {};
  const tPag = String(p.tPag || '01').padStart(2, '0');
  const pag = tPag === '90'
    ? grupo('detPag', tag('tPag', '90') + tag('vPag', '0.00'))
    : grupo('detPag', tag('indPag', p.indPag ?? 0) + tag('tPag', tPag) + (tPag === '99' ? tag('xPag', corta(p.xPag || 'OUTROS', 60)) : '') + tag('vPag', d2(vProd)));

  const r = d.respTec;
  const inf =
    `<infNFe Id="NFe${chave}" versao="4.00">` +
    grupo('ide', ide) + grupo('emit', emit) + dest + det +
    grupo('total', total) + grupo('transp', tag('modFrete', 9)) + grupo('pag', pag) +
    grupo('infAdic', tag('infCpl', corta(d.infCpl, 5000))) +
    (r ? grupo('infRespTec', tag('CNPJ', so(r.cnpj)) + tag('xContato', corta(r.contato, 60)) + tag('email', corta(r.email, 60)) + tag('fone', so(r.fone)) +
      (r.idCSRT && r.hashCSRT ? tag('idCSRT', String(r.idCSRT).padStart(2, '0')) + tag('hashCSRT', r.hashCSRT(chave)) : '')) : '') +
    `</infNFe>`;
  return { chave, inf, vNF: vProd };
}

// Assinatura XMLDSig envelopada no infNFe (C14N inclusivo, RSA-SHA1, como pede a SEFAZ).
// O XML é gerado sem espaços entre as tags, então o texto canônico do infNFe é ele mesmo com o
// namespace herdado do <NFe> (namespaces vêm antes dos atributos; Id antes de versao).
export function assinarNFe({ chave, inf }: { chave: string; inf: string }, keyPem: string, certPem: string, forge: any) {
  const canon = inf.replace(/^<infNFe /, `<infNFe xmlns="${NS_NFE}" `);
  const h = forge.md.sha1.create(); h.update(canon, 'utf8');
  const digest = forge.util.encode64(h.digest().getBytes());
  const signedInfo = (ns: string) =>
    `<SignedInfo${ns}><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>` +
    `<Reference URI="#NFe${chave}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>` +
    `<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const key = forge.pki.privateKeyFromPem(keyPem);
  const hs = forge.md.sha1.create(); hs.update(signedInfo(` xmlns="${NS_DS}"`), 'utf8');
  const sig = forge.util.encode64(key.sign(hs));
  const certB64 = certBase64(certPem);
  return `<NFe xmlns="${NS_NFE}">${inf}<Signature xmlns="${NS_DS}">${signedInfo('')}<SignatureValue>${sig}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${certB64}</X509Certificate></X509Data></KeyInfo></Signature></NFe>`;
}

// Envelope SOAP 1.2 do lote (síncrono, uma nota).
export function envelopeAutorizacao(nfeAssinada: string, idLote: string) {
  return `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>` +
    `<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4">` +
    `<enviNFe xmlns="${NS_NFE}" versao="4.00"><idLote>${idLote}</idLote><indSinc>1</indSinc>${nfeAssinada}</enviNFe>` +
    `</nfeDadosMsg></soap12:Body></soap12:Envelope>`;
}

// Evento de cancelamento (110111): monta e assina o infEvento.
export function eventoCancelamento({ amb, cnpj, chave, nProt, xJust, dhEvento }: any, keyPem: string, certPem: string, forge: any) {
  const id = `ID110111${chave}01`;
  const inf = `<infEvento Id="${id}">` + tag('cOrgao', '41') + tag('tpAmb', amb) + tag('CNPJ', so(cnpj)) + tag('chNFe', chave) +
    tag('dhEvento', dhEvento) + tag('tpEvento', '110111') + tag('nSeqEvento', 1) + tag('verEvento', '1.00') +
    `<detEvento versao="1.00">${tag('descEvento', 'Cancelamento')}${tag('nProt', nProt)}${tag('xJust', corta(xJust, 255))}</detEvento></infEvento>`;
  const canon = inf.replace(/^<infEvento /, `<infEvento xmlns="${NS_NFE}" `);
  const h = forge.md.sha1.create(); h.update(canon, 'utf8');
  const digest = forge.util.encode64(h.digest().getBytes());
  const signedInfo = (ns: string) =>
    `<SignedInfo${ns}><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>` +
    `<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const key = forge.pki.privateKeyFromPem(keyPem);
  const hs = forge.md.sha1.create(); hs.update(signedInfo(` xmlns="${NS_DS}"`), 'utf8');
  const sig = forge.util.encode64(key.sign(hs));
  const certB64 = certBase64(certPem);
  const evento = `<evento xmlns="${NS_NFE}" versao="1.00">${inf}<Signature xmlns="${NS_DS}">${signedInfo('')}<SignatureValue>${sig}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${certB64}</X509Certificate></X509Data></KeyInfo></Signature></evento>`;
  const soap = `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>` +
    `<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">` +
    `<envEvento xmlns="${NS_NFE}" versao="1.00"><idLote>${Date.now().toString().slice(-15)}</idLote>${evento}</envEvento>` +
    `</nfeDadosMsg></soap12:Body></soap12:Envelope>`;
  return { evento, soap };
}

// Pega o conteúdo de uma tag simples (primeira ocorrência).
export const pegar = (xml: string, nome: string) => (xml.match(new RegExp(`<(?:\\w+:)?${nome}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${nome}>`)) || [])[1] || '';
