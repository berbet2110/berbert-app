// deno-lint-ignore-file no-explicit-any
// Monta e assina a DPS (Declaração de Prestação de Serviço) da NFS-e Nacional.
// Serve no Node (testes) e no Deno (função do Supabase): recebe o node-forge por parâmetro.

const esc = (s: unknown) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const so = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const tag = (nome: string, valor: unknown) => (valor === undefined || valor === null || valor === '' ? '' : `<${nome}>${esc(valor)}</${nome}>`);
const grupo = (nome: string, miolo: string) => (miolo ? `<${nome}>${miolo}</${nome}>` : '');

// d = { amb, dhEmi, serie, numero, competencia, prest:{cnpj, im, fone, email, cMun},
//       toma:{doc, nome, cMun, cep, rua, numero, compl, bairro, fone, email},
//       serv:{cLocPrest, cTribNac, descricao, cNBS, infoCompl}, valor, aliqSN }
export function montarDPS(d: any) {
  const cnpj = so(d.prest.cnpj);
  const id = 'DPS' + d.prest.cMun + '2' + cnpj.padStart(14, '0') + String(d.serie).padStart(5, '0') + String(d.numero).padStart(15, '0');
  // Leiaute 1.01 usado hoje na produção: ainda sem finNFSe e indDest (campos da reforma tributária).
  const antigo = d.versao === '1.01';
  const t = d.toma || {};
  const docT = so(t.doc);
  const endT = t.cep && t.cMun
    ? grupo('end', grupo('endNac', tag('cMun', t.cMun) + tag('CEP', so(t.cep))) + tag('xLgr', t.rua || 'Não informado') + tag('nro', t.numero || 'S/N') + tag('xCpl', t.compl) + tag('xBairro', t.bairro || 'Não informado'))
    : '';
  const toma = docT
    ? grupo('toma', (docT.length === 14 ? tag('CNPJ', docT) : tag('CPF', docT)) + tag('xNome', t.nome) + endT + tag('fone', so(t.fone).slice(-11) || undefined) + tag('email', t.email))
    : '';
  const infoCompl = d.serv.infoCompl ? grupo('infoCompl', tag('xInfComp', String(d.serv.infoCompl).slice(0, 2000))) : '';
  const inf =
    `<infDPS Id="${id}">` +
    tag('tpAmb', d.amb) + tag('dhEmi', d.dhEmi) + tag('verAplic', 'SistemaBerbert1.0') +
    tag('serie', d.serie) + tag('nDPS', d.numero) + tag('dCompet', d.competencia) +
    tag('tpEmit', 1) + (antigo ? '' : tag('finNFSe', 0)) + tag('cLocEmi', d.prest.cMun) +
    grupo('prest', tag('CNPJ', cnpj) + tag('IM', d.prest.im) + tag('fone', so(d.prest.fone)) + tag('email', d.prest.email) +
      grupo('regTrib', tag('opSimpNac', 3) + tag('regApTribSN', 1) + tag('regEspTrib', 0))) +
    toma +
    (antigo ? '' : tag('indDest', 0)) +
    grupo('serv',
      grupo('locPrest', tag('cLocPrestacao', d.serv.cLocPrest)) +
      grupo('cServ', tag('cTribNac', so(d.serv.cTribNac)) + (antigo
        ? tag('xDescServ', d.serv.descricao) + tag('cNBS', so(d.serv.cNBS))
        : tag('cNBS', so(d.serv.cNBS)) + tag('xDescServ', d.serv.descricao))) +
      infoCompl) +
    grupo('valores',
      grupo('vServPrest', tag('vServ', Number(d.valor).toFixed(2))) +
      grupo('trib',
        grupo('tribMun', tag('tribISSQN', 1) + tag('tpRetISSQN', 1)) +
        grupo('totTrib', d.pTot
          ? grupo('pTotTrib', tag('pTotTribFed', Number(d.pTot.fed).toFixed(2)) + tag('pTotTribEst', Number(d.pTot.est).toFixed(2)) + tag('pTotTribMun', Number(d.pTot.mun).toFixed(2)))
          : tag('pTotTribSN', Number(d.aliqSN).toFixed(2))))) +
    `</infDPS>`;
  return { id, inf };
}

const NS_NFSE = 'http://www.sped.fazenda.gov.br/nfse';
const NS_DS = 'http://www.w3.org/2000/09/xmldsig#';

// Assinatura XMLDSig envelopada (C14N inclusivo). Como o XML é gerado aqui sem espaços, o
// texto canônico do infDPS é ele mesmo com o namespace herdado do DPS.
export function assinarDPS({ id, inf }: { id: string; inf: string }, keyPem: string, certPem: string, forge: any, alg = "sha1", versao = "1.02") {
  const canonInf = inf.replace(/^<infDPS /, `<infDPS xmlns="${NS_NFSE}" `);
  const md = () => (alg === 'sha256' ? forge.md.sha256.create() : forge.md.sha1.create());
  const h = md(); h.update(canonInf, 'utf8');
  const digest = forge.util.encode64(h.digest().getBytes());
  const algDig = alg === 'sha256' ? 'http://www.w3.org/2001/04/xmlenc#sha256' : 'http://www.w3.org/2000/09/xmldsig#sha1';
  const algSig = alg === 'sha256' ? 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256' : 'http://www.w3.org/2000/09/xmldsig#rsa-sha1';
  const signedInfo = (ns: string) =>
    `<SignedInfo${ns}><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="${algSig}"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>` +
    `<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms>` +
    `<DigestMethod Algorithm="${algDig}"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const key = forge.pki.privateKeyFromPem(keyPem);
  const hs = md(); hs.update(signedInfo(` xmlns="${NS_DS}"`), 'utf8');
  const sig = forge.util.encode64(key.sign(hs));
  const certB64 = certPem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const assinatura = `<Signature xmlns="${NS_DS}">${signedInfo('')}<SignatureValue>${sig}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${certB64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  return `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="${NS_NFSE}" versao="${versao}">${inf}${assinatura}</DPS>`;
}

// Data/hora de Brasília no formato AAAA-MM-DDThh:mm:ss-03:00 (um pouco no passado, a SEFIN recusa futuro).
export function agoraBrasilia(atrasoSeg = 60) {
  const d = new Date(Date.now() - atrasoSeg * 1000 - 3 * 3600 * 1000);
  return d.toISOString().slice(0, 19) + '-03:00';
}
