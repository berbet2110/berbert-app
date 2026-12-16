/* Relatórios do negócio (faturamento por mês, serviço, cidade, vendedor e técnico; ticket médio; clientes para
   renovar). A base são as ordens de serviço FINALIZADAS, pela data da OS. */

const nomeChave = (s) => normalizar(s).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const nomeColab = (id) => ((DB.catalogo('colaboradores').find((c) => c.id === id) || {}).nome || '');
// Colaborador do cadastro com o mesmo nome do vendedor gravado na OS (ignora pontos, acentos e maiúsculas).
function colabPorNome(nome) {
  const k = nomeChave(nome);
  return k ? DB.catalogo('colaboradores').find((c) => nomeChave(c.nome) === k) : null;
}
// Abre o WhatsApp do cliente com a mensagem (celular primeiro; sem telefone, o WhatsApp pergunta o contato).
function whatsCliente(cli, msg) {
  const fones = extrairTelefones((cli || {}).telefone);
  const cel = fones.find((f) => f.numero.length === 11) || fones[0];
  window.open(cel ? linkWhats(cel.numero, msg) : `https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
}

const PERIODOS_REL = [['hoje', 'Hoje'], ['12m', 'Últimos 12 meses'], ['ano', 'Este ano'], ['ano_passado', 'Ano passado'], ['mes', 'Este mês'], ['mes_passado', 'Mês passado'], ['outro', 'Escolher datas']];
// Carregado na primeira abertura (este arquivo é lido antes do app.js, onde fica carregarEstado).
let estadoRel = null;

function intervaloRel(e = estadoRel) {
  const hoje = hojeISO();
  const ano = hoje.slice(0, 4);
  const iniMes = hoje.slice(0, 8) + '01';
  switch (e.periodo) {
    case 'hoje': return [hoje, hoje];
    case 'ano': return [ano + '-01-01', hoje];
    case 'ano_passado': return [`${ano - 1}-01-01`, `${ano - 1}-12-31`];
    case 'mes': return [iniMes, hoje];
    case 'mes_passado': { const ini = somarMeses(iniMes, -1); return [ini, somarDias(iniMes, -1)]; }
    case 'outro': return [e.de || somarMeses(hoje, -1), e.ate || hoje];
    default: return [somarDias(somarMeses(hoje, -12), 1), hoje];
  }
}
const osFinalizadas = (de, ate) => DB.listar('orcamentos').filter((o) => statusOrc(o) === 'finalizado' && o.data && o.data >= de && o.data <= ate);

// Barras horizontais de um ranking (um só valor por linha: uma cor só).
function rankingHTML(titulo, linhas, total, vazio = 'Sem dados no período.') {
  const max = Math.max(...linhas.map((l) => l[1]), 0);
  return `<div class="cartao rel-ranking"><h3>${titulo}</h3>${linhas.length ? linhas.map(([nome, valor, qtd]) => `
    <div class="rel-linha" title="${esc(nome)}: ${moeda(valor)} em ${qtd} OS${total ? ` (${Math.round((valor / total) * 100)}%)` : ''}">
      <div class="rel-nome">${esc(nome)}</div>
      <div class="rel-barra"><span style="width:${max ? Math.max(1, (valor / max) * 100) : 0}%"></span></div>
      <div class="rel-valor">${moeda(valor)} <small>${qtd} OS</small></div></div>`).join('') : `<div class="vazio">${vazio}</div>`}</div>`;
}
function agrupar(lista, chave) {
  const m = new Map();
  lista.forEach((o) => {
    const k = chave(o) || 'Não informado';
    const g = m.get(k) || [k, 0, 0];
    g[1] += totalOrcamento(o); g[2] += 1;
    m.set(k, g);
  });
  return [...m.values()].sort((a, b) => b[1] - a[1]);
}

function relatorios(el) {
  if (!estadoRel) estadoRel = carregarEstado('relatorios', { aba: 'faturamento', periodo: '12m', de: '', ate: '' });
  const [de, ate] = intervaloRel();
  if (estadoRel.aba === 'comissao') estadoRel.aba = 'faturamento';
  const abas = [['faturamento', 'Faturamento'], ['renovar', 'Clientes para renovar'], ['arts', 'ARTs por período']];
  el.innerHTML = `
    <div class="cabecalho"><h2>Relatórios</h2></div>
    <div class="abas">${abas.map(([k, r]) => `<button class="aba ${estadoRel.aba === k ? 'ativa' : ''}" data-aba="${k}">${r}</button>`).join('')}</div>
    ${estadoRel.aba !== 'renovar' ? `<div class="filtros rel-filtros">
      <label>Período<select id="rel-periodo">${opcoes(PERIODOS_REL, estadoRel.periodo)}</select></label>
      ${estadoRel.periodo === 'outro' ? `${campo('De', 'de', de, 'date', 'id="rel-de"')}${campo('Até', 'ate', ate, 'date', 'id="rel-ate"')}` : ''}
      <span class="ajuda">${dataBR(de)} a ${dataBR(ate)} · ${estadoRel.aba === 'arts' ? 'pela data da ART' : 'ordens de serviço finalizadas'}</span></div>` : ''}
    <div id="rel-corpo"></div>`;
  const corpo = $('#rel-corpo', el);
  if (estadoRel.aba === 'renovar') relRenovar(corpo);
  else if (estadoRel.aba === 'arts') relARTs(corpo, de, ate);
  else relFaturamento(corpo, de, ate);

  $('.abas', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]');
    if (b) { estadoRel.aba = b.dataset.aba; guardarEstado('relatorios', estadoRel); relatorios(el); }
  });
  const per = $('#rel-periodo', el);
  if (per) per.addEventListener('change', () => { estadoRel.periodo = per.value; guardarEstado('relatorios', estadoRel); relatorios(el); });
  ['de', 'ate'].forEach((k) => {
    const i = $(`#rel-${k}`, el);
    if (i) i.addEventListener('change', () => { estadoRel[k] = i.value; guardarEstado('relatorios', estadoRel); relatorios(el); });
  });
}

