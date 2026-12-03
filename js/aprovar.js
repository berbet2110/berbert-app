// Página que o cliente abre pelo link do orçamento (sem login): vê os itens e o total e aprova ou recusa.
(async () => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dataBR = (iso) => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
  const moeda = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const el = $('#aprov-conteudo');
  const erro = (msg) => { el.innerHTML = `<div class="cartao os-msg"><h2>Não foi possível abrir</h2><p>${esc(msg)}</p></div>`; };

  const token = new URLSearchParams(location.search).get('t');
  const cfg = window.BERBERT_CONFIG || {};
  if (!token) return erro('Link incompleto. Peça à empresa para enviar o link de novo.');
  const sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const carregar = async () => {
    const { data, error } = await sb.rpc('orcamento_publico', { p_token: token });
    if (error) throw error;
    if (!data) throw new Error('Link inválido ou substituído por um novo. Peça à empresa o link atualizado.');
    return data;
  };
  let o;
  try { o = await carregar(); } catch (e) {
    const m = (e && e.message) || String(e);
    return erro(/Failed to fetch|NetworkError/i.test(m) ? 'Sem conexão com a internet. Tente de novo.' : m);
  }

  const desenhar = () => {
    const itens = Array.isArray(o.itens) ? o.itens : [];
    const sub = itens.reduce((s, i) => s + (Number(i.qtd) || 1) * (Number(i.valor) || 0), 0);
    const total = Math.max(0, sub - (Number(o.desconto) || 0));
    const emp = o.empresa || {}, cli = o.cliente || {}, ap = o.aprovacao;
    const validade = o.data ? new Date(new Date(o.data + 'T12:00').getTime() + (Number(o.validadeDias) || 15) * 864e5).toISOString().slice(0, 10) : '';
    el.innerHTML = `<div class="cartao aprov">
      <h2>Orçamento nº ${esc(o.numero)}</h2>
      <p class="ajuda">${esc(emp.empresa || 'Dedetizadora Berbert')}${emp.cnpj ? ' — CNPJ ' + esc(emp.cnpj) : ''}${emp.telefone ? ' — ' + esc(emp.telefone) : ''}</p>
      <p><b>Cliente:</b> ${esc(cli.nome || '')}${cli.fantasia ? ` (${esc(cli.fantasia)})` : ''}<br>
        <b>Emissão:</b> ${dataBR(o.data)}${validade ? ` · <b>Válido até:</b> ${dataBR(validade)}` : ''}</p>
      <div class="tabela-wrap"><table><thead><tr><th>Serviço</th><th class="num">Qtd</th><th class="num">Valor</th></tr></thead><tbody>
        ${itens.map((i) => `<tr><td>${esc(i.descricao)}</td><td class="num">${esc(i.qtd || 1)}</td><td class="num">${moeda((Number(i.qtd) || 1) * (Number(i.valor) || 0))}</td></tr>`).join('')}
        ${Number(o.desconto) ? `<tr><td colspan="2" class="num">Desconto</td><td class="num">- ${moeda(o.desconto)}</td></tr>` : ''}
        <tr><td colspan="2" class="num"><b>Total</b></td><td class="num"><b>${moeda(total)}</b></td></tr>
      </tbody></table></div>
      ${o.pagamento ? `<p><b>Forma de pagamento:</b> ${esc(o.pagamento)}</p>` : ''}
      ${o.condicoes ? `<p style="white-space:pre-line"><b>Garantia e condições:</b> ${esc(o.condicoes)}</p>` : ''}
      ${ap ? `<div class="aprov-resultado ${ap.decisao === 'aprovado' ? 'ok' : 'nao'}">
          ${ap.decisao === 'aprovado' ? 'Orçamento <b>aprovado</b>' : 'Orçamento <b>recusado</b>'} por ${esc(ap.nome)} em ${dataBR(ap.em)}.
          ${ap.decisao === 'aprovado' ? '<br>Obrigado! A empresa vai entrar em contato para agendar.' : ''}</div>`
      : `<form id="form-aprov" class="aprov-form">
          <label>Seu nome<input name="nome" required minlength="2" value="${esc(cli.contato || '')}"></label>
          <label>Observação (opcional)<textarea name="obs" rows="2" placeholder="Melhor dia e horário, dúvidas..."></textarea></label>
          <div class="aprov-botoes"><button type="button" class="btn sec" id="recusar">Recusar</button>
            <button class="btn" id="aprovar">Aprovar orçamento</button></div>
        </form>`}
    </div>`;
    const form = $('#form-aprov');
    if (!form) return;
    const responder = async (decisao) => {
      if (!form.nome.value.trim() || form.nome.value.trim().length < 2) { form.nome.focus(); return; }
      if (decisao === 'recusado' && !confirm('Recusar este orçamento?')) return;
      form.querySelectorAll('button').forEach((b) => (b.disabled = true));
      try {
        const { data, error } = await sb.rpc('orcamento_responder', { p_token: token, p_decisao: decisao, p_nome: form.nome.value.trim(), p_obs: form.obs.value.trim() });
        if (error) throw error;
        if (data === 'invalido') throw new Error('Não foi possível registrar. Confira o nome e tente de novo.');
        o = await carregar();
        desenhar();
      } catch (e) {
        alert((e && e.message) || 'Não foi possível registrar. Tente de novo.');
        form.querySelectorAll('button').forEach((b) => (b.disabled = false));
      }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); responder('aprovado'); });
    $('#recusar').addEventListener('click', () => responder('recusado'));
  };
  desenhar();
})();
