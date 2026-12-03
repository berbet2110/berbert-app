/* Contratos com visitas recorrentes (ex.: manutenção mensal de desratização).
   O contrato guarda o cliente, os serviços e o valor de cada visita, a frequência e a vigência.
   "Gerar visitas" cria, para cada visita dos próximos dias, o agendamento, a ordem de serviço e a conta a
   receber, e anota a data no contrato (campo "geradas") para nunca gerar a mesma visita duas vezes. */

const FREQUENCIAS = [['quinzenal', 'Quinzenal'], ['mensal', 'Mensal'], ['bimestral', 'Bimestral'],
  ['trimestral', 'Trimestral'], ['semestral', 'Semestral'], ['anual', 'Anual']];
const MESES_FREQ = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
const ANTECEDENCIA_CONTRATO = 30; // gera as visitas que caem nos próximos 30 dias
const COLS_CONTRATO = [
  { nome: 'descricao', rotulo: 'Serviço' }, { nome: 'qtd', rotulo: 'Qtd', tipo: 'number', largura: '80px' },
  { nome: 'valor', rotulo: 'Valor unit. (R$)', tipo: 'number', largura: '140px' },
];

const valorVisita = (c) => (c.itens || []).reduce((s, i) => s + (num(i.qtd) || 1) * num(i.valor), 0);
const nomeContrato = (c) => c.descricao || (c.itens || []).map((i) => i.descricao).filter(Boolean).join(' + ') || 'Contrato';
const contratoAtivo = (c) => c.ativo !== false && (!c.fim || c.fim >= hojeISO());

// Datas das visitas do contrato, da primeira até "ate" (ou o fim do contrato, se vier antes).
function datasVisitas(c, ate) {
  const datas = [];
  const limite = c.fim && c.fim < ate ? c.fim : ate;
  for (let n = 0, d = c.inicio; d && d <= limite && n < 500; n++) {
    datas.push(d);
    d = c.frequencia === 'quinzenal' ? somarDias(c.inicio, 15 * (n + 1)) : somarMeses(c.inicio, (MESES_FREQ[c.frequencia] || 1) * (n + 1));
  }
  return datas;
}
const proximaVisita = (c) => datasVisitas(c, somarMeses(hojeISO(), 13)).find((d) => d >= hojeISO()) || '';
// Visitas que ainda não viraram agendamento/OS e caem até daqui a 30 dias.
function visitasPendentes(lista = DB.listar('contratos')) {
  const ate = somarDias(hojeISO(), ANTECEDENCIA_CONTRATO);
  return lista.filter((c) => c.ativo !== false && c.inicio)
    .flatMap((c) => datasVisitas(c, ate).filter((d) => !(c.geradas || []).includes(d)).map((data) => ({ c, data })));
}

async function gerarVisitas(pendentes) {
  const porContrato = new Map();
  let feitas = 0;
  for (const { c, data } of pendentes) {
    const cli = nomeCliente(c.clienteId);
    const servico = nomeContrato(c);
    const valor = valorVisita(c);
    const obs = `Contrato: ${servico}`;
    if (DB.pode('agenda')) {
      DB.salvarItem('agendamentos', { clienteId: c.clienteId, data, hora: c.hora || '', servico, tecnico: c.tecnico || '',
        valor, status: 'agendado', obs, contratoId: c.id });
    }
    if (DB.pode('orcamentos')) {
      const numero = await DB.proximoNumero('orcamento');
      DB.salvarItem('orcamentos', { numero, clienteId: c.clienteId, data, status: 'em_execucao', validadeDias: 15,
        itens: (c.itens || []).map((i) => ({ descricao: i.descricao, qtd: num(i.qtd) || 1, valor: num(i.valor) })),
        pagamento: c.pagamento || '', obs, contratoId: c.id });
    }
    if (c.gerarFinanceiro !== false && DB.pode('financeiro') && valor > 0) {
      DB.salvarItem('financeiro', { tipo: 'receita', descricao: `${servico} — ${cli} — visita de ${dataBR(data)}`, valor,
        vencimento: somarDias(data, num(c.prazoPagamento) || 0), pago: false, categoria: 'Contrato', clienteId: c.clienteId, contratoId: c.id });
    }
    porContrato.set(c.id, [...(porContrato.get(c.id) || DB.obter('contratos', c.id).geradas || []), data]);
    feitas++;
  }
  for (const [id, geradas] of porContrato) DB.salvarItem('contratos', { id, geradas });
  return feitas;
}

