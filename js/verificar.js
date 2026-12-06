// Página aberta pelo QR Code do certificado/laudo (sem login): confirma que o documento existe no sistema
// da empresa e se ainda está dentro da validade.
(async () => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dataBR = (iso) => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
  const el = $('#verif-conteudo');
  const cartao = (html) => { el.innerHTML = `<div class="cartao os-msg verif">${html}</div>`; };
  const id = new URLSearchParams(location.search).get('c');
  const cfg = window.BERBERT_CONFIG || {};
  if (!id) return cartao('<h2>Link incompleto</h2><p>Escaneie de novo o QR Code impresso no documento.</p>');
  const sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let d;
  try {
    const r = await sb.rpc('verificar_documento', { p_id: id });
    if (r.error) throw r.error;
    d = r.data;
  } catch (e) {
    const m = (e && e.message) || String(e);
    return cartao(`<h2>Não foi possível verificar</h2><p>${esc(/Failed to fetch|NetworkError/i.test(m) ? 'Sem conexão com a internet. Tente de novo.' : m)}</p>`);
  }
  if (!d) return cartao('<div class="verif-selo invalido">✕</div><h2>Documento não encontrado</h2><p>Este código não corresponde a nenhum documento emitido pela empresa. Confira com a Dedetizadora Berbert pelo telefone (44) 3523-5927.</p>');
  const hoje = new Date().toISOString().slice(0, 10);
  const valido = !d.validade || d.validade >= hoje;
  const nomeTipo = { certificado: 'Certificado de execução de serviço', caixa: "Laudo de limpeza de caixa d'água" }[d.tipo] || 'Laudo técnico';
  const emp = d.empresa || {};
  const servicos = String(d.servicos || '').split('\n').map((s) => s.trim()).filter(Boolean);
  cartao(`<div class="verif-selo ${valido ? 'ok' : 'vencido'}">${valido ? '✓' : '!'}</div>
    <h2>${valido ? 'Documento autêntico e dentro da validade' : 'Documento autêntico, mas com a validade vencida'}</h2>
    <dl class="verif-dados">
      <dt>Documento</dt><dd>${esc(nomeTipo)}${d.numero ? ` nº ${esc(d.numero)}` : ''}</dd>
      <dt>Cliente</dt><dd>${esc(d.cliente || '')}${d.cidade ? ` — ${esc(d.cidade)}` : ''}</dd>
      ${servicos.length ? `<dt>Serviços</dt><dd>${servicos.map(esc).join('<br>')}</dd>` : ''}
      <dt>Data da execução</dt><dd>${dataBR(d.data)}</dd>
      ${d.validade ? `<dt>Válido até</dt><dd><b>${dataBR(d.validade)}</b></dd>` : ''}
      <dt>Emitido por</dt><dd>${esc(emp.empresa || 'Dedetizadora Berbert')}${emp.cnpj ? `<br>CNPJ ${esc(emp.cnpj)}` : ''}${emp.telefone ? `<br>${esc(emp.telefone)}` : ''}</dd>
    </dl>`);
})();
