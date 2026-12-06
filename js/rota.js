/* Rota do dia na agenda: para cada técnico, monta no Google Maps o caminho saindo da empresa e passando pelos
   endereços dos clientes na ordem dos horários (o Google Maps deixa reordenar as paradas no celular).
   O link pode ser enviado ao técnico pelo WhatsApp. */

// Endereço do cliente para o mapa: logradouro e número, bairro, cidade.
function enderecoMapa(c) {
  if (!c) return '';
  const rua = [c.logradouro, c.numero].filter(Boolean).join(', ') || c.endereco || '';
  return [rua, c.bairro, c.cidade || 'Campo Mourão', 'PR'].filter(Boolean).join(', ');
}
// Link do Google Maps (até 9 paradas no meio do caminho; com mais, o resto fica para uma segunda rota).
function linkRota(enderecos) {
  const origem = DB.config().endereco || 'Rua Panambi, 3166, Campo Mourão, PR';
  const paradas = enderecos.slice(0, 10);
  const destino = paradas[paradas.length - 1];
  const meio = paradas.slice(0, -1);
  const p = new URLSearchParams({ api: '1', origin: origem, destination: destino, travelmode: 'driving' });
  if (meio.length) p.set('waypoints', meio.join('|'));
  return 'https://www.google.com/maps/dir/?' + p.toString();
}
// Rotas do dia: agendamentos (não cancelados) agrupados pelo técnico.
function rotasDoDia(dia) {
  const grupos = new Map();
  DB.listar('agendamentos').filter((a) => a.data === dia && a.status !== 'cancelado')
    .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''))
    .forEach((a) => {
      const tec = (a.tecnico || '').trim() || 'Sem técnico definido';
      const end = enderecoMapa(DB.obter('clientes', a.clienteId));
      if (!end) return;
      if (!grupos.has(tec)) grupos.set(tec, []);
      grupos.get(tec).push({ a, end });
    });
  return [...grupos.entries()].map(([tecnico, paradas]) => ({ tecnico, paradas }));
}
function botoesRota(dia) {
  const rotas = rotasDoDia(dia);
  if (!rotas.length) return '';
  return `<div class="rotas-dia">${rotas.map((r, i) => `<div class="rota-linha"><span><b>${esc(r.tecnico)}</b> · ${r.paradas.length} parada(s)${r.paradas.length > 10 ? ' (as 10 primeiras)' : ''}</span>
    <a class="btn sec peq" target="_blank" rel="noopener" href="${esc(linkRota(r.paradas.map((p) => p.end)))}">Ver rota no mapa</a>
    <button class="btn sec peq whats" data-rota-whats="${i}">Enviar ao técnico</button></div>`).join('')}</div>`;
}
function ligarBotoesRota(el, dia) {
  const rotas = rotasDoDia(dia);
  el.querySelectorAll('[data-rota-whats]').forEach((b) => b.addEventListener('click', () => {
    const r = rotas[Number(b.dataset.rotaWhats)];
    const colab = colabPorNome(r.tecnico);
    const lista = r.paradas.map((p, i) => `${i + 1}. ${p.a.hora || ''} ${nomeCliente(p.a.clienteId)} — ${p.end}${p.a.servico ? ` (${p.a.servico})` : ''}`).join('\n');
    const msg = `Rota de ${dataBR(dia)}:\n${lista}\n\nMapa: ${linkRota(r.paradas.map((p) => p.end))}`;
    const fone = colab && digitos(colab.telefone);
    window.open(fone ? `https://wa.me/55${fone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  }));
}
