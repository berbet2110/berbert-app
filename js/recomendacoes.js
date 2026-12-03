/* Documento "Recomendações e Medidas de Segurança" entregue ao cliente, na identidade visual da Berbert.
   Sai da ordem de serviço já com cliente, endereço, serviço, data e técnico preenchidos; os dados da empresa e do
   responsável técnico vêm de Configurações e do modelo de certificado (Laudos). */
const CSS_RECOMENDACOES = `@import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap');
@page { size: A4; margin: 12mm 13mm 12mm; }
.doc.rec { margin: 0; font-family: 'Manrope', 'Inter', system-ui, sans-serif; color: #26331f; font-size: 9.6pt; line-height: 1.45;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc.rec .rec-topo { position: relative; background: #26331f; color: #fff; border-radius: 4mm; padding: 9mm 9mm 8mm; overflow: hidden; }
.doc.rec .rec-topo .formas { position: absolute; right: -14mm; top: -10mm; width: 70mm; height: 70mm; opacity: .95; }
.doc.rec .rec-topo .logo-caixa { background: #fff; display: inline-block; border-radius: 2.5mm; padding: 3mm 4mm; }
.doc.rec .rec-topo .logo-caixa img { height: 13mm; display: block; }
.doc.rec .rec-topo .rec-rotulo { margin-top: 7mm; font-size: 8pt; letter-spacing: .18em; text-transform: uppercase; color: #8fbc24; font-weight: 700; }
.doc.rec .rec-topo h1 { margin: 1.5mm 0 2mm; font-size: 23pt; line-height: 1.08; font-weight: 800; max-width: 125mm; }
.doc.rec .rec-topo h1 span { color: #ff6a00; }
.doc.rec .rec-topo p { margin: 0; max-width: 128mm; color: #dfe6d6; font-size: 9.6pt; }
.doc.rec .ficha { display: grid; grid-template-columns: 2.2fr 1fr; gap: 2.5mm 5mm; margin: 5mm 0 2mm; padding: 4mm 5mm; border: 1.5px solid #dfe8cf; border-radius: 3mm; }
.doc.rec .ficha div { font-size: 8.4pt; color: #5b6457; border-bottom: 1px solid #c9d3bd; padding-bottom: 1mm; min-height: 7mm; display: flex; align-items: flex-end; }
.doc.rec .ficha div b { color: #2f5a12; margin-right: 2mm; }
.doc.rec .ficha .larga { grid-column: 1 / -1; }
.doc.rec section { margin-top: 6mm; }
.doc.rec section.quebra { break-before: page; }
.doc.rec h2 { display: flex; align-items: center; gap: 3mm; margin: 0 0 2.5mm; font-size: 13pt; font-weight: 800; color: #2f5a12; break-after: avoid; }
.doc.rec h2 .num { flex: none; width: 8mm; height: 8mm; position: relative; display: inline-flex; align-items: center; justify-content: center; color: #fff; font-size: 9pt; }
.doc.rec h2 .num::before { content: ''; position: absolute; inset: .9mm; background: #ff6a00; border-radius: 1.5mm; transform: rotate(45deg); z-index: -1; }
.doc.rec h2 .num { z-index: 0; isolation: isolate; }
.doc.rec h2 { position: relative; isolation: isolate; }
.doc.rec .intro { margin: 0 0 2.5mm; color: #5b6457; }
.doc.rec ul { margin: 0; padding: 0; list-style: none; }
.doc.rec ul li { position: relative; padding-left: 5.5mm; margin: 0 0 1.6mm; break-inside: avoid; }
.doc.rec ul li::before { content: ''; position: absolute; left: .6mm; top: 1.55mm; width: 2.2mm; height: 2.2mm; background: #8fbc24; border-radius: .5mm; transform: rotate(45deg); }
.doc.rec .duas { break-inside: avoid; display: grid; grid-template-columns: 1fr 1fr; gap: 0 7mm; }
.doc.rec .duas section { margin-top: 6mm; }
.doc.rec table { width: 100%; border-collapse: separate; border-spacing: 0; margin: 1mm 0 3mm; border: 1.5px solid #dfe8cf; border-radius: 3mm; overflow: hidden; break-inside: avoid; }
.doc.rec th { background: #2f5a12; color: #fff; text-align: left; font-size: 8.4pt; font-weight: 700; padding: 2.3mm 3.5mm; }
.doc.rec td { padding: 2mm 3.5mm; border-top: 1px solid #dfe8cf; font-size: 8.8pt; }
.doc.rec tr:nth-child(even) td { background: #f4f8ec; }
.doc.rec td.tempo { font-weight: 800; color: #2f5a12; white-space: nowrap; }
.doc.rec .destaque { background: #fff3e8; border-left: 1.6mm solid #ff6a00; border-radius: 0 3mm 3mm 0; padding: 3mm 4.5mm; margin: 2.5mm 0; break-inside: avoid; }
.doc.rec .destaque b { color: #c24f00; }
.doc.rec .emergencia { border: 2px solid #ff6a00; border-radius: 4mm; padding: 5mm 6mm; break-inside: avoid; }
.doc.rec .emergencia h2 { color: #c24f00; }
.doc.rec ol { margin: 0 0 3mm; padding: 0; list-style: none; counter-reset: p; display: grid; grid-template-columns: 1fr 1fr; gap: 2mm 6mm; }
.doc.rec ol li { counter-increment: p; position: relative; padding-left: 7mm; }
.doc.rec ol li::before { content: counter(p); position: absolute; left: 0; top: .2mm; width: 5mm; height: 5mm; border-radius: 50%; background: #ff6a00; color: #fff; font-size: 7.6pt; font-weight: 800; display: flex; align-items: center; justify-content: center; }
.doc.rec ol li b { display: block; color: #26331f; }
.doc.rec .fones { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2.5mm; }
.doc.rec .fone { background: #26331f; color: #fff; border-radius: 2.5mm; padding: 2.8mm 3mm; }
.doc.rec .fone small { display: block; font-size: 7pt; color: #c9d6b8; line-height: 1.25; min-height: 6mm; }
.doc.rec .fone b { font-size: 12pt; font-weight: 800; color: #fff; }
.doc.rec .fone.berbert { background: #ff6a00; }
.doc.rec .fone.berbert small { color: #ffe3cf; }
.doc.rec .nota { font-size: 8pt; color: #5b6457; margin: 2.5mm 0 0; }
.doc.rec .empresa { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; margin-top: 10mm; break-inside: avoid; }
.doc.rec .rec-cartao { background: #f4f8ec; border-radius: 3mm; padding: 4.5mm 5mm; }
.doc.rec .rec-cartao h3 { margin: 0 0 2mm; font-size: 10pt; color: #2f5a12; }
.doc.rec .rec-cartao p { margin: 0 0 1mm; font-size: 8.4pt; }
.doc.rec .rec-cartao p span { color: #5b6457; }
.doc.rec .assinatura { border: 1.5px solid #dfe8cf; background: #fff; }
.doc.rec .assinatura p { font-size: 8.4pt; color: #5b6457; }
.doc.rec .linha-ass { margin-top: 9mm; border-top: 1px solid #26331f; padding-top: 1mm; font-size: 7.6pt; color: #5b6457; }
.doc.rec .linha-dupla { display: grid; grid-template-columns: 1fr 34mm; gap: 5mm; }
.doc.rec { max-width: none; font-size: 9.6pt; }
.doc.rec h2 { text-align: left; text-transform: none; }
.doc.rec h3 { border: 0; padding: 0; }
.doc.rec th, .doc.rec td { border: 0; }
.doc.rec td { border-top: 1px solid #dfe8cf; }
.doc.rec .assinatura { margin-top: 0; display: block; }
.doc.rec .assinatura div { border-top: 0; text-align: left; min-width: 0; font-size: inherit; padding: 0; }
.doc.rec .assinatura .linha-dupla { display: grid; }
.doc.rec .assinatura .linha-ass { border-top: 1px solid #26331f; padding-top: 1mm; font-size: 7.6pt; margin-top: 9mm; }
.doc.rec .intro { break-after: avoid; }
.doc.rec .rec-pe { margin-top: 6mm; border-top: 1.5px solid #8fbc24; padding-top: 2mm; font-size: 7.4pt; color: #5b6457; display: flex; justify-content: space-between; }
`;