// ARTs por período: as salvas em cada ordem de serviço (botão ART na lista de OS), na ordem da data.
function relARTs(el, de, ate) {
  const desenhar = () => {
    const lista = DB.listar('orcamentos')
      .filter((o) => statusOrc(o) !== 'cancelado' && (o.art || (estadoRel.artTodas && statusOrc(o) === 'finalizado')))
      .map((o) => ({ o, a: dadosART(o) }))
      .filter(({ a }) => a.data && a.data >= de && a.data <= ate)
      .sort((x, y) => x.a.data.localeCompare(y.a.data) || x.o.numero - y.o.numero);
    const total = lista.reduce((s, x) => s + num(x.a.valor), 0);
    el.innerHTML = `<div class="cartao">
      <div class="filtros">
        <label class="check"><input type="checkbox" id="art-todas" ${estadoRel.artTodas ? 'checked' : ''}> Incluir ordens finalizadas sem ART salva (usa o cadastro do cliente)</label>
        <button class="btn" id="art-imprimir" ${lista.length ? '' : 'disabled'}>Gerar relatório (PDF)</button>
      </div>
      ${lista.length ? `<div class="tabela-wrap"><table><thead><tr><th>Data</th><th>OS</th><th>Nome</th><th>CPF/CNPJ</th><th>Cidade</th><th class="num">Valor</th><th></th></tr></thead><tbody>
        ${lista.map(({ o, a }) => `<tr><td>${dataBR(a.data)}</td><td>${esc(o.numero)}${o.art ? '' : ' <span class="tag amarelo" title="Dados do cadastro; ART ainda não salva">cadastro</span>'}</td>
          <td>${esc(a.nome)}</td><td>${esc(a.doc)}</td><td>${esc(a.cidade)}</td><td class="num">${moeda(a.valor)}</td>
          <td><button class="btn sec peq" data-art="${o.id}">ART</button></td></tr>`).join('')}
      </tbody></table></div>
      <p class="ajuda">${lista.length} ART(s) · total ${moeda(total)} · o PDF sai com 6 por folha A4.</p>`
      : '<div class="vazio">Nenhuma ART no período. Use o botão <b>ART</b> na lista de Ordens de Serviço para preencher.</div>'}
    </div>`;
    $('#art-todas', el).addEventListener('change', (e) => { estadoRel.artTodas = e.target.checked; guardarEstado('relatorios', estadoRel); desenhar(); });
    $('#art-imprimir', el).addEventListener('click', () => imprimir(htmlARTs(lista)));
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-art]');
    if (b) janelaART(DB.obter('orcamentos', b.dataset.art), desenhar);
  });
  desenhar();
}

