/* Escritório: pontos de porta-iscas do cliente (aba "Porta-iscas"), lançamento do monitoramento na ordem
   de serviço e relatório de monitoramento (PDF/impressão) com gráfico de consumo por visita. Usa js/iscas.js. */

// Aba "Porta-iscas" da ficha do cliente.
function painelIscas(caixa, clienteId, aoMudar = () => {}) {
  const gravar = (iscas) => { DB.salvarItem('clientes', { id: clienteId, iscas }); aoMudar(); desenhar(); };
  const desenhar = () => {
    const c = DB.obter('clientes', clienteId);
    const todos = (c.iscas || []).slice().sort((a, b) => a.numero - b.numero);
    const proximo = todos.reduce((m, p) => Math.max(m, p.numero), 0) + 1;
    caixa.innerHTML = `
      <p class="ajuda">Cadastre os pontos de porta-isca e armadilhas do cliente. A cada visita, o técnico marca no celular
        a situação de cada ponto (pelo link da ordem de serviço), ou o escritório lança pelo botão "Porta-iscas" da ordem.</p>
      <form class="form" id="form-novas-iscas">
        ${campo('Do nº', 'de', proximo, 'number', 'min="1" step="1" required')}
        ${campo('Até o nº', 'ate', proximo, 'number', 'min="1" step="1" required')}
        ${campo('Local', 'local', '', 'text', 'placeholder="Ex.: Depósito, área externa, padaria..."')}
        <label>Tipo<select name="tipo">${opcoes(ISCAS.TIPOS.map((t) => [t, t]), 'Porta-isca')}</select></label>
        <div class="form-acoes"><button class="btn">Adicionar pontos</button></div>
      </form>
      ${todos.length ? `<div class="tabela-wrap"><table><thead><tr><th>Nº</th><th>Local</th><th>Tipo</th><th>Situação</th><th></th></tr></thead><tbody>
        ${todos.map((p) => `<tr class="${p.ativo === false ? 'inativo' : ''}" data-ponto="${p.id}">
          <td>${ISCAS.num2(p.numero)}</td>
          <td><input data-campo="local" value="${esc(p.local || '')}" placeholder="Local"></td>
          <td><select data-campo="tipo">${opcoes(ISCAS.TIPOS.map((t) => [t, t]), p.tipo || 'Porta-isca')}</select></td>
          <td>${p.ativo === false ? '<span class="tag cinza">Retirado</span>' : '<span class="tag verde">Ativo</span>'}</td>
          <td><button class="btn sec peq" data-alternar="${p.id}">${p.ativo === false ? 'Reativar' : 'Retirar'}</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="form-acoes"><button class="btn sec" id="relatorio-iscas">Relatório de monitoramento</button></div>`
      : '<div class="vazio">Nenhum ponto cadastrado.</div>'}`;
    const form = $('#form-novas-iscas', caixa);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = lerForm(form);
      const de = Math.max(1, parseInt(d.de, 10)), ate = Math.max(de, parseInt(d.ate, 10) || de);
      if (ate - de > 300) { avisar('No máximo 300 pontos de uma vez.', 'erro'); return; }
      const usados = new Set(todos.map((p) => p.numero));
      const novos = [];
      for (let n = de; n <= ate; n++) if (!usados.has(n)) novos.push({ id: DB.novoId(), numero: n, local: d.local, tipo: d.tipo, ativo: true });
      if (!novos.length) { avisar('Esses números já existem.', 'erro'); return; }
      gravar([...todos, ...novos]);
      avisar(`${novos.length} ponto(s) adicionado(s).`);
    });
    caixa.querySelectorAll('[data-campo]').forEach((inp) => inp.addEventListener('change', () => {
      const id = inp.closest('[data-ponto]').dataset.ponto;
      gravar(todos.map((p) => (p.id === id ? { ...p, [inp.dataset.campo]: inp.value.trim() } : p)));
    }));
    caixa.querySelectorAll('[data-alternar]').forEach((b) => b.addEventListener('click', () => {
      gravar(todos.map((p) => (p.id === b.dataset.alternar ? { ...p, ativo: p.ativo === false } : p)));
    }));
    const rel = $('#relatorio-iscas', caixa);
    if (rel) rel.addEventListener('click', () => janelaRelatorioIscas(clienteId));
  };
  desenhar();
}

// Botão "Porta-iscas" da ordem: o escritório lança a situação de cada ponto (fica em monitoramento).
function janelaMonitoramento(ordemId) {
  const o = DB.obter('orcamentos', ordemId);
  const cli = DB.obter('clientes', o.clienteId) || {};
  if (!ISCAS.ativos(cli.iscas).length) { avisar('Cadastre os porta-iscas na ficha do cliente (aba "Porta-iscas").', 'erro'); return; }
  const atual = (o.execucao && o.execucao.iscas) || o.monitoramento || [];
  abrirModal(`Porta-iscas — ordem nº ${o.numero}`, `<form id="form-monit">
      ${o.execucao && o.execucao.iscas ? '<p class="ajuda">Preenchido pelo técnico no celular. Alterações feitas aqui ficam no lugar.</p>' : ''}
      ${ISCAS.grade(cli.iscas, atual)}
      <div class="form-acoes"><button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn">Salvar</button></div>
    </form>`, (raiz) => {
    const form = $('#form-monit', raiz);
    ISCAS.ligar(form);
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      DB.salvarItem('orcamentos', { id: ordemId, monitoramento: ISCAS.ler(form, cli.iscas), monitoramentoEm: new Date().toISOString() });
      fecharModal();
      avisar('Monitoramento salvo.');
    });
  });
}

// Visitas com monitoramento do cliente no período (o lançamento do escritório vale sobre o do técnico).
function visitasIscas(clienteId, de, ate) {
  return DB.listar('orcamentos').filter((o) => o.clienteId === clienteId)
    .map((o) => ({ o, data: (o.execucao && o.execucao.dataExecucao) || o.data, reg: o.monitoramento || (o.execucao && o.execucao.iscas) || [] }))
    .filter((v) => v.reg.length && v.data && v.data >= de && v.data <= ate)
    .sort((a, b) => a.data.localeCompare(b.data));
}

function janelaRelatorioIscas(clienteId) {
  const hoje = hojeISO();
  abrirModal('Relatório de monitoramento', `<form class="form" id="form-rel-iscas">
      ${campo('De', 'de', somarMeses(hoje, -12), 'date', 'required')}
      ${campo('Até', 'ate', hoje, 'date', 'required')}
      <div class="form-acoes"><button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn">Gerar relatório</button></div>
    </form>`, (raiz) => {
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    $('#form-rel-iscas', raiz).addEventListener('submit', (e) => {
      e.preventDefault();
      const d = lerForm(e.target);
      const visitas = visitasIscas(clienteId, d.de, d.ate);
      if (!visitas.length) { avisar('Nenhuma visita com monitoramento nesse período.', 'erro'); return; }
      fecharModal();
      imprimir(documentoRelatorioIscas(clienteId, d.de, d.ate, visitas));
    });
  });
}

function documentoRelatorioIscas(clienteId, de, ate, visitas) {
  const cli = DB.obter('clientes', clienteId) || {};
  const pontos = (cli.iscas || []).slice().sort((a, b) => a.numero - b.numero);
  const conta = (reg, sits) => reg.filter((r) => sits.includes(r.situacao)).length;
  const resumo = visitas.map((v) => ({ ...v, total: v.reg.length, consumo: conta(v.reg, ['parcial', 'total']),
    falha: conta(v.reg, ['danificado', 'desaparecido']), trocadas: v.reg.filter((r) => r.trocada).length }));
  // Gráfico: % de pontos com consumo em cada visita.
  const L = 640, A = 200, m = { e: 34, d: 10, t: 12, b: 34 };
  const larg = (L - m.e - m.d) / resumo.length;
  const barras = resumo.map((v, i) => {
    const pct = v.total ? v.consumo / v.total : 0;
    const h = pct * (A - m.t - m.b), x = m.e + i * larg + larg * 0.15, w = larg * 0.7, y = A - m.b - h;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#e67e22"/>
      <text x="${x + w / 2}" y="${y - 3}" font-size="9" text-anchor="middle">${Math.round(pct * 100)}%</text>
      <text x="${x + w / 2}" y="${A - m.b + 12}" font-size="8" text-anchor="middle">${dataBR(v.data).slice(0, 5)}</text>`;
  }).join('');
  const eixos = [0, 25, 50, 75, 100].map((p) => { const y = A - m.b - (p / 100) * (A - m.t - m.b);
    return `<line x1="${m.e}" x2="${L - m.d}" y1="${y}" y2="${y}" stroke="#ddd"/><text x="${m.e - 4}" y="${y + 3}" font-size="8" text-anchor="end">${p}%</text>`; }).join('');
  const grafico = `<svg viewBox="0 0 ${L} ${A}" width="100%" style="max-width:${L}px">${eixos}${barras}</svg>`;
  const ultimas = resumo.slice(-12);
  const celula = (v, p) => {
    const r = v.reg.find((x) => x.id === p.id);
    if (!r) return '<td></td>';
    const cls = r.situacao === 'parcial' ? 'iscas-cel-parcial' : r.situacao === 'total' ? 'iscas-cel-total' : ['danificado', 'desaparecido', 'sem_acesso'].includes(r.situacao) ? 'iscas-cel-falha' : '';
    return `<td class="${cls}">${ISCAS.SIGLA[r.situacao] || ''}${r.trocada ? '*' : ''}</td>`;
  };
  return `<div class="doc">${cabecalhoDoc()}
    <h2>Relatório de Monitoramento de Porta-Iscas</h2>
    <div class="info"><div><b>Cliente:</b> ${esc(cli.nome || '')}${cli.codigo ? ` (cód. ${esc(cli.codigo)})` : ''}</div>
      <div><b>Período:</b> ${dataBR(de)} a ${dataBR(ate)}</div>
      <div><b>Pontos ativos:</b> ${pontos.filter((p) => p.ativo !== false).length}</div><div><b>Visitas no período:</b> ${resumo.length}</div></div>
    <h3>Pontos com consumo por visita</h3>${grafico}
    <h3>Resumo das visitas</h3>
    <table><thead><tr><th>Data</th><th>OS</th><th class="num">Pontos verificados</th><th class="num">Com consumo</th><th class="num">Danificados / desaparecidos</th><th class="num">Iscas trocadas</th></tr></thead><tbody>
      ${resumo.map((v) => `<tr><td>${dataBR(v.data)}</td><td>${v.o.numero}</td><td class="num">${v.total}</td><td class="num">${v.consumo} (${v.total ? Math.round((v.consumo / v.total) * 100) : 0}%)</td><td class="num">${v.falha}</td><td class="num">${v.trocadas}</td></tr>`).join('')}
    </tbody></table>
    <h3>Situação de cada ponto${resumo.length > 12 ? ' (últimas 12 visitas)' : ''}</h3>
    <table class="iscas-matriz"><thead><tr><th>Ponto</th>${ultimas.map((v) => `<th>${dataBR(v.data).slice(0, 5)}</th>`).join('')}</tr></thead><tbody>
      ${pontos.map((p) => `<tr><td>Nº ${ISCAS.num2(p.numero)} ${esc(p.local || '')}${p.ativo === false ? ' (retirado)' : ''}</td>${ultimas.map((v) => celula(v, p)).join('')}</tr>`).join('')}
    </tbody></table>
    <p class="ajuda">Legenda: — sem consumo · P consumo parcial · T consumo total · D danificado · X desaparecido · SA sem acesso · * isca trocada.</p>
    <div class="assinatura"><div>${esc(DB.config().responsavelTecnico || 'Responsável técnico')}<br>${esc(DB.config().registroResp || '')}</div>
      <div>${esc(cli.nome || 'Cliente')}</div></div>
  </div>`;
}
