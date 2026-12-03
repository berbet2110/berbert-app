/* Monitoramento de porta-iscas: pontos numerados por cliente (cliente.iscas) e, a cada visita, a situação de cada
   ponto. Na ordem de serviço o registro fica em execucao.iscas (enviado pelo técnico no celular) ou em
   monitoramento (lançado no escritório). Usado pelo sistema (app.js) e pela página do técnico (os.js). */
const ISCAS = (() => {
  const SITUACOES = [['sem', 'Sem consumo'], ['parcial', 'Consumo parcial'], ['total', 'Consumo total'],
    ['danificado', 'Danificado'], ['desaparecido', 'Desaparecido'], ['sem_acesso', 'Sem acesso']];
  const SIGLA = { sem: '—', parcial: 'P', total: 'T', danificado: 'D', desaparecido: 'X', sem_acesso: 'SA' };
  const TIPOS = ['Porta-isca', 'Armadilha de cola', 'Armadilha luminosa', 'Isca de monitoramento'];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num2 = (n) => String(n).padStart(2, '0');
  const ativos = (pontos) => (pontos || []).filter((p) => p.ativo !== false).sort((a, b) => a.numero - b.numero);

  // Grade para marcar a situação de cada ponto (celular e escritório).
  function grade(pontos, registros = []) {
    const reg = Object.fromEntries((registros || []).map((r) => [r.id, r]));
    return `<div class="iscas-grade">
      <div class="iscas-atalhos"><button type="button" class="btn sec peq" data-iscas-todos="sem">Marcar todos sem consumo</button></div>
      ${ativos(pontos).map((p) => {
        const r = reg[p.id] || {};
        return `<div class="isca-linha" data-isca="${esc(p.id)}">
          <div class="isca-nome"><b>Nº ${num2(p.numero)}</b> ${esc(p.local || '')}<small>${esc(p.tipo || '')}</small></div>
          <select data-isca-sit><option value="">—</option>${SITUACOES.map(([v, t]) => `<option value="${v}" ${r.situacao === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
          <label class="isca-troca"><input type="checkbox" data-isca-troca ${r.trocada ? 'checked' : ''}> Isca trocada</label>
        </div>`;
      }).join('')}</div>`;
  }
  function ligar(raiz) {
    raiz.querySelectorAll('[data-iscas-todos]').forEach((b) => b.addEventListener('click', () => {
      raiz.querySelectorAll('[data-isca-sit]').forEach((s) => { if (!s.value) s.value = b.dataset.iscasTodos; });
      raiz.dispatchEvent(new Event('change', { bubbles: true }));
    }));
  }
  function ler(raiz, pontos) {
    const porId = Object.fromEntries((pontos || []).map((p) => [p.id, p]));
    return [...raiz.querySelectorAll('[data-isca]')].map((l) => {
      const p = porId[l.dataset.isca] || {};
      return { id: l.dataset.isca, numero: p.numero, local: p.local || '', situacao: l.querySelector('[data-isca-sit]').value,
        trocada: l.querySelector('[data-isca-troca]').checked };
    }).filter((r) => r.situacao);
  }
  return { SITUACOES, SIGLA, TIPOS, grade, ligar, ler, ativos, num2 };
})();