function documentoRecomendacoes(o = {}) {
  const cfg = DB.config();
  const cert = typeof certPadrao === 'function' ? certPadrao() : {};
  const cli = DB.obter('clientes', o.clienteId) || {};
  const endereco = [cli.endereco, cli.bairro, cli.cidade].filter(Boolean).join(', ');
  const servico = (o.itens || []).map((i) => i.descricao).filter(Boolean).join(', ');
  const tecnico = ((DB.catalogo('colaboradores') || []).find((c) => c.id === o.controlador) || {}).nome || '';
  const linha = (rot, val, cls = '') => `<div class="${cls}"><b>${rot}:</b>&nbsp;${val ? esc(val) : ''}</div>`;
  const ficha = `<div class="ficha">
    ${linha('Cliente', cli.nome, 'larga')}
    ${linha('Endereço', endereco)}<div><b>Data:</b>&nbsp;${o.data ? esc(dataBR(o.data)) : '____/____/________'}</div>
    ${linha('Serviço', servico)}${linha('Técnico', tecnico)}
  </div>`;
  const empresa = `<div class="empresa">
    <div class="rec-cartao">
      <h3>${esc(cfg.empresa || 'Dedetizadora Berbert')}</h3>
      ${cfg.cnpj ? `<p><span>CNPJ</span> ${esc(cfg.cnpj)}${cfg.ie ? ` · <span>IE</span> ${esc(cfg.ie)}` : ''}</p>` : ''}
      ${cfg.endereco ? `<p>${esc(cfg.endereco)}</p>` : ''}
      <p>${[cfg.telefone, cfg.email].filter(Boolean).map(esc).join(' · ')}</p>
      ${cfg.licenca ? `<p><span>Licença sanitária</span> ${esc(cfg.licenca)}</p>` : ''}
      ${cfg.alvara ? `<p><span>Alvará</span> ${esc(cfg.alvara)}</p>` : ''}
      ${cfg.licencaAmbiental ? `<p><span>Licença ambiental</span> ${esc(cfg.licencaAmbiental)}</p>` : ''}
      ${cert.responsavel ? `<p><span>Responsável técnico</span> ${esc(cert.responsavel)}<br>${esc([String(cert.cargo || '').split('|')[0].trim(), cert.registro].filter(Boolean).join(' · '))}</p>` : ''}
    </div>
    <div class="rec-cartao assinatura">
      <h3>Declaração de recebimento</h3>
      <p>Declaro que recebi este documento com as recomendações e medidas de segurança, que fui orientado(a) sobre os cuidados antes, durante e depois do serviço, e que as embalagens dos produtos foram recolhidas pela ${esc(cfg.empresa || 'Dedetizadora Berbert')}.</p>
      <div class="linha-dupla"><div class="linha-ass">${cli.nome ? esc(cli.nome) : 'Nome do cliente ou responsável'}</div><div class="linha-ass">Data</div></div>
      <div class="linha-ass">Assinatura</div>
    </div>
  </div>
  <div class="rec-pe"><span><b style="color:#2f5a12">Berbert Pest Control</b>${cfg.cnpj ? ' · CNPJ ' + esc(cfg.cnpj) : ''}</span><span>${[cfg.telefone, cfg.email].filter(Boolean).map(esc).join(' · ')}</span></div>`;
  return `<div class="doc rec"><style>${CSS_RECOMENDACOES}</style>


<header class="rec-topo">
  <svg class="formas" viewBox="0 -10 100 110" aria-hidden="true">
    <defs><clipPath id="rec-c"><rect x="22" y="2" width="44" height="44" rx="8" transform="rotate(45 44 24)"/></clipPath></defs>
    <rect x="22" y="2" width="44" height="44" rx="8" transform="rotate(45 44 24)" fill="#ff6a00"/>
    <rect x="22" y="36" width="44" height="44" rx="8" transform="rotate(45 44 58)" fill="#8fbc24"/>
    <rect x="34.02" y="31.02" width="19.96" height="19.96" rx="7" transform="rotate(45 44 41)" fill="#2f5a12"/>
  </svg>
  <div class="logo-caixa"><img src="img/logo-escura.webp" alt="Berbert Pest Control"></div>
  <div class="rec-rotulo">Orientações ao cliente</div>
  <h1>Recomendações e <span>medidas de segurança</span></h1>
  <p>Estas orientações garantem que o serviço funcione e que ninguém da casa ou da empresa corra risco. Siga cada etapa e, se tiver dúvida, fale com o técnico antes da aplicação.</p>
</header>

${ficha}

<div class="duas">
  <section>
    <h2><span class="num">1</span>Antes da aplicação</h2>
    <p class="intro">O local precisa estar preparado quando a equipe chegar.</p>
    <ul>
      <li>Guarde alimentos, pratos, talheres, copos, panelas e escovas de dente em armários fechados ou na geladeira.</li>
      <li>Tire ração, potes de água e brinquedos dos animais das áreas que serão tratadas.</li>
      <li>Afaste móveis leves das paredes e deixe livres os rodapés, cantos, ralos e o acesso a pias, fogões e armários.</li>
      <li>Cubra aquários e desligue a bomba de ar durante a aplicação.</li>
      <li>Recolha roupas do varal e objetos pessoais das áreas externas.</li>
      <li>Avise o técnico se houver na casa gestante, bebê, idoso, pessoa com asma, rinite ou alergia, e animais de estimação.</li>
      <li>Informe onde as pragas aparecem com mais frequência, para o tratamento ser feito nos pontos certos.</li>
    </ul>
  </section>
  <section>
    <h2><span class="num">2</span>Durante a aplicação</h2>
    <p class="intro">Ninguém deve ficar nas áreas que estão sendo tratadas, a não ser a equipe da Berbert.</p>
    <ul>
      <li>Pessoas e animais saem do ambiente durante a pulverização ou nebulização.</li>
      <li>Não toque nos equipamentos, produtos, iscas ou armadilhas da equipe.</li>
      <li>O técnico trabalha com uniforme e EPI (máscara, luvas e óculos). Isso é norma de segurança e não significa risco para quem volta ao local no prazo indicado.</li>
      <li>Os produtos usados são registrados na Anvisa e aplicados na dose indicada no rótulo, conforme a RDC 622/2022.</li>
    </ul>
  </section>
</div>

<section>
  <h2><span class="num">3</span>Depois da aplicação</h2>
  <p class="intro">Respeite o tempo para voltar ao local e areje os ambientes antes de ocupá-los. O técnico pode indicar outro prazo conforme o produto usado; nesse caso, vale o que ele informar.</p>
  <table>
    <tr><th>Tipo de serviço</th><th>Voltar ao local depois de</th><th>Antes de ocupar</th></tr>
    <tr><td>Pulverização (insetos rasteiros e voadores)</td><td class="tempo">4 horas</td><td>Abrir portas e janelas por 30 minutos</td></tr>
    <tr><td>Nebulização ou termonebulização</td><td class="tempo">6 horas</td><td>Abrir portas e janelas por 1 hora</td></tr>
    <tr><td>Polvilhamento (pó em frestas e tomadas)</td><td class="tempo">4 horas</td><td>Abrir portas e janelas por 30 minutos</td></tr>
    <tr><td>Gel (baratas e formigas)</td><td class="tempo">Imediato</td><td>Não é preciso arejar</td></tr>
    <tr><td>Iscas e porta-iscas (ratos)</td><td class="tempo">Imediato</td><td>Não é preciso arejar</td></tr>
    <tr><td>Descupinização (madeira e solo)</td><td class="tempo">12 horas</td><td>Abrir portas e janelas por 1 hora</td></tr>
  </table>
  <div class="destaque"><b>Não lave nem passe pano molhado nos rodapés, cantos e frestas tratados por 15 dias.</b> O produto continua agindo nesse período. O restante do piso pode ser limpo normalmente.</div>
  <ul>
    <li>Não limpe os pontos de gel. Eles ficam nos cantos e frestas e atraem as baratas e formigas.</li>
    <li>Antes de usar, lave com água e sabão mesas, bancadas e superfícies onde se preparam ou se servem alimentos.</li>
    <li>É normal aparecerem insetos mortos ou mais insetos circulando nos primeiros dias: eles saem dos esconderijos por causa do produto. Recolha com pá e vassoura e jogue no lixo.</li>
    <li>Se sentir cheiro forte, dor de cabeça, enjoo ou irritação nos olhos, saia do ambiente, areje o local e siga as orientações de “Em caso de intoxicação ou acidente”.</li>
  </ul>
</section>

<div class="duas">
  <section>
    <h2><span class="num">4</span>Crianças, gestantes, idosos e animais</h2>
    <p class="intro">Essas pessoas, quem tem alergia e os animais são mais sensíveis aos produtos e precisam de cuidado extra.</p>
    <ul>
      <li>Gestantes, bebês, crianças pequenas, idosos e pessoas com asma, rinite ou alergia só voltam ao local depois do <b>dobro do tempo</b> indicado na tabela, com o ambiente bem arejado.</li>
      <li>Não deixe crianças brincarem no chão das áreas tratadas no mesmo dia.</li>
      <li>Cães e gatos voltam junto com as pessoas, depois do prazo. Devolva a ração e a água em potes lavados.</li>
      <li>Pássaros e peixes são muito sensíveis: mantenha gaiolas fora do ambiente por 24 horas e o aquário coberto até arejar o local.</li>
      <li>Se alguém apresentar falta de ar, tosse persistente ou manchas na pele, procure atendimento médico e leve este documento.</li>
    </ul>
  </section>
  <section>
    <h2><span class="num">5</span>Alimentos e áreas de preparo</h2>
    <p class="intro">Nenhum alimento pode ter contato com o produto aplicado.</p>
    <ul>
      <li>Alimentos que ficaram expostos durante a aplicação devem ser jogados fora.</li>
      <li>Lave com água e sabão pratos, talheres, panelas e utensílios que ficaram fora dos armários antes de usar.</li>
      <li>Em cozinhas, padarias, restaurantes e indústrias, limpe bancadas, mesas e equipamentos de preparo antes de voltar a produzir.</li>
      <li>Hortas e frutas do quintal: se a área externa foi tratada, espere 7 dias e lave bem antes de consumir.</li>
    </ul>
  </section>
</div>

<div class="duas">
  <section>
    <h2><span class="num">6</span>Iscas, porta-iscas e armadilhas</h2>
    <p class="intro">As iscas para ratos são tóxicas e ficam trancadas nos porta-iscas numerados. Não mexa nelas.</p>
    <ul>
      <li>Não abra, não mude de lugar e não retire os porta-iscas e as armadilhas. Cada um tem um número e é conferido a cada visita.</li>
      <li>Se um porta-isca estiver quebrado, aberto ou sumir, avise a Berbert.</li>
      <li>Mantenha crianças e animais longe dos porta-iscas e das armadilhas de cola.</li>
      <li>Roedores mortos: use luvas ou um saco plástico para pegar, feche o saco e jogue no lixo comum. Lave bem as mãos depois.</li>
      <li>Não coloque outros venenos por conta própria: isso pode afastar os ratos das iscas e atrapalhar o controle.</li>
    </ul>
  </section>
  <section>
    <h2><span class="num">7</span>Limpeza de caixa d’água</h2>
    <p class="intro">A caixa é limpa, desinfetada com cloro e enxaguada antes de ser enchida de novo. A água pode ser usada normalmente depois que a caixa encher.</p>
    <ul>
      <li>Ao voltar a usar, abra as torneiras e deixe a água correr por alguns minutos para limpar os canos.</li>
      <li>Um leve cheiro de cloro nas primeiras horas é normal e não faz mal.</li>
      <li>Mantenha a caixa sempre bem tampada e confira se a tampa não tem rachaduras.</li>
      <li>Faça a limpeza a cada <b>6 meses</b>, como recomenda o Ministério da Saúde. A data da próxima limpeza está no laudo entregue pela Berbert.</li>
      <li>Se a água ficar turva, com cheiro ou gosto diferente antes desse prazo, avise a Berbert.</li>
    </ul>
  </section>
</div>

<section class="emergencia">
  <h2><span class="num">!</span>Em caso de intoxicação ou acidente</h2>
  <p class="intro">Aja rápido e procure atendimento médico levando este documento e o certificado do serviço, que informa os produtos usados e o antídoto.</p>
  <ol>
    <li><b>Respirou o produto</b>Leve a pessoa para um lugar arejado, afrouxe as roupas e mantenha-a em repouso.</li>
    <li><b>Contato com a pele</b>Tire a roupa atingida e lave a pele com bastante água e sabão.</li>
    <li><b>Contato com os olhos</b>Lave com água corrente por 15 minutos, com as pálpebras abertas.</li>
    <li><b>Engoliu o produto ou a isca</b>Não provoque vômito e não dê leite nem outro líquido. Procure atendimento imediatamente.</li>
    <li><b>Animal de estimação</b>Leve ao veterinário com o certificado do serviço.</li>
  </ol>
  <div class="fones">
    <div class="fone"><small>SAMU — emergência</small><b>192</b></div>
    <div class="fone"><small>Disque-Intoxicação (Anvisa), 24 horas</small><b>0800 722 6001</b></div>
    <div class="fone"><small>CIATox Paraná — informação toxicológica</small><b>0800 041 0148</b></div>
    <div class="fone berbert"><small>${esc(cfg.empresa || 'Dedetizadora Berbert')}</small><b>${esc(cfg.telefone || '(44) 3523-5927')}</b></div>
  </div>
  <p class="nota">Os telefones de emergência de cada fabricante estão no certificado, na tabela de produtos.</p>
</section>

<section class="quebra">
  <h2><span class="num">8</span>Prevenção e garantia</h2>
  <p class="intro">O serviço tem garantia pelo prazo indicado no certificado. Estes cuidados evitam que as pragas voltem e mantêm a garantia válida.</p>
  <div class="duas" style="gap:0 7mm">
    <ul>
      <li>Guarde alimentos em potes fechados e não deixe restos de comida, louça suja ou ração expostos durante a noite.</li>
      <li>Mantenha o lixo em lixeiras com tampa e retire-o todos os dias.</li>
      <li>Use ralos com tampa abre-e-fecha ou tela e vede frestas em portas, rodapés e paredes.</li>
      <li>Não acumule entulho, lenha, madeira, caixas de papelão ou folhas no quintal.</li>
    </ul>
    <ul>
      <li>Conserte vazamentos e evite água parada em vasos, pneus e calhas.</li>
      <li>Sacuda roupas e calçados antes de usar, principalmente em regiões com escorpiões.</li>
      <li>Se as pragas voltarem dentro do prazo de garantia, avise a Berbert para uma nova avaliação.</li>
    </ul>
  </div>
  <div class="destaque"><b>A garantia não cobre</b> áreas tratadas que foram lavadas antes de 15 dias nem porta-iscas abertos, retirados ou mudados de lugar.</div>
</section>

${empresa}</div>`;
}
const imprimirRecomendacoes = (o) => imprimir(documentoRecomendacoes(o));
