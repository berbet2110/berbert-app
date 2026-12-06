/* Estoque de produtos por lote e validade (RDC 622/2022 pede o controle de lote dos produtos aplicados).
   Cada registro da coleção "estoque" é um lote: produto, lote, validade, unidade e as movimentações
   (entrada, saída, ajuste). O saldo é a soma das movimentações. A ordem de serviço dá baixa pelo botão
   "Baixa de estoque" (a saída fica ligada à OS). O estoque mínimo de cada produto fica em Configurações
   (config.estoqueMinimo = { "NOME DO PRODUTO": quantidade }). */

const DIAS_AVISO_VALIDADE = 30;
const chaveProduto = (nome) => String(nome || '').trim().toUpperCase();
const sinalMov = (m) => (m.tipo === 'entrada' ? 1 : m.tipo === 'saida' ? -1 : 1);
const saldoLote = (l) => Math.round((l.movs || []).reduce((s, m) => s + sinalMov(m) * num(m.qtd), 0) * 1000) / 1000;
const fmtQtd = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const minimoProduto = (nome) => num((DB.config().estoqueMinimo || {})[chaveProduto(nome)]);

// Lotes agrupados por produto, com o saldo total.
function produtosEstoque(mostrarZerados = false) {
  const grupos = new Map();
  DB.listar('estoque').forEach((l) => {
    const k = chaveProduto(l.produto);
    if (!grupos.has(k)) grupos.set(k, { nome: l.produto, unidade: l.unidade || '', lotes: [], saldo: 0 });
    const g = grupos.get(k);
    const saldo = saldoLote(l);
    g.saldo += saldo;
    if (saldo !== 0 || mostrarZerados) g.lotes.push({ ...l, saldo });
  });
  grupos.forEach((g) => g.lotes.sort((a, b) => (a.validade || '9999').localeCompare(b.validade || '9999')));
  return [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}

// Avisos para o painel e o sininho: lotes vencidos/vencendo (com saldo) e produtos abaixo do mínimo.
function alertasEstoque() {
  if (!DB.pode('estoque') || DB.tabelaFaltando('estoque')) return { vencidos: [], vencendo: [], abaixo: [] };
  const hoje = hojeISO();
  const limite = somarDias(hoje, DIAS_AVISO_VALIDADE);
  const lotes = DB.listar('estoque').map((l) => ({ ...l, saldo: saldoLote(l) })).filter((l) => l.saldo > 0 && l.validade);
  const minimos = DB.config().estoqueMinimo || {};
  const abaixo = produtosEstoque().filter((p) => num(minimos[chaveProduto(p.nome)]) > 0 && p.saldo < num(minimos[chaveProduto(p.nome)]));
  return {
    vencidos: lotes.filter((l) => l.validade < hoje),
    vencendo: lotes.filter((l) => l.validade >= hoje && l.validade <= limite),
    abaixo,
  };
}

let estoqueZerados = false;
function estoque(el) {
  const prods = produtosEstoque(estoqueZerados);
  const al = alertasEstoque();
  const hoje = hojeISO();
  const limite = somarDias(hoje, DIAS_AVISO_VALIDADE);
  const situacaoLote = (l) => (!l.validade ? '' : l.validade < hoje ? '<span class="tag vermelho">Vencido</span>'
    : l.validade <= limite ? '<span class="tag amarelo">Vence em breve</span>' : '');
  el.innerHTML = `
    <div class="cabecalho"><h2>Estoque</h2><div class="acoes">
      <label class="check"><input type="checkbox" id="ver-zerados" ${estoqueZerados ? 'checked' : ''}> Mostrar lotes zerados</label>
      <button class="btn" id="nova-entrada">+ Entrada de produto</button></div></div>
    ${DB.tabelaFaltando('estoque') ? '<div class="cartao aviso-linha alerta">A tabela de estoque ainda não existe no banco. Rode o arquivo supabase/estoque.sql no Supabase.</div>' : ''}
    <div class="grade-kpi">
      <div class="kpi"><div class="rotulo">Produtos com saldo</div><div class="valor">${prods.filter((p) => p.saldo > 0).length}</div></div>
      <div class="kpi"><div class="rotulo">Lotes vencendo em ${DIAS_AVISO_VALIDADE} dias</div><div class="valor">${al.vencendo.length}</div></div>
      <div class="kpi"><div class="rotulo">Lotes vencidos com saldo</div><div class="valor" style="${al.vencidos.length ? 'color:var(--vermelho)' : ''}">${al.vencidos.length}</div></div>
      <div class="kpi"><div class="rotulo">Abaixo do mínimo</div><div class="valor" style="${al.abaixo.length ? 'color:var(--vermelho)' : ''}">${al.abaixo.length}</div></div>
    </div>
    <div class="cartao" style="padding:0">${prods.length ? `<div class="tabela-wrap"><table><thead><tr><th>Produto</th><th class="num">Saldo</th><th class="num">Mínimo</th>
      <th>Lotes (validade e saldo)</th><th>Ações</th></tr></thead><tbody>
      ${prods.map((p) => {
        const min = minimoProduto(p.nome);
        return `<tr><td><b>${esc(p.nome)}</b></td>
          <td class="num" style="${min && p.saldo < min ? 'color:var(--vermelho);font-weight:700' : ''}">${fmtQtd(p.saldo)} ${esc(p.unidade)}</td>
          <td class="num">${min ? fmtQtd(min) : '—'}</td>
          <td>${p.lotes.length ? p.lotes.map((l) => `<div class="lote-linha"><button class="link-cliente" data-lote="${l.id}">Lote ${esc(l.lote || 's/n')}</button>
            ${l.validade ? '· val. ' + dataBR(l.validade) : ''} · <b>${fmtQtd(l.saldo)}</b> ${situacaoLote(l)}</div>`).join('') : '<small>Sem lotes com saldo</small>'}</td>
          <td><div class="acoes"><button class="btn sec peq" data-entrada="${esc(p.nome)}">Entrada</button>
            <button class="btn sec peq" data-minimo="${esc(p.nome)}">Mínimo</button></div></td></tr>`;
      }).join('')}
    </tbody></table></div>` : '<div class="vazio">Nenhum produto no estoque. Clique em "+ Entrada de produto" para lançar a primeira compra.</div>'}</div>`;

  $('#ver-zerados', el).addEventListener('change', (e) => { estoqueZerados = e.target.checked; estoque(el); });
  $('#nova-entrada', el).addEventListener('click', () => formEntradaEstoque({}, () => estoque(el)));
  el.querySelectorAll('[data-entrada]').forEach((b) => b.addEventListener('click', () => {
    const p = prods.find((x) => x.nome === b.dataset.entrada);
    formEntradaEstoque({ produto: p.nome, unidade: p.unidade }, () => estoque(el));
  }));
  el.querySelectorAll('[data-minimo]').forEach((b) => b.addEventListener('click', () => formMinimoEstoque(b.dataset.minimo, () => estoque(el))));
  el.querySelectorAll('[data-lote]').forEach((b) => b.addEventListener('click', () => janelaLote(b.dataset.lote, () => estoque(el))));
}

function formEntradaEstoque(padrao, aoSalvar) {
  const produtos = [...new Set(DB.catalogo('produtos').filter((p) => p.ativo !== false).map((p) => p.nome).filter(Boolean))].sort();
  abrirModal('Entrada de produto no estoque', `
    <form class="form" id="form-entrada">
      ${campo('Produto *', 'produto', padrao.produto, 'text', 'required full list="lista-produtos-est" autocomplete="off"')}
      <datalist id="lista-produtos-est">${produtos.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      ${campo('Nº do lote *', 'lote', '', 'text', 'required')}
      ${campo('Validade *', 'validade', '', 'date', 'required')}
      ${campo('Quantidade *', 'qtd', '', 'number', 'required step="0.001" min="0.001"')}
      ${campo('Unidade', 'unidade', padrao.unidade || 'UN', 'text', 'placeholder="UN, L, KG, CX..."')}
      ${campo('Data da entrada', 'data', hojeISO(), 'date')}
      ${campo('Nota fiscal / fornecedor', 'obs', '', 'text')}
      <div class="form-acoes"><button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn">Lançar entrada</button></div>
    </form>`, (raiz) => {
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    $('#form-entrada', raiz).addEventListener('submit', (e) => {
      e.preventDefault();
      const d = lerForm(e.target);
      const mov = { id: DB.novoId(), tipo: 'entrada', qtd: num(d.qtd), data: d.data || hojeISO(), obs: d.obs, usuario: (DB.perfil() || {}).nome || '' };
      // Mesmo produto e mesmo lote: soma no lote que já existe.
      const existente = DB.listar('estoque').find((l) => chaveProduto(l.produto) === chaveProduto(d.produto) && String(l.lote).trim() === String(d.lote).trim());
      if (existente) DB.salvarItem('estoque', { id: existente.id, validade: d.validade || existente.validade, movs: [...(existente.movs || []), mov] });
      else DB.salvarItem('estoque', { produto: d.produto.trim(), lote: d.lote.trim(), validade: d.validade, unidade: d.unidade.trim(), movs: [mov] });
      fecharModal();
      avisar('Entrada lançada.');
      aoSalvar();
    });
  });
}

function formMinimoEstoque(nome, aoSalvar) {
  abrirModal(`Estoque mínimo — ${nome}`, `
    <form class="form" id="form-min">
      <p class="ajuda full">Quando o saldo do produto ficar abaixo deste número, o sistema avisa no painel. Deixe vazio para não avisar.</p>
      ${campo('Quantidade mínima', 'minimo', minimoProduto(nome) || '', 'number', 'step="0.001" min="0"')}
      <div class="form-acoes"><button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn" id="salvar-min">Salvar</button></div>
    </form>`, (raiz) => {
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    $('#form-min', raiz).addEventListener('submit', (e) => {
      e.preventDefault();
      const v = num(lerForm(e.target).minimo);
      const mapa = { ...(DB.config().estoqueMinimo || {}) };
      if (v > 0) mapa[chaveProduto(nome)] = v; else delete mapa[chaveProduto(nome)];
      enviando($('#salvar-min', raiz), async () => {
        await DB.salvarConfig({ estoqueMinimo: mapa });
        fecharModal();
        aoSalvar();
      });
    });
  });
}

// Histórico do lote, saída/ajuste manual e exclusão.
function janelaLote(id, aoMudar) {
  const l = DB.obter('estoque', id);
  if (!l) return;
  const TIPOS = [['saida', 'Saída (uso, perda, descarte)'], ['ajuste', 'Ajuste de inventário (+ ou −)']];
  abrirModal(`${l.produto} — lote ${l.lote || 's/n'}`, `
    <p>Validade: <b>${l.validade ? dataBR(l.validade) : '—'}</b> · Saldo: <b>${fmtQtd(saldoLote(l))} ${esc(l.unidade || '')}</b></p>
    <div class="tabela-wrap"><table><thead><tr><th>Data</th><th>Movimento</th><th class="num">Qtd</th><th>Detalhe</th></tr></thead><tbody>
      ${(l.movs || []).slice().sort((a, b) => (b.data || '').localeCompare(a.data || '')).map((m) => `<tr><td>${dataBR(m.data)}</td>
        <td>${m.tipo === 'entrada' ? 'Entrada' : m.tipo === 'saida' ? 'Saída' : 'Ajuste'}</td>
        <td class="num">${m.tipo === 'saida' ? '−' : num(m.qtd) > 0 && m.tipo === 'ajuste' ? '+' : ''}${fmtQtd(Math.abs(num(m.qtd)))}</td>
        <td>${m.osNumero ? `OS nº ${esc(m.osNumero)}` : ''}${m.obs ? ' ' + esc(m.obs) : ''}${m.usuario ? ` <small>(${esc(m.usuario)})</small>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <form class="form" id="form-mov" style="margin-top:12px">
      <label>Movimento<select name="tipo">${opcoes(TIPOS, 'saida')}</select></label>
      ${campo('Quantidade *', 'qtd', '', 'number', 'required step="0.001"')}
      ${campo('Data', 'data', hojeISO(), 'date')}
      ${campo('Motivo', 'obs', '', 'text', 'placeholder="Ex.: produto vencido descartado"')}
      <div class="form-acoes">
        <button type="button" class="btn sec perigo-texto" id="excluir-lote" style="margin-right:auto">Excluir lote</button>
        <button type="button" class="btn sec" data-cancelar>Fechar</button><button class="btn">Lançar</button></div>
    </form>`, (raiz) => {
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    $('#excluir-lote', raiz).addEventListener('click', () => {
      if (!confirmar('Excluir este lote e todo o histórico dele?')) return;
      DB.remover('estoque', id); fecharModal(); aoMudar();
    });
    $('#form-mov', raiz).addEventListener('submit', (e) => {
      e.preventDefault();
      const d = lerForm(e.target);
      const qtd = d.tipo === 'saida' ? Math.abs(num(d.qtd)) : num(d.qtd);
      if (!qtd) { avisar('Informe a quantidade.', 'erro'); return; }
      DB.salvarItem('estoque', { id, movs: [...(l.movs || []), { id: DB.novoId(), tipo: d.tipo, qtd, data: d.data || hojeISO(), obs: d.obs, usuario: (DB.perfil() || {}).nome || '' }] });
      fecharModal(); avisar('Movimento lançado.'); aoMudar();
    });
  });
}

// Baixa de estoque de uma ordem de serviço: escolhe os lotes (os que vencem primeiro aparecem antes) e as quantidades.
// Se o técnico informou o lote na execução, a quantidade dele já vem preenchida.
function janelaBaixaEstoque(osId) {
  const o = DB.obter('orcamentos', osId);
  if (!o) return;
  const lotes = DB.listar('estoque').map((l) => ({ ...l, saldo: saldoLote(l) })).filter((l) => l.saldo > 0)
    .sort((a, b) => a.produto.localeCompare(b.produto) || (a.validade || '9999').localeCompare(b.validade || '9999'));
  const jaBaixado = DB.listar('estoque').flatMap((l) => (l.movs || []).filter((m) => m.osId === osId).map((m) => ({ l, m })));
  const usados = ((o.execucao || {}).produtos || []);
  const sugestao = (l) => {
    const u = usados.find((p) => p.lote && String(p.lote).toUpperCase().includes(String(l.lote).toUpperCase()));
    const n = u && parseFloat(String(u.quantidade || '').replace(',', '.'));
    return n > 0 ? n : '';
  };
  abrirModal(`Baixa de estoque — OS nº ${o.numero}`, `
    ${jaBaixado.length ? `<div class="aviso-linha" style="margin-bottom:10px"><span>Já baixado nesta OS: ${jaBaixado.map(({ l, m }) => `${esc(l.produto)} lote ${esc(l.lote)} (${fmtQtd(m.qtd)})`).join('; ')}</span></div>` : ''}
    ${lotes.length ? `<form id="form-baixa"><div class="tabela-wrap"><table><thead><tr><th>Produto</th><th>Lote</th><th>Validade</th><th class="num">Saldo</th><th style="width:120px">Usado</th></tr></thead><tbody>
      ${lotes.map((l) => `<tr><td>${esc(l.produto)}</td><td>${esc(l.lote)}</td><td>${l.validade ? dataBR(l.validade) : ''}</td><td class="num">${fmtQtd(l.saldo)} ${esc(l.unidade || '')}</td>
        <td><input type="number" step="0.001" min="0" max="${l.saldo}" data-baixa="${l.id}" value="${sugestao(l)}"></td></tr>`).join('')}
    </tbody></table></div>
    <div class="form-acoes"><button type="button" class="btn sec" data-cancelar>Cancelar</button><button class="btn">Dar baixa</button></div></form>`
    : '<div class="vazio">Nenhum produto com saldo no estoque.</div>'}`, (raiz) => {
    const f = $('#form-baixa', raiz);
    if (!f) return;
    $('[data-cancelar]', raiz).addEventListener('click', fecharModal);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const itens = $$('[data-baixa]', f).map((i) => ({ id: i.dataset.baixa, qtd: num(i.value) })).filter((x) => x.qtd > 0);
      if (!itens.length) { avisar('Informe a quantidade usada de pelo menos um produto.', 'erro'); return; }
      const acima = itens.find((x) => x.qtd > lotes.find((l) => l.id === x.id).saldo);
      if (acima) { avisar('A quantidade passa do saldo do lote.', 'erro'); return; }
      itens.forEach(({ id, qtd }) => {
        const l = DB.obter('estoque', id);
        DB.salvarItem('estoque', { id, movs: [...(l.movs || []), { id: DB.novoId(), tipo: 'saida', qtd, data: (o.execucao || {}).dataExecucao || hojeISO(),
          osId, osNumero: o.numero, obs: nomeCliente(o.clienteId), usuario: (DB.perfil() || {}).nome || '' }] });
      });
      fecharModal();
      avisar(`Baixa feita em ${itens.length} lote(s).`);
    });
  });
}