function relFaturamento(el, de, ate) {
  const lista = osFinalizadas(de, ate);
  const total = lista.reduce((s, o) => s + totalOrcamento(o), 0);
  // Mesmo tamanho de período, logo antes, para comparar.
  const dias = Math.round((new Date(ate) - new Date(de)) / 864e5) + 1;
  const antes = osFinalizadas(somarDias(de, -dias), somarDias(de, -1));
  const totalAntes = antes.reduce((s, o) => s + totalOrcamento(o), 0);
  const variacao = totalAntes ? ((total - totalAntes) / totalAntes) * 100 : null;
  const clientesAtendidos = new Set(lista.map((o) => o.clienteId)).size;
  // Meses do período
  const meses = [];
  for (let m = de.slice(0, 7); m <= ate.slice(0, 7) && meses.length < 60; m = somarMeses(m + '-01', 1).slice(0, 7)) meses.push(m);
  const porMes = meses.map((m) => {
    const l = lista.filter((o) => o.data.startsWith(m));
    return [m, l.reduce((s, o) => s + totalOrcamento(o), 0), l.length];
  });
  const maxMes = Math.max(...porMes.map((x) => x[1]), 0);
  const nomeMes = (m) => new Date(m + '-15T12:00').toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');
  const cidade = (o) => ((DB.obter('clientes', o.clienteId) || {}).cidade || '').trim().toUpperCase();
  const servicos = new Map();
  lista.forEach((o) => (o.itens || []).forEach((i) => {
    const k = (i.descricao || '').trim();
    if (!k || /importado do sistema anterior/i.test(k)) return;
    const g = servicos.get(k) || [k, 0, 0];
    g[1] += num(i.qtd || 1) * num(i.valor); g[2] += 1;
    servicos.set(k, g);
  }));
  el.innerHTML = `
    <div class="grade-kpi">
      <div class="kpi"><div class="rotulo">Faturamento</div><div class="valor">${moeda(total)}</div>
        ${variacao === null ? '' : `<small style="color:${variacao < 0 ? 'var(--vermelho)' : 'var(--primaria)'}">${variacao >= 0 ? '▲' : '▼'} ${Math.abs(variacao).toFixed(0)}% sobre o período anterior</small>`}</div>
      <div class="kpi"><div class="rotulo">Ordens finalizadas</div><div class="valor">${lista.length.toLocaleString('pt-BR')}</div></div>
      <div class="kpi"><div class="rotulo">Ticket médio</div><div class="valor">${moeda(lista.length ? total / lista.length : 0)}</div></div>
      <div class="kpi"><div class="rotulo">Clientes atendidos</div><div class="valor">${clientesAtendidos.toLocaleString('pt-BR')}</div></div>
    </div>
    <div class="cartao"><h3>Faturamento por mês</h3>
      ${porMes.length ? `<div class="rel-colunas" role="img" aria-label="Faturamento por mês">
        ${porMes.map(([m, v, q]) => `<div class="rel-coluna" title="${nomeMes(m)}: ${moeda(v)} em ${q} OS">
          <div class="rel-col-valor">${v ? moeda(v).replace(/,\d\d$/, '') : ''}</div>
          <div class="rel-col-barra"><span style="height:${maxMes ? Math.max(v ? 2 : 0, (v / maxMes) * 100) : 0}%"></span></div>
          <div class="rel-col-mes">${nomeMes(m)}</div></div>`).join('')}</div>
        <details class="rel-tabela"><summary>Ver em tabela</summary><div class="tabela-wrap"><table><thead><tr><th>Mês</th><th class="num">OS</th><th class="num">Faturamento</th><th class="num">Ticket médio</th></tr></thead><tbody>
          ${porMes.map(([m, v, q]) => `<tr><td>${nomeMes(m)}</td><td class="num">${q}</td><td class="num">${moeda(v)}</td><td class="num">${moeda(q ? v / q : 0)}</td></tr>`).join('')}</tbody></table></div></details>` : '<div class="vazio">Sem dados.</div>'}
    </div>
    <div class="rel-grade">
      ${rankingHTML('Por serviço', [...servicos.values()].sort((a, b) => b[1] - a[1]).slice(0, 10), total, 'As ordens importadas do sistema antigo não têm o nome do serviço. Este ranking vai se formando com as ordens novas.')}
      ${rankingHTML('Por cidade', agrupar(lista, cidade).slice(0, 10), total)}
      ${rankingHTML('Por vendedor', agrupar(lista, (o) => (o.vendedor || '').trim().toUpperCase()).slice(0, 10), total)}
      ${rankingHTML('Por técnico', agrupar(lista.filter((o) => o.controlador), (o) => nomeColab(o.controlador)).slice(0, 10), total, 'Nenhuma ordem do período tem o técnico marcado.')}
    </div>`;
}

