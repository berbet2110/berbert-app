/* Nota fiscal de VENDA (NF-e modelo 55, SEFAZ-PR): emissão com produtos do cadastro, DANFE e cancelamento.
   A montagem, a assinatura e o envio ficam na função "fiscal" do servidor (ações nfe-*). */

const FORMAS_PAG = [['01', 'Dinheiro'], ['17', 'PIX'], ['15', 'Boleto'], ['03', 'Cartão de crédito'], ['04', 'Cartão de débito'],
  ['05', 'Crédito loja'], ['99', 'Outros'], ['90', 'Sem pagamento']];

// Código de barras CODE-128 (conjunto C, só números) em SVG, para a chave de acesso no DANFE.
const C128 = '11011001100110011011001100110011010010011000100100011001000100110010011001000100110001001000110010011001001000110010001001100010010010110011100100110111001001100111010111001100100111011001001110011011001110010110010111001100100111011011100100110011101001110110111011101001100111001011001110010011011101100100111001101001110011001011011011000110110001101100011011010100011000100010110001000100011010110001000100011010001000110001011010001000110001010001100010001010110111000101100011101000110111010111011000101110001101000111011011101110110110100011101100010111011011101000110111000101101110111011101011000111010001101110001011011101101000111011000101110001101011101111010110010000101111000101010100110000101000011001001011000010010000110100001011001000010011010110010000101100001001001101000010011000010100001101001000011001011000010010110010100001111011101011000010100100011110101010011110010010111100100100111101011110010010011110100100111100101111010010011110010100111100100101101101111011011110110111101101101010111100010100011110100010111101011110100010111100010111101010001111010001010111011110101111011101110101111011110101110110100001001101001000011010011100';
function barrasCode128C(digs) {
  const cod = (i) => C128.slice(i * 11, i * 11 + 11);
  const vals = [105];
  for (let i = 0; i < digs.length; i += 2) vals.push(Number(digs.slice(i, i + 2)));
  const soma = vals.reduce((t, v, i) => t + v * (i || 1), 0) % 103;
  const bits = vals.map(cod).join('') + cod(soma) + '1100011101011';
  let x = 0; const rects = [];
  for (let i = 0; i < bits.length;) {
    let j = i; while (j < bits.length && bits[j] === bits[i]) j++;
    if (bits[i] === '1') rects.push(`<rect x="${x}" y="0" width="${j - i}" height="40"/>`);
    x += j - i; i = j;
  }
  return `<svg viewBox="0 0 ${x} 40" preserveAspectRatio="none" class="dnf-barras">${rects.join('')}</svg>`;
}

