// Repassador da NFS-e Nacional e da NF-e da SEFAZ-PR (função do Vercel, Node).
// O servidor da Receita (IIS) pede o certificado A1 no meio da conexão (renegociação TLS); o Node/OpenSSL
// aceita isso, as funções do Supabase não. Por isso a função "fiscal" do Supabase monta e assina a nota
// e chama este repassador, que só faz a ida e volta com o certificado. Nada é guardado aqui.
// Só aceita quem tem login ativo no sistema (confere o token no Supabase) e só fala com os endereços
// oficiais da NFS-e Nacional.
const https = require('https');
const tls = require('tls');
// Confia nas raízes padrão e também nas da ICP-Brasil (usadas pelos servidores da SEFAZ).
const CA = [...tls.rootCertificates, ...require('./_icp-brasil.js')];
const SUPABASE = 'https://igqasilxiceywdvbkouk.supabase.co';

const HOSTS = new Set([
  'sefin.nfse.gov.br', 'sefin.producaorestrita.nfse.gov.br',
  'adn.nfse.gov.br', 'adn.producaorestrita.nfse.gov.br',
  'nfe.sefa.pr.gov.br', 'homologacao.nfe.sefa.pr.gov.br',
]);
// Tipos de conteúdo aceitos no envio: JSON (NFS-e) ou SOAP 1.2 (NF-e).
const TIPOS = { json: 'application/json', soap: 'application/soap+xml; charset=utf-8' };

// O token de login (repassado pela função do Supabase) precisa ser de um usuário ativo.
async function usuarioAtivo(req) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const apikey = String(req.headers.apikey || '');
  if (!token || !apikey) return false;
  const h = { apikey, Authorization: 'Bearer ' + token };
  const u = await fetch(SUPABASE + '/auth/v1/user', { headers: h });
  if (!u.ok) return false;
  const { id } = await u.json();
  const p = await fetch(SUPABASE + '/rest/v1/perfis?select=ativo&id=eq.' + encodeURIComponent(id), { headers: h });
  const linhas = p.ok ? await p.json() : [];
  return !!(linhas[0] && linhas[0].ativo);
}

function chamar({ url, metodo, corpo, cert, key, tipo }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      host: u.hostname, path: u.pathname + u.search, method: metodo || 'GET', cert, key, ca: CA,
      headers: corpo ? { 'Content-Type': TIPOS[tipo] || TIPOS.json, 'Content-Length': Buffer.byteLength(corpo) } : {},
      timeout: 45000,
    }, (res) => {
      const partes = [];
      res.on('data', (p) => partes.push(p));
      res.on('end', () => resolve({ status: res.statusCode, tipo: res.headers['content-type'] || '', dados: Buffer.concat(partes) }));
    });
    req.on('timeout', () => req.destroy(new Error('Tempo esgotado falando com a Receita.')));
    req.on('error', reject);
    if (corpo) req.write(corpo);
    req.end();
  });
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Use POST.' });
  try {
    if (!(await usuarioAtivo(req))) return res.status(401).json({ erro: 'Não autorizado.' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const u = new URL(String(b.url || ''));
    if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) return res.status(400).json({ erro: 'Endereço não permitido.' });
    const r = await chamar({ url: u.href, metodo: b.metodo, corpo: b.corpo, cert: b.cert, key: b.key, tipo: b.tipo });
    const texto = /json|text|xml|html/i.test(r.tipo);
    return res.status(200).json({ status: r.status, tipo: r.tipo, [texto ? 'texto' : 'base64']: texto ? r.dados.toString('utf8') : r.dados.toString('base64') });
  } catch (e) {
    return res.status(502).json({ erro: 'Falha ao falar com a Receita: ' + String(e && e.message || e).slice(0, 200) });
  }
};