// Clientes cuja última OS finalizada foi entre 5 e 18 meses atrás e que não têm OS depois disso.
function relRenovar(el) {
  const hoje = hojeISO();
  const ultimo = new Map();
  DB.listar('orcamentos').forEach((o) => {
    if (!o.clienteId || !o.data) return;
    const st = statusOrc(o);
    if (st === 'cancelado') return;
    const u = ultimo.get(o.clienteId);
    if (!u || o.data > u.data) ultimo.set(o.clienteId, o);
  });
  const de = somarMeses(hoje, -18);
  const ate = somarMeses(hoje, -5);
  const lista = [...ultimo.values()].filter((o) => statusOrc(o) === 'finalizado' && o.data >= de && o.data <= ate)
    .map((o) => ({ o, c: DB.obter('clientes', o.clienteId) })).filter((x) => x.c && x.c.ativo !== false)
    .sort((a, b) => b.o.data.localeCompare(a.o.data));
  const estado = estadoRenovar;
  const pag = paginar(lista, estado);
  el.innerHTML = `
    <p class="ajuda">Clientes atendidos entre ${dataBR(de)} e ${dataBR(ate)} (de 5 a 18 meses atrás) que não fizeram outro serviço depois. É a lista para oferecer a renovação, a dedetização semestral e a próxima limpeza de caixa d'água.</p>
    <div class="cartao" style="padding:0">${lista.length ? `<div class="tabela-wrap"><table><thead><tr><th>Cliente</th><th>Cidade</th><th>Último serviço</th><th class="num">Valor</th><th>Telefone</th><th>Ações</th></tr></thead><tbody>
      ${pag.itens.map(({ o, c }) => `<tr><td><a href="#" class="link-cliente" data-cli="${c.id}">${esc(c.nome)}</a></td><td>${esc(c.cidade || '')}</td>
        <td>${dataBR(o.data)} <small>(OS ${esc(o.numero)})</small>${c.renovacaoContato ? `<br><small class="tag cinza">Contatado em ${dataBR(c.renovacaoContato)}</small>` : ''}</td>
        <td class="num">${moeda(totalOrcamento(o))}</td><td>${esc(c.telefone || '')}</td>
        <td><button class="btn sec peq whats" data-renovar="${c.id}" data-os="${o.id}">WhatsApp</button></td></tr>`).join('')}
    </tbody></table></div><div class="paginacao-caixa">${pag.html}</div>` : '<div class="vazio">Nenhum cliente nesta situação.</div>'}</div>`;
  const caixa = $('.paginacao-caixa', el);
  if (caixa) ligarPaginacao(caixa, estado, () => relRenovar(el));
  el.querySelectorAll('[data-cli]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); abrirCliente(a.dataset.cli); }));
  el.querySelectorAll('[data-renovar]').forEach((b) => b.addEventListener('click', () => {
    const c = DB.obter('clientes', b.dataset.renovar);
    const o = DB.obter('orcamentos', b.dataset.os);
    const msg = `Olá${c.contato || c.nome ? ', ' + (c.contato || c.nome) : ''}! Aqui é da ${DB.config().empresa || 'Dedetizadora Berbert'}. O último serviço que fizemos aí foi em ${dataBR(o.data)}. Para manter o local protegido contra pragas, recomendamos a manutenção periódica. Quer agendar uma nova visita?`;
    whatsCliente(c, msg);
    DB.salvarItem('clientes', { id: c.id, renovacaoContato: hojeISO() });
    relRenovar(el);
  }));
}
const estadoRenovar = { pagina: 1 };