async function painelNfe(caixa) {
  const adm = DB.perfil().admin;
  const desenhar = (c, erro) => {
    const prod = Number(c.ambiente) === 1;
    caixa.innerHTML = `<h3>Nota fiscal de venda (NF-e — SEFAZ-PR)</h3>
      ${erro ? `<p class="erro">${esc(erro)}</p>` : ''}
      <p class="ajuda">Venda de produtos com o certificado A1. IE <b>${esc(c.emit.ie)}</b> · série <b>${esc(c.serie)}</b> · Simples Nacional, CSOSN <b>${esc(c.csosn)}</b>
        · CFOP <b>5102</b> (dentro do PR) ou <b>6102</b> (fora do PR), escolhido sozinho pelo endereço do cliente. O NCM vem do cadastro de cada produto.</p>
      <p style="margin:0 0 12px">Situação: ${prod ? '<span class="tag verde">PRODUÇÃO — notas valem de verdade</span>' : '<span class="tag amarelo">HOMOLOGAÇÃO — notas de teste, sem valor fiscal</span>'}</p>
      <form class="form" id="form-nfe">
        <label>Ambiente<select name="ambiente" ${adm ? '' : 'disabled'}>${opcoes([['2', 'Homologação (teste, sem valor fiscal)'], ['1', 'Produção (nota de verdade)']], String(c.ambiente))}</select></label>
        <label>Forma de pagamento padrão<select name="tPag" ${adm ? '' : 'disabled'}>${opcoes(FORMAS_PAG, c.tPag)}</select></label>
        <label>Próximo nº da NF-e — produção<input name="prox1" type="number" min="1" value="${esc(c.proximo['1'])}" ${adm ? '' : 'disabled'}></label>
        <label>Próximo nº da NF-e — homologação<input name="prox2" type="number" min="1" value="${esc(c.proximo['2'])}" ${adm ? '' : 'disabled'}></label>
        <label class="full">Natureza da operação<input name="natOp" value="${esc(c.natOp)}" ${adm ? '' : 'disabled'}></label>
        <label class="full">Informações complementares (saem em todas as notas de venda)<textarea name="infCpl" ${adm ? '' : 'disabled'}>${esc(c.infCpl)}</textarea></label>
        <p class="ajuda full" style="margin:0">A produção continua a numeração do sistema anterior (a próxima era a 351). O número avança sozinho a cada nota.</p>
        <h4 class="full" style="margin:14px 0 0">Responsável técnico (exigido pela SEFAZ-PR)</h4>
        <p class="ajuda full" style="margin:0">A SEFAZ-PR só aceita a nota se o CNPJ abaixo for o responsável técnico cadastrado para a empresa,
          com o código de segurança (CSRT) que ela fornece no credenciamento. ${c.temCSRT ? '<span class="tag verde">CSRT guardado</span>' : '<span class="tag amarelo">CSRT ainda não informado</span>'}</p>
        <label>CNPJ do responsável técnico<input name="rtCnpj" value="${esc(c.respTec?.cnpj || '')}" ${adm ? '' : 'disabled'}></label>
        <label>Contato<input name="rtContato" value="${esc(c.respTec?.contato || '')}" ${adm ? '' : 'disabled'}></label>
        <label>E-mail<input name="rtEmail" value="${esc(c.respTec?.email || '')}" ${adm ? '' : 'disabled'}></label>
        <label>Telefone<input name="rtFone" value="${esc(c.respTec?.fone || '')}" ${adm ? '' : 'disabled'}></label>
        <label>ID do CSRT (2 dígitos)<input name="rtId" maxlength="2" value="${esc(c.respTec?.idCSRT || '')}" ${adm ? '' : 'disabled'}></label>
        <label>Código CSRT<input name="rtCsrt" type="password" autocomplete="off" placeholder="${c.temCSRT ? 'guardado — deixe em branco para manter' : 'cole aqui o código da SEFAZ'}" ${adm ? '' : 'disabled'}></label>
        <label class="full chk"><input type="checkbox" name="rtEnviar" ${c.enviarRespTec ? 'checked' : ''} ${adm ? '' : 'disabled'}> Enviar o responsável técnico em todas as notas</label>
        ${adm ? '<div class="form-acoes"><button class="btn">Salvar</button></div>' : ''}
      </form>`;
    const form = $('#form-nfe', caixa);
    if (adm) form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (form.ambiente.value === '1' && Number(c.ambiente) !== 1
        && !confirmar('Ligar a PRODUÇÃO da NF-e? A partir de agora as notas de venda valem de verdade e vão para a SEFAZ.')) return;
      enviando($('button', form), async () => {
        try {
          const r = await DB.fiscal('nfe-salvar-config', { config: {
            ambiente: form.ambiente.value, tPag: form.tPag.value, natOp: form.natOp.value, infCpl: form.infCpl.value,
            proximo: { 1: form.prox1.value, 2: form.prox2.value },
            respTec: { cnpj: form.rtCnpj.value, contato: form.rtContato.value, email: form.rtEmail.value, fone: form.rtFone.value, idCSRT: form.rtId.value },
            enviarRespTec: form.rtEnviar.checked, csrt: form.rtCsrt.value } });
          avisar('Dados da nota de venda salvos.');
          desenhar(r.config);
        } catch (err) { desenhar(c, err.message); }
      });
    });
  };
  try { desenhar((await DB.fiscal('nfe-config')).config); } catch (err) { caixa.innerHTML = `<h3>Nota fiscal de venda (NF-e)</h3><p class="erro">${esc(err.message)}</p>`; }
}

