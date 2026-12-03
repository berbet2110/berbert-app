/* PIX "copia e cola" e QR Code (BR Code estático do Banco Central), gerado no próprio navegador, sem taxa
   e sem serviço externo: a chave PIX da empresa fica em Configurações. O código já leva o valor exato e o
   número da ordem de serviço como identificador. */
const PIX = (() => {
  // Campo EMV: id (2 dígitos) + tamanho (2 dígitos) + valor.
  const campo = (id, valor) => id + String(valor.length).padStart(2, '0') + valor;
  // Nome e cidade do recebedor: sem acentos e só os caracteres aceitos pelo padrão.
  const limpar = (t, max) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 .,-]/g, '').trim().toUpperCase().slice(0, max);
  function crc16(texto) {
    let crc = 0xffff;
    for (let i = 0; i < texto.length; i++) {
      crc ^= texto.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }
  // Chave como o Banco Central espera: telefone com +55, CPF/CNPJ só números, e-mail e aleatória como estão.
  function normalizarChave(chave) {
    const c = String(chave || '').trim();
    if (/@/.test(c) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(c)) return c.toLowerCase();
    const d = c.replace(/\D/g, '');
    if (/^\+/.test(c)) return '+' + d;
    if (d.length === 11 && /[()\s-]/.test(c) && !/\./.test(c)) return '+55' + d; // (44) 99999-9999
    if (d.length === 13 && d.startsWith('55')) return '+' + d;
    return d || c;
  }
  function codigo({ chave, nome, cidade, valor, identificador }) {
    const conta = campo('00', 'br.gov.bcb.pix') + campo('01', normalizarChave(chave));
    const txid = String(identificador || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
    let s = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986');
    if (Number(valor) > 0) s += campo('54', Number(valor).toFixed(2));
    s += campo('58', 'BR') + campo('59', limpar(nome, 25) || 'RECEBEDOR') + campo('60', limpar(cidade, 15) || 'BRASIL');
    s += campo('62', campo('05', txid)) + '6304';
    return s + crc16(s);
  }
  // Desenho do QR Code em SVG (precisa de js/vendor/qrcode.js).
  function qrSvg(texto, tamanho = 180) {
    const q = qrcode(0, 'M');
    q.addData(texto);
    q.make();
    const n = q.getModuleCount(), m = 2;
    let caminho = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) caminho += `M${x + m} ${y + m}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" width="${tamanho}" height="${tamanho}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${caminho}" fill="#000"/></svg>`;
  }
  return { codigo, qrSvg, crc16, normalizarChave };
})();
