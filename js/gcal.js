// Agenda do Google dentro da agenda do sistema (só leitura).
// O servidor (supabase/functions/agenda-google) busca o calendário pelo endereço secreto iCal; aqui o texto .ics é
// lido e os eventos repetidos são desdobrados nas datas do período mostrado.
const GCal = (() => {
  const FUSO = 'America/Sao_Paulo';
  const DIAS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  const desescapar = (t) => String(t || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
  const isoDe = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // Datas sem horário são tratadas em UTC só para contar dias, sem efeito de fuso.
  const paraUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const deUTC = (dt) => isoDe(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  const somar = (iso, dias) => { const d = paraUTC(iso); d.setUTCDate(d.getUTCDate() + dias); return deUTC(d); };

  const fmtFuso = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  // "20261206T120000Z" (UTC), "20261206T090000" (já no horário local) ou "20261206" (dia inteiro).
  function lerData(valor, params) {
    const v = String(valor || '').trim();
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
    if (!m) return null;
    const [, y, mo, d, h, mi, , z] = m;
    if (h === undefined || /VALUE=DATE(?!-)/.test(params || '')) return { data: isoDe(y, mo, d), hora: '', diaTodo: true };
    if (z) {
      const p = Object.fromEntries(fmtFuso.formatToParts(new Date(Date.UTC(+y, mo - 1, +d, +h, +mi))).map((x) => [x.type, x.value]));
      return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, diaTodo: false };
    }
    return { data: isoDe(y, mo, d), hora: `${h}:${mi}`, diaTodo: false };
  }

  function lerICS(texto) {
    const linhas = String(texto || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    const eventos = [];
    let ev = null;
    for (const l of linhas) {
      if (l === 'BEGIN:VEVENT') { ev = { exdates: [] }; continue; }
      if (l === 'END:VEVENT') { if (ev && ev.inicio) eventos.push(ev); ev = null; continue; }
      if (!ev) continue;
      const i = l.indexOf(':');
      if (i < 0) continue;
      const [nome, ...ps] = l.slice(0, i).split(';');
      const params = ps.join(';');
      const valor = l.slice(i + 1);
      switch (nome.toUpperCase()) {
        case 'UID': ev.uid = valor; break;
        case 'SUMMARY': ev.titulo = desescapar(valor); break;
        case 'LOCATION': ev.local = desescapar(valor); break;
        case 'DESCRIPTION': ev.descricao = desescapar(valor).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''); break;
        case 'STATUS': ev.status = valor.toUpperCase(); break;
        case 'DTSTART': ev.inicio = lerData(valor, params); break;
        case 'DTEND': ev.fim = lerData(valor, params); break;
        case 'RRULE': ev.rrule = Object.fromEntries(valor.split(';').map((p) => p.split('='))); break;
        case 'EXDATE': valor.split(',').forEach((v) => { const d = lerData(v, params); if (d) ev.exdates.push(d.data); }); break;
        case 'RECURRENCE-ID': ev.recorrencia = lerData(valor, params); break;
        default:
      }
    }
    return eventos;
  }

  // Datas (AAAA-MM-DD) em que um evento repetido acontece, até "ate".
  function datasRepeticao(ev, ate) {
    const r = ev.rrule;
    const inicio = ev.inicio.data;
    const intervalo = Math.max(1, parseInt(r.INTERVAL, 10) || 1);
    const limite = parseInt(r.COUNT, 10) || Infinity;
    const until = r.UNTIL ? (lerData(r.UNTIL, '') || {}).data : null;
    const fimBusca = until && until < ate ? until : ate;
    const porDia = (r.BYDAY || '').split(',').filter(Boolean).map((t) => { const m = t.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? +m[1] : 0, d: DIAS[m[2]] } : null; }).filter(Boolean);
    const porDiaMes = (r.BYMONTHDAY || '').split(',').filter(Boolean).map(Number);
    const ini = paraUTC(inicio);
    const saida = [];
    let contados = 0;
    const aceitar = (iso) => {
      if (iso < inicio) return true;
      if (iso > fimBusca || contados >= limite) return false;
      contados++;
      saida.push(iso);
      return true;
    };
    // Dias do mês "m" (0-11) do ano "y" que batem com a regra mensal.
    const diasDoMes = (y, m) => {
      const ultimo = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      let dias = [];
      if (porDiaMes.length) dias = porDiaMes.map((n) => (n < 0 ? ultimo + n + 1 : n));
      else if (porDia.length) {
        for (const { n, d } of porDia) {
          const lista = [];
          for (let dia = 1; dia <= ultimo; dia++) if (new Date(Date.UTC(y, m, dia)).getUTCDay() === d) lista.push(dia);
          if (!n) dias.push(...lista);
          else { const x = n > 0 ? lista[n - 1] : lista[lista.length + n]; if (x) dias.push(x); }
        }
      } else dias = [ini.getUTCDate()];
      return [...new Set(dias)].filter((d) => d >= 1 && d <= ultimo).sort((a, b) => a - b).map((d) => isoDe(y, m + 1, d));
    };
    const freq = r.FREQ;
    for (let k = 0; k < 20000; k++) {
      let lote = [];
      if (freq === 'DAILY') lote = [somar(inicio, k * intervalo)];
      else if (freq === 'WEEKLY') {
        const seg = somar(inicio, -((ini.getUTCDay() + 6) % 7)); // segunda-feira da semana do início
        const semana = somar(seg, k * 7 * intervalo);
        const dias = porDia.length ? porDia.map((x) => x.d) : [ini.getUTCDay()];
        lote = dias.map((d) => somar(semana, (d + 6) % 7)).sort();
      } else if (freq === 'MONTHLY') {
        const t = ini.getUTCFullYear() * 12 + ini.getUTCMonth() + k * intervalo;
        lote = diasDoMes(Math.floor(t / 12), t % 12);
      } else if (freq === 'YEARLY') {
        const y = ini.getUTCFullYear() + k * intervalo;
        const meses = (r.BYMONTH || '').split(',').filter(Boolean).map((x) => +x - 1);
        for (const m of meses.length ? meses : [ini.getUTCMonth()]) {
          lote.push(...(porDia.length || porDiaMes.length ? diasDoMes(y, m) : [isoDe(y, m + 1, ini.getUTCDate())].filter((d) => deUTC(paraUTC(d)) === d)));
        }
      } else return [inicio].filter((d) => d <= ate);
      if (!lote.length) continue;
      if (lote[0] > fimBusca) break;
      let seguir = true;
      for (const d of lote) if (!aceitar(d)) { seguir = false; break; }
      if (!seguir) break;
    }
    return saida;
  }

  // Ocorrências entre "de" e "ate" (inclusive), já com repetições e exceções resolvidas.
  function ocorrencias(eventos, de, ate) {
    const trocados = new Set(eventos.filter((e) => e.recorrencia).map((e) => `${e.uid}|${e.recorrencia.data}`));
    const saida = [];
    const add = (e, data) => {
      // Evento de vários dias inteiros aparece em cada dia (até 31).
      const dur = e.inicio.diaTodo && e.fim && e.fim.data > e.inicio.data ? Math.min(31, Math.round((paraUTC(e.fim.data) - paraUTC(e.inicio.data)) / 864e5)) : 1;
      for (let i = 0; i < dur; i++) {
        const d = somar(data, i);
        if (d < de || d > ate) continue;
        saida.push({ chave: `${e.uid}|${d}`, uid: e.uid, data: d, hora: e.inicio.hora, horaFim: e.fim && !e.fim.diaTodo ? e.fim.hora : '',
          diaTodo: e.inicio.diaTodo, titulo: e.titulo || '(sem título)', local: e.local || '', descricao: e.descricao || '' });
      }
    };
    for (const e of eventos) {
      if (e.status === 'CANCELLED') continue;
      if (e.rrule && !e.recorrencia) {
        const ex = new Set(e.exdates);
        for (const d of datasRepeticao(e, ate)) if (!ex.has(d) && !trocados.has(`${e.uid}|${d}`) && somar(d, 31) >= de) add(e, d);
      } else if (e.inicio.data <= ate && somar(e.inicio.data, 31) >= de) add(e, e.inicio.data);
    }
    return saida.sort((a, b) => a.data.localeCompare(b.data) || (a.diaTodo ? -1 : 0) - (b.diaTodo ? -1 : 0) || a.hora.localeCompare(b.hora));
  }

  // Estado da sessão: a agenda é buscada uma vez e guardada na memória (botão "Atualizar" busca de novo).
  const estado = { situacao: 'nada', eventos: [], em: null, erro: '' };
  let pedido = null;
  function carregar(forcar = false) {
    if (pedido) return pedido;
    if (!forcar && estado.situacao === 'ok') return Promise.resolve(estado);
    estado.situacao = 'carregando';
    pedido = DB.funcao('agenda-google', 'eventos')
      .then((r) => {
        if (!r || !r.configurado) Object.assign(estado, { situacao: 'desligada', eventos: [] });
        else Object.assign(estado, { situacao: 'ok', eventos: lerICS(r.ics), em: new Date(), erro: '' });
      })
      .catch((e) => Object.assign(estado, { situacao: 'erro', erro: e.message }))
      .then(() => { pedido = null; return estado; });
    return pedido;
  }

  return { lerICS, ocorrencias, carregar, estado };
})();

if (typeof module !== 'undefined') module.exports = GCal;