// Nova nota de venda: cliente + produtos do cadastro (NCM, unidade e preço vêm do produto).
async function novaNotaVenda(aoTerminar, preset = {}) {
  abrirModal('Nova nota de venda', '<div class="vazio">Carregando...</div>');
  let cfg;
  try { cfg = (await DB.fiscal('nfe-config')).config; } catch (err) { $('#modal-corpo').innerHTML = `<p class="erro">${esc(err.message)}</p>`; return; }
  const prod = Number(cfg.ambiente) === 1;
  const rotulo = prod ? 'Emitir nota de venda' : 'Emitir nota de teste';
  const produtos = DB.catalogo('produtos').filter((p) => p.ativo !== false).sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
  const opcoesProd = '<option value="">— escolha o produto —</option>' + produtos.map((p) =>
    `<option value="${p.id}">${esc(p.nome)}${digitos(p.ncm).length === 8 ? '' : ' (sem NCM)'}</option>`).join('');
  $('#modal-titulo').textContent = prod ? 'Nova nota de venda (NF-e)' : 'Nova nota de venda — TESTE';
  $('#modal-corpo').innerHTML = `
    ${prod ? '' : '<p class="aviso-teste"><b>HOMOLOGAÇÃO</b> — nota de teste da SEFAZ, sem valor fiscal. Para emitir de verdade, troque para Produção em Notas fiscais → Configurações da nota.</p>'}
    <form class="form" id="form-venda">
      ${campoCliente(preset.clienteId || '')}
      <div class="full det" id="nv-dest"></div>
      <div class="full" id="nv-avisos"></div>
      <div class="full"><span class="rotulo-campo">Produtos</span>
        <div class="tabela-wrap"><table class="nv-itens"><thead><tr><th>Produto</th><th style="width:90px">Qtd.</th><th style="width:120px">Preço unit. (R$)</th><th style="width:110px" class="num">Total</th><th></th></tr></thead>
        <tbody></tbody></table></div>
        <button type="button" class="btn sec peq" id="nv-add" style="margin-top:6px">+ Adicionar produto</button></div>
      <label>Forma de pagamento<select name="tPag">${opcoes(FORMAS_PAG, cfg.tPag)}</select></label>
      <div class="nv-total"><span>Total da nota</span><b id="nv-total">R$ 0,00</b></div>
      <label class="full">Observação na nota (opcional)<textarea name="infCpl" placeholder="Ex.: referente ao pedido..."></textarea></label>
      <div class="form-acoes"><button class="btn">${rotulo}</button></div>
    </form>`;
  const form = $('#form-venda');
  ligarCampoCliente(form);
  const tbody = $('.nv-itens tbody', form);
  const linha = () => {
    tbody.insertAdjacentHTML('beforeend', `<tr><td><select class="nv-prod">${opcoesProd}</select><small class="suave nv-ncm"></small></td>
      <td><input class="nv-qtd" inputmode="decimal" value="1"></td><td><input class="nv-preco" inputmode="decimal"></td>
      <td class="num nv-sub">—</td><td><button type="button" class="btn sec peq nv-rm" title="Remover">&times;</button></td></tr>`);
  };
  const ler = () => $$('tr', tbody).map((tr) => {
    const p = DB.catalogo('produtos').find((x) => x.id === $('.nv-prod', tr).value);
    return { tr, p, qtd: num($('.nv-qtd', tr).value), preco: num($('.nv-preco', tr).value) };
  });
  const recalc = () => {
    let total = 0;
    ler().forEach(({ tr, p, qtd, preco }) => {
      const sub = Math.round(qtd * preco * 100) / 100; total += sub;
      $('.nv-sub', tr).textContent = p && sub ? moeda(sub) : '—';
      $('.nv-ncm', tr).innerHTML = p ? (digitos(p.ncm).length === 8 ? `NCM ${esc(p.ncm)} · ${esc(p.unidade || 'UN')}` : '<span class="perigo-texto">sem NCM — corrija em Cadastros → Produtos</span>') : '';
    });
    $('#nv-total').textContent = moeda(total);
  };
  tbody.addEventListener('change', (e) => {
    if (e.target.classList.contains('nv-prod')) {
      const p = DB.catalogo('produtos').find((x) => x.id === e.target.value);
      const campoPreco = $('.nv-preco', e.target.closest('tr'));
      if (p && p.preco && !num(campoPreco.value)) campoPreco.value = num(p.preco).toFixed(2).replace('.', ',');
    }
    recalc();
  });
  tbody.addEventListener('input', recalc);
  tbody.addEventListener('click', (e) => { if (e.target.closest('.nv-rm')) { e.target.closest('tr').remove(); recalc(); } });
  $('#nv-add', form).addEventListener('click', linha);
  linha();
  const mostrarCliente = (cli) => {
    const doc = digitos(cli.documento);
    $('#nv-dest').innerHTML = linhaNf('Destinatário', esc(cli.nome || '—') + (fmtDocNf(doc) ? ` — ${fmtDocNf(doc)}` : ''))
      + linhaNf('Endereço', esc([montarEndereco(cli) || cli.endereco, cli.bairro, cli.cidade, cli.cep && 'CEP ' + cli.cep].filter(Boolean).join(', ') || '—'));
    const avisos = [];
    if (doc.length !== 11 && doc.length !== 14) avisos.push('A nota de venda precisa do <b>CPF ou CNPJ</b> do cliente — complete o cadastro antes de emitir.');
    if (!digitos(cli.cep)) avisos.push('Cliente sem <b>CEP</b>: a SEFAZ exige o endereço completo do destinatário.');
    if (doc.length === 14) avisos.push(digitos(cli.ie).length >= 8 ? `Empresa com IE ${esc(cli.ie)}: sai como contribuinte do ICMS.` : 'Empresa sem IE no cadastro: sai como não contribuinte (consumidor final).');
    $('#nv-avisos').innerHTML = avisos.map((a) => `<p class="aviso-teste">${a}</p>`).join('');
  };
  form.addEventListener('cliente-escolhido', (e) => mostrarCliente(e.detail));
  if (preset.clienteId && DB.obter('clientes', preset.clienteId)) mostrarCliente(DB.obter('clientes', preset.clienteId));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const clienteId = form.clienteId.value;
    if (!clienteId) return avisar('Escolha o cliente.', 'erro');
    const linhas = ler().filter((l) => l.p);
    if (!linhas.length) return avisar('Escolha pelo menos um produto.', 'erro');
    const ruim = linhas.find((l) => digitos(l.p.ncm).length !== 8);
    if (ruim) return avisar(`"${ruim.p.nome}" está sem NCM. Corrija em Cadastros → Produtos.`, 'erro', 7000);
    if (linhas.some((l) => !(l.qtd > 0) || !(l.preco > 0))) return avisar('Confira a quantidade e o preço de cada produto.', 'erro');
    const itens = linhas.map(({ p, qtd, preco }) => ({ codigo: p.codigo || '', descricao: p.nome, ncm: digitos(p.ncm), unidade: p.unidade || 'UN', qtd, valorUnit: preco }));
    const total = itens.reduce((t, i) => t + Math.round(i.qtd * i.valorUnit * 100) / 100, 0);
    const cli = DB.obter('clientes', clienteId) || {};
    if (prod && !confirmar(`Emitir a NF-e de venda de ${moeda(total)} para ${cli.nome || 'o cliente'}? Depois de autorizada, só dá para cancelar em até 24 horas.`)) return;
    const b = $('.form-acoes button', form); b.disabled = true; b.textContent = 'Enviando para a SEFAZ...';
    DB.fiscal('nfe-emitir', { clienteId, itens, tPag: form.tPag.value, infCpl: form.infCpl.value, osId: preset.osId || '' })
      .then((r) => {
        DB.salvarItem('notas', r.nota);
        avisar(`NF-e nº ${r.nota.numero} autorizada!`);
        if (aoTerminar) aoTerminar();
        verNotaVenda(r.nota);
      })
      .catch((err) => {
        avisar('Nota não emitida.', 'erro'); b.disabled = false; b.textContent = rotulo;
        let p = $('#nf-erro'); if (!p) { p = document.createElement('p'); p.id = 'nf-erro'; p.className = 'erro full'; form.prepend(p); }
        p.textContent = err.message;
      });
  });
}

