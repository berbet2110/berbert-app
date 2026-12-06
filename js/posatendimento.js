/* Pós-atendimento: depois do serviço, uma mensagem pelo WhatsApp perguntando se ficou tudo certo, com o link para
   avaliar a empresa no Google (Configurações → "Link de avaliação no Google"). A mensagem sai com um clique
   (o WhatsApp não permite envio automático sem um serviço pago); a OS fica marcada como "enviado". */

const DIAS_POS = 45; // ordens finalizadas nos últimos 45 dias
const dataServico = (o) => (o.execucao && o.execucao.dataExecucao) || o.data || '';
function pendentesPos() {
  if (!DB.pode('orcamentos')) return [];
  const de = somarDias(hojeISO(), -DIAS_POS);
  return DB.listar('orcamentos').filter((o) => statusOrc(o) === 'finalizado' && !o.posAtendimento && dataServico(o) >= de && dataServico(o) <= hojeISO());
}
function mensagemPos(o, cli) {
  const cfg = DB.config();
  const servico = (o.itens || []).map((i) => i.descricao).filter((d) => d && !/importado do sistema anterior/i.test(d)).join(', ');
  return `Olá${cli.contato || cli.nome ? ', ' + (cli.contato || cli.nome).split(' ')[0] : ''}! Aqui é da ${cfg.empresa || 'Dedetizadora Berbert'}. `
    + `Passando para saber se ficou tudo certo com o serviço${servico ? ` de ${servico.toLowerCase()}` : ''} feito em ${dataBR(dataServico(o))}. `
    + 'Qualquer coisa, é só chamar por aqui.'
    + (cfg.linkAvaliacao ? `\n\nSe puder, avalie nosso atendimento no Google, leva menos de um minuto e ajuda muito: ${cfg.linkAvaliacao}` : '')
    + '\n\nObrigado pela confiança!';
}

let abaPos = 'pendentes';
const estadoPos = { pagina: 1 };
function posatendimento(el) {
  const cfg = DB.config();
  const pend = pendentesPos().sort((a, b) => dataServico(b).localeCompare(dataServico(a)));
  const enviados = DB.listar('orcamentos').filter((o) => o.posAtendimento).sort((a, b) => (b.posAtendimento.em || '').localeCompare(a.posAtendimento.em || ''));
  const lista = abaPos === 'pendentes' ? pend : enviados;
  const pag = paginar(lista, estadoPos);
  el.innerHTML = `
    <div class="cabecalho"><h2>Pós-atendimento</h2></div>
    ${cfg.linkAvaliacao ? '' : `<div class="cartao aviso-linha"><span>Cadastre o <b>link de avaliação no Google</b> em Configurações para ele ir junto na mensagem.
      No Google Perfil da Empresa, clique em "Pedir avaliações" e copie o link.</span>${DB.perfil().admin ? '<button class="btn sec" id="ir-config">Abrir Configurações</button>' : ''}</div>`}
    <p class="ajuda">Ordens de serviço finalizadas nos últimos ${DIAS_POS} dias. O botão abre o WhatsApp do cliente com a mensagem pronta; depois de enviar, a ordem sai desta lista.</p>
    <div class="abas"><button class="aba ${abaPos === 'pendentes' ? 'ativa' : ''}" data-aba="pendentes">A enviar <span class="cont">${pend.length}</span></button>
      <button class="aba ${abaPos === 'enviados' ? 'ativa' : ''}" data-aba="enviados">Enviados <span class="cont">${enviados.length}</span></button></div>
    <div class="cartao" style="padding:0">${lista.length ? `<div class="tabela-wrap"><table><thead><tr><th>OS</th><th>Data do serviço</th><th>Cliente</th><th>Telefone</th><th>${abaPos === 'pendentes' ? 'Ações' : 'Enviado'}</th></tr></thead><tbody>
      ${pag.itens.map((o) => { const c = DB.obter('clientes', o.clienteId) || {}; return `<tr><td><a href="#" class="link-cliente" data-os="${o.id}">${esc(o.numero)}</a></td>
        <td>${dataBR(dataServico(o))}</td><td>${esc(c.nome || '')}</td><td>${esc(c.telefone || '')}</td>
        <td>${abaPos === 'pendentes' ? `<div class="acoes"><button class="btn sec peq whats" data-enviar="${o.id}">WhatsApp</button>
          <button class="btn sec peq" data-pular="${o.id}" title="Tirar da lista sem enviar">Não enviar</button></div>`
          : `${o.posAtendimento.pulado ? 'Não enviado' : 'Enviado'} em ${dataBR((o.posAtendimento.em || '').slice(0, 10))}${o.posAtendimento.por ? ` <small>(${esc(o.posAtendimento.por)})</small>` : ''}`}</td></tr>`; }).join('')}
    </tbody></table></div><div class="paginacao-caixa">${pag.html}</div>` : `<div class="vazio">${abaPos === 'pendentes' ? 'Nenhuma mensagem para enviar agora.' : 'Nenhuma mensagem enviada ainda.'}</div>`}</div>`;
  const marcar = (id, pulado) => DB.salvarItem('orcamentos', { id, posAtendimento: { em: new Date().toISOString(), por: (DB.perfil() || {}).nome || '', ...(pulado ? { pulado: true } : {}) } });
  $('.abas', el).addEventListener('click', (e) => { const b = e.target.closest('[data-aba]'); if (b) { abaPos = b.dataset.aba; estadoPos.pagina = 1; posatendimento(el); } });
  const cx = $('.paginacao-caixa', el);
  if (cx) ligarPaginacao(cx, estadoPos, () => posatendimento(el));
  const irCfg = $('#ir-config', el);
  if (irCfg) irCfg.addEventListener('click', () => irPara('config'));
  el.querySelectorAll('[data-os]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); abrirOrcamento(a.dataset.os); }));
  el.querySelectorAll('[data-enviar]').forEach((b) => b.addEventListener('click', () => {
    const o = DB.obter('orcamentos', b.dataset.enviar);
    const c = DB.obter('clientes', o.clienteId) || {};
    whatsCliente(c, mensagemPos(o, c));
    marcar(o.id, false);
    posatendimento(el);
  }));
  el.querySelectorAll('[data-pular]').forEach((b) => b.addEventListener('click', () => { marcar(b.dataset.pular, true); posatendimento(el); }));
}