function contratos(el) {
  const lista = DB.listar('contratos').sort((a, b) => nomeCliente(a.clienteId).localeCompare(nomeCliente(b.clienteId)));
  const pend = visitasPendentes(lista);
  const totalMes = lista.filter(contratoAtivo).reduce((s, c) => s + valorVisita(c) * (c.frequencia === 'quinzenal' ? 2 : 1 / (MESES_FREQ[c.frequencia] || 1)), 0);
  el.innerHTML = `
    <div class="cabecalho"><h2>Contratos</h2><div class="acoes"><button class="btn" id="novo-contrato">+ Novo contrato</button></div></div>
    ${DB.tabelaFaltando('contratos') ? '<div class="cartao aviso-linha alerta">A tabela de contratos ainda não existe no banco. Rode o arquivo supabase/contratos.sql no Supabase.</div>' : ''}
    ${pend.length ? `<div class="cartao aviso-linha"><span><b>${pend.length} visita(s)</b> de contrato nos próximos ${ANTECEDENCIA_CONTRATO} dias ainda sem agendamento e ordem de serviço.</span>
      <button class="btn" id="gerar-visitas">Gerar agora</button></div>` : ''}
    <div class="grade-kpi">
      <div class="kpi"><div class="rotulo">Contratos ativos</div><div class="valor">${lista.filter(contratoAtivo).length}</div></div>
      <div class="kpi"><div class="rotulo">Receita mensal dos contratos</div><div class="valor">${moeda(totalMes)}</div></div>
    </div>
    <div class="cartao" style="padding:0">${lista.length ? `<div class="tabela-wrap"><table><thead><tr><th>Cliente</th><th>Serviços</th><th>Frequência</th>
        <th class="num">Valor por visita</th><th>Próxima visita</th><th>Vigência</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
      ${lista.map((c) => `<tr class="${contratoAtivo(c) ? '' : 'inativo'}"><td>${esc(nomeCliente(c.clienteId))}</td><td>${esc(nomeContrato(c))}</td>
        <td>${esc((FREQUENCIAS.find(([v]) => v === c.frequencia) || [, ''])[1])}</td><td class="num">${moeda(valorVisita(c))}</td>
        <td>${contratoAtivo(c) ? dataBR(proximaVisita(c)) || '—' : '—'}</td>
        <td>${c.inicio ? dataBR(c.inicio) : ''}${c.fim ? ' a ' + dataBR(c.fim) : ' (sem prazo)'}</td>
        <td>${contratoAtivo(c) ? '<span class="tag verde">Ativo</span>' : '<span class="tag cinza">Encerrado</span>'}</td>
        <td><div class="acoes"><button class="btn sec peq" data-editar="${c.id}">Editar</button></div></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="vazio">Nenhum contrato cadastrado.</div>'}</div>`;
  $('#novo-contrato', el).addEventListener('click', () => formContrato(null));
  const g = $('#gerar-visitas', el);
  if (g) g.addEventListener('click', () => enviando(g, async () => {
    const n = await gerarVisitas(pend);
    avisar(`${n} visita(s) gerada(s): agendamentos, ordens de serviço e contas a receber.`);
    contratos(el);
  }));
  el.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => formContrato(b.dataset.editar)));
}

function formContrato(id) {
  const c = id ? DB.obter('contratos', id) : { frequencia: 'mensal', inicio: hojeISO(), gerarFinanceiro: true, prazoPagamento: 10, itens: [] };
  const tecnicos = DB.catalogo('colaboradores').filter((x) => x.ativo !== false).map((x) => x.nome);
  abrirModal(id ? 'Editar contrato' : 'Novo contrato', `
    <form class="form" id="form-contrato">
      ${campoCliente(c.clienteId)}
      ${campo('Nome do contrato (opcional)', 'descricao', c.descricao, 'text', 'full placeholder="Ex.: Manutenção mensal — desratização e baratinha"')}
      <div class="full secao-form"><b>Serviços de cada visita</b>${editorLinhas(COLS_CONTRATO, c.itens || [])}</div>
      <label>Frequência<select name="frequencia">${opcoes(FREQUENCIAS, c.frequencia)}</select></label>
      ${campo('Data da primeira visita *', 'inicio', c.inicio, 'date', 'required')}
      ${campo('Fim do contrato', 'fim', c.fim, 'date')}
      ${campo('Hora da visita', 'hora', c.hora, 'time')}
      ${campo('Técnico', 'tecnico', c.tecnico, 'text', 'list="lista-tecnicos"')}<datalist id="lista-tecnicos">${tecnicos.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      ${campo('Forma de pagamento', 'pagamento', c.pagamento, 'text', 'placeholder="PIX, boleto, permuta..."')}
      <label class="check full"><input type="checkbox" name="gerarFinanceiro" ${c.gerarFinanceiro !== false ? 'checked' : ''}> Lançar uma conta a receber para cada visita</label>
      ${campo('Vencimento (dias depois da visita)', 'prazoPagamento', c.prazoPagamento ?? 10, 'number', 'min="0" step="1"')}
      <label class="check"><input type="checkbox" name="ativo" ${c.ativo !== false ? 'checked' : ''}> Contrato ativo</label>
      ${campo('Observações', 'obs', c.obs, 'textarea', 'full')}
      ${(c.geradas || []).length ? `<p class="ajuda full">Visitas já geradas: ${c.geradas.slice(-6).map(dataBR).join(', ')}${c.geradas.length > 6 ? ` e mais ${c.geradas.length - 6}` : ''}.</p>` : ''}
      <div class="form-acoes">
        ${id ? '<button type="button" class="btn sec perigo-texto" id="excluir-contrato" style="margin-right:auto">Excluir</button>' : ''}
        <button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn">Salvar</button></div>
    </form>`, (raiz) => {
    const form = $('#form-contrato', raiz);
    ligarCampoCliente(raiz);
    ligarLinhas(form, COLS_CONTRATO);
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    if (id) $('#excluir-contrato', raiz).addEventListener('click', () => {
      if (!confirmar('Excluir este contrato? As ordens, agendamentos e contas já gerados continuam.')) return;
      DB.remover('contratos', id); fecharModal(); render();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!clienteValido(form)) return;
      const d = lerForm(form);
      const itens = lerLinhas(form, COLS_CONTRATO);
      if (!itens.length) { avisar('Coloque pelo menos um serviço.', 'erro'); return; }
      if (d.fim && d.fim < d.inicio) { avisar('O fim do contrato é antes da primeira visita.', 'erro'); return; }
      DB.salvarItem('contratos', { ...(id ? { id } : {}), clienteId: d.clienteId, descricao: d.descricao, itens, frequencia: d.frequencia,
        inicio: d.inicio, fim: d.fim, hora: d.hora, tecnico: d.tecnico, pagamento: d.pagamento, gerarFinanceiro: d.gerarFinanceiro,
        prazoPagamento: num(d.prazoPagamento), ativo: d.ativo, obs: d.obs });
      fecharModal();
      avisar('Contrato salvo.');
      render();
    });
  });
}