function verNotaVenda(n) {
  if (!n) return;
  const podeCancelar = n.situacao !== 'cancelada' && (Date.now() - new Date(n.emitidaEm).getTime()) < 24 * 3600 * 1000;
  abrirModal(`NF-e nº ${n.numero || ''}${n.ambiente === 2 ? ' (TESTE)' : ''}`, `
    ${n.ambiente === 2 ? '<p class="aviso-teste"><b>Nota de TESTE</b> — emitida em homologação, sem valor fiscal.</p>' : ''}
    ${n.situacao === 'cancelada' ? `<p class="erro"><b>CANCELADA</b> em ${esc(new Date(n.canceladaEm).toLocaleString('pt-BR'))} — ${esc(n.motivoCancelamento || '')}</p>` : ''}
    <div class="det">
      ${linhaNf('Cliente', esc(n.clienteNome || '—') + (n.clienteDoc ? ` — ${fmtDocNf(n.clienteDoc)}` : ''))}
      ${linhaNf('Valor', moeda(n.valor))}
      ${linhaNf('Emitida em', esc(new Date(n.emitidaEm).toLocaleString('pt-BR')))}
      ${linhaNf('Produtos', (n.itens || []).map((i) => `${esc(String(i.qtd).replace('.', ','))} ${esc(i.unidade)} — ${esc(i.descricao)} (${moeda(i.qtd * i.valorUnit)})`).join('<br>') || esc(n.descricao || ''))}
      ${linhaNf('Série / nº', esc(`${n.serie} / ${n.numero}`))}
      ${linhaNf('Protocolo', esc(n.protocolo || '—'))}
      ${linhaNf('Chave de acesso', `<code class="chave-nfse">${esc(n.chave)}</code>`)}
    </div>
    <div class="form-acoes">
      ${podeCancelar ? '<button class="btn sec perigo-texto" id="nf-cancelar">Cancelar nota</button>' : ''}
      <button class="btn sec" id="nf-copiar">Copiar chave</button>
      <button class="btn" id="nf-pdf">PDF / Imprimir (DANFE)</button>
    </div>
    <p class="ajuda">Na janela de impressão, escolha <b>Salvar como PDF</b> para guardar ou mandar ao cliente.</p>`, (m) => {
    $('#nf-copiar', m).addEventListener('click', () => navigator.clipboard.writeText(n.chave).then(() => avisar('Chave copiada.')));
    $('#nf-pdf', m).addEventListener('click', (e) => {
      const b = e.currentTarget; const t = b.textContent; b.disabled = true; b.textContent = 'Gerando...';
      DB.fiscal('nfse-xml', { chave: n.chave }).then(({ xml }) => imprimir(danfeHTML(xml, n)))
        .catch((err) => avisar(err.message, 'erro', 8000)).finally(() => { b.disabled = false; b.textContent = t; });
    });
    const canc = $('#nf-cancelar', m);
    if (canc) canc.addEventListener('click', () => {
      const motivo = prompt('Motivo do cancelamento (mínimo 15 letras), ex.: "Nota emitida com valor errado":');
      if (motivo === null) return;
      if (motivo.trim().length < 15) return avisar('O motivo precisa ter pelo menos 15 letras.', 'erro');
      canc.disabled = true; canc.textContent = 'Cancelando...';
      DB.fiscal('nfe-cancelar', { chave: n.chave, justificativa: motivo.trim() })
        .then((r) => { DB.salvarItem('notas', r.nota); avisar('Nota cancelada na SEFAZ.'); verNotaVenda(r.nota); render(); })
        .catch((err) => { avisar(err.message, 'erro', 9000); canc.disabled = false; canc.textContent = 'Cancelar nota'; });
    });
  });
}

// DANFE (retrato) montado com o XML autorizado (nfeProc).
function danfeHTML(xml, n = {}) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const el = (raiz, nome) => (raiz ? raiz.getElementsByTagNameNS('*', nome)[0] : null);
  const tx = (raiz, nome) => { const e = el(raiz, nome); return e ? e.textContent.trim() : ''; };
  const inf = el(doc, 'infNFe'), ide = el(inf, 'ide'), emit = el(inf, 'emit'), dest = el(inf, 'dest');
  const eE = el(emit, 'enderEmit'), eD = el(dest, 'enderDest'), tot = el(inf, 'ICMSTot'), prot = el(doc, 'infProt');
  const chave = (inf.getAttribute('Id') || '').replace(/^NFe/, '');
  const chaveFmt = chave.replace(/(\d{4})/g, '$1 ').trim();
  const dt = (v) => (v ? v.slice(0, 10).split('-').reverse().join('/') : '');
  const hr = (v) => (v ? v.slice(11, 19) : '');
  const cep = (c) => (c ? c.replace(/^(\d{5})(\d{3})$/, '$1-$2') : '');
  const fone = (f) => (f ? f.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3') : '');
  const v2 = (v) => num(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const v4 = (v) => num(v).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const docD = tx(dest, 'CNPJ') || tx(dest, 'CPF');
  const c = (rot, val, cls = '') => `<div class="dnf-c ${cls}"><b>${rot}</b><span>${val === '' || val === undefined ? '&nbsp;' : val}</span></div>`;
  const numNF = tx(ide, 'nNF').padStart(9, '0').replace(/^(\d{3})(\d{3})(\d{3})$/, '$1.$2.$3');
  const serie = tx(ide, 'serie').padStart(3, '0');
  const itens = [...doc.getElementsByTagNameNS('*', 'det')].map((d) => {
    const p = el(d, 'prod'), icms = el(d, 'ICMS');
    const csosn = icms ? (tx(icms, 'CSOSN') || tx(icms, 'CST')) : '';
    return `<tr><td>${esc(tx(p, 'cProd'))}</td><td class="dnf-desc">${esc(tx(p, 'xProd'))}</td><td>${esc(tx(p, 'NCM'))}</td><td>0${esc(csosn)}</td>
      <td>${esc(tx(p, 'CFOP'))}</td><td>${esc(tx(p, 'uCom'))}</td><td class="n">${v4(tx(p, 'qCom'))}</td><td class="n">${v4(tx(p, 'vUnCom'))}</td>
      <td class="n">${v2(tx(p, 'vProd'))}</td><td class="n">0,00</td><td class="n">0,00</td><td class="n">0,00</td><td class="n">0,00</td><td class="n">0,00</td></tr>`;
  }).join('');
  const marca = n.situacao === 'cancelada' ? 'CANCELADA' : tx(ide, 'tpAmb') === '2' ? 'SEM VALOR FISCAL' : '';
  const pag = el(inf, 'detPag');
  const formaPag = (FORMAS_PAG.find(([k]) => k === tx(pag, 'tPag')) || [, tx(pag, 'tPag')])[1];
  return `<style>@page { size: A4; margin: 6mm; }</style><div class="danfe">
    ${marca ? `<div class="dnf-marca">${marca}</div>` : ''}
    <div class="dnf-canhoto">
      <div class="dnf-canhoto-txt">${c('', `RECEBEMOS DE ${esc(tx(emit, 'xNome'))} OS PRODUTOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO. EMISSÃO: ${dt(tx(ide, 'dhEmi'))} · DESTINATÁRIO: ${esc(tx(dest, 'xNome'))} · VALOR TOTAL: R$ ${v2(tx(tot, 'vNF'))}`, 'dnf-sem-rot')}
        <div class="dnf-lin">${c('DATA DE RECEBIMENTO', '', 'w30')}${c('IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR', '')}</div></div>
      <div class="dnf-canhoto-nf"><b>NF-e</b><span>Nº ${numNF}</span><span>Série ${serie}</span></div>
    </div>
    <div class="dnf-corte"></div>
    <div class="dnf-topo">
      <div class="dnf-emit"><img src="img/logo-escura.webp" alt="">
        <div><b>${esc(tx(emit, 'xNome'))}</b><br>${esc(tx(eE, 'xLgr'))}, ${esc(tx(eE, 'nro'))}<br>${esc(tx(eE, 'xBairro'))} - ${cep(tx(eE, 'CEP'))}<br>${esc(tx(eE, 'xMun'))} - ${esc(tx(eE, 'UF'))} · Fone: ${fone(tx(eE, 'fone'))}</div></div>
      <div class="dnf-tit"><b>DANFE</b><small>Documento Auxiliar da Nota Fiscal Eletrônica</small>
        <div class="dnf-es"><span>0 - ENTRADA<br>1 - SAÍDA</span><b>${esc(tx(ide, 'tpNF'))}</b></div>
        <b>Nº ${numNF}</b><b>SÉRIE ${serie}</b><small>FOLHA 1/1</small></div>
      <div class="dnf-chave">${barrasCode128C(chave)}
        ${c('CHAVE DE ACESSO', `<span class="dnf-chave-num">${chaveFmt}</span>`)}
        <p>Consulta de autenticidade no portal nacional da NF-e www.nfe.fazenda.gov.br/portal ou no site da Sefaz Autorizadora</p></div>
    </div>
    <div class="dnf-lin">${c('NATUREZA DA OPERAÇÃO', esc(tx(ide, 'natOp')), 'w60')}${c('PROTOCOLO DE AUTORIZAÇÃO DE USO', prot ? `${esc(tx(prot, 'nProt'))} - ${dt(tx(prot, 'dhRecbto'))} ${hr(tx(prot, 'dhRecbto'))}` : '')}</div>
    <div class="dnf-lin">${c('INSCRIÇÃO ESTADUAL', esc(tx(emit, 'IE')))}${c('INSC. ESTADUAL DO SUBST. TRIBUT.', '')}${c('CNPJ', fmtDocNf(tx(emit, 'CNPJ')))}</div>
    <h4>DESTINATÁRIO / REMETENTE</h4>
    <div class="dnf-lin">${c('NOME / RAZÃO SOCIAL', esc(tx(dest, 'xNome')), 'w60')}${c('CNPJ / CPF', fmtDocNf(docD))}${c('DATA DA EMISSÃO', dt(tx(ide, 'dhEmi')), 'w15')}</div>
    <div class="dnf-lin">${c('ENDEREÇO', esc([tx(eD, 'xLgr'), tx(eD, 'nro'), tx(eD, 'xCpl')].filter(Boolean).join(', ')), 'w45')}${c('BAIRRO / DISTRITO', esc(tx(eD, 'xBairro')))}${c('CEP', cep(tx(eD, 'CEP')), 'w12')}${c('DATA DA SAÍDA', dt(tx(ide, 'dhSaiEnt')), 'w15')}</div>
    <div class="dnf-lin">${c('MUNICÍPIO', esc(tx(eD, 'xMun')), 'w35')}${c('FONE / FAX', fone(tx(eD, 'fone')))}${c('UF', esc(tx(eD, 'UF')), 'w6')}${c('INSCRIÇÃO ESTADUAL', esc(tx(dest, 'IE')))}${c('HORA DA SAÍDA', hr(tx(ide, 'dhSaiEnt')), 'w15')}</div>
    <h4>PAGAMENTO</h4>
    <div class="dnf-lin">${c('FORMA', esc(formaPag))}${c('VALOR', 'R$ ' + v2(tx(pag, 'vPag')))}</div>
    <h4>CÁLCULO DO IMPOSTO</h4>
    <div class="dnf-lin">${c('BASE DE CÁLC. DO ICMS', v2(tx(tot, 'vBC')))}${c('VALOR DO ICMS', v2(tx(tot, 'vICMS')))}${c('BASE DE CÁLC. ICMS S.T.', v2(tx(tot, 'vBCST')))}${c('VALOR DO ICMS SUBST.', v2(tx(tot, 'vST')))}${c('V. TOTAL PRODUTOS', v2(tx(tot, 'vProd')))}</div>
    <div class="dnf-lin">${c('VALOR DO FRETE', v2(tx(tot, 'vFrete')))}${c('VALOR DO SEGURO', v2(tx(tot, 'vSeg')))}${c('DESCONTO', v2(tx(tot, 'vDesc')))}${c('OUTRAS DESPESAS', v2(tx(tot, 'vOutro')))}${c('VALOR TOTAL IPI', v2(tx(tot, 'vIPI')))}${c('V. TOTAL DA NOTA', `<strong>${v2(tx(tot, 'vNF'))}</strong>`)}</div>
    <h4>TRANSPORTADOR / VOLUMES TRANSPORTADOS</h4>
    <div class="dnf-lin">${c('NOME / RAZÃO SOCIAL', '', 'w45')}${c('FRETE POR CONTA', '9-Sem Ocorrência de Transporte')}${c('CÓDIGO ANTT', '')}${c('PLACA DO VEÍCULO', '')}${c('UF', '', 'w6')}</div>
    <h4>DADOS DOS PRODUTOS / SERVIÇOS</h4>
    <table class="dnf-itens"><thead><tr><th>CÓDIGO</th><th>DESCRIÇÃO DO PRODUTO / SERVIÇO</th><th>NCM/SH</th><th>O/CSOSN</th><th>CFOP</th><th>UN</th><th>QUANT</th><th>VALOR UNIT</th><th>VALOR TOTAL</th><th>B.CÁLC ICMS</th><th>VALOR ICMS</th><th>VALOR IPI</th><th>ALÍQ. ICMS</th><th>ALÍQ. IPI</th></tr></thead>
      <tbody>${itens}</tbody></table>
    <h4>DADOS ADICIONAIS</h4>
    <div class="dnf-lin dnf-adic">${c('INFORMAÇÕES COMPLEMENTARES', esc(tx(el(inf, 'infAdic'), 'infCpl')), 'w70')}${c('RESERVADO AO FISCO', '')}</div>
  </div>`;
}
