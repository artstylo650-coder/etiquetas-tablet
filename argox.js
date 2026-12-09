/* Conversa com a Argox OS-214 plus (PPLA) pelo USB do tablet.
   Formato copiado do que o driver do Windows manda: a fileira inteira vira uma imagem PCX de 1 bit
   (0 = preto), mandada como gráfico "gfx0" e impressa na posição 0,0. Testado no Xiaomi Pad SE. */
'use strict';
const Argox = (() => {
  const DOTS = 8;              /* 203 dpi = 8 pontos por mm */
  const VENDOR = 0x1664;       /* Argox: USB VID_1664 PID_019A */
  let printer = null;          /* {dev, ep} */
  const listeners = new Set();
  const emit = (s, info) => listeners.forEach(f => f(s, info));

  /* ---------- imagem ---------- */
  function toBits(canvas){
    const W = canvas.width, H = canvas.height;
    const px = canvas.getContext('2d').getImageData(0, 0, W, H).data;
    let bpl = Math.ceil(W/8); if(bpl % 2) bpl++;
    const rows = [];
    for(let y=0; y<H; y++){
      const row = new Uint8Array(bpl).fill(0xFF);
      for(let x=0; x<W; x++){
        const k = (y*W + x)*4;
        const lum = 0.299*px[k] + 0.587*px[k+1] + 0.114*px[k+2];
        if(px[k+3] > 127 && lum < 128) row[x>>3] &= ~(0x80 >> (x & 7));
      }
      rows.push(row);
    }
    return {W, H, bpl, rows};
  }

  function toPCX(b){
    const h = new Uint8Array(128), dv = new DataView(h.buffer);
    h[0] = 0x0A; h[1] = 5; h[2] = 1; h[3] = 1;
    dv.setUint16(8, b.W-1, true); dv.setUint16(10, b.H-1, true);
    dv.setUint16(12, 300, true); dv.setUint16(14, 300, true);
    h[19] = h[20] = h[21] = 0xFF;
    h[65] = 1; dv.setUint16(66, b.bpl, true); dv.setUint16(68, 1, true);
    const out = [];
    for(const row of b.rows){
      let i = 0;
      while(i < row.length){
        const v = row[i]; let n = 1;
        while(i+n < row.length && row[i+n] === v && n < 63) n++;
        if(n > 1 || (v & 0xC0) === 0xC0) out.push(0xC0 | n, v); else out.push(v);
        i += n;
      }
    }
    const all = new Uint8Array(128 + out.length);
    all.set(h, 0); all.set(out, 128);
    return all;
  }

  /* ---------- comandos ---------- */
  const ascii = s => Uint8Array.from(s, c => c.charCodeAt(0));
  const join = parts => { const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for(const p of parts){ all.set(p, o); o += p.length; } return all; };
  /* O0220 = início da impressão; f = parada (precisa ser maior para a etiqueta sair até a barra de destacar).
     Centésimos de polegada. V0 = sem cortador (com V1 a Argox fica piscando em erro). */
  function setup(saidaMm){
    const f = String(Math.min(999, 220 + Math.round(Math.max(0, saidaMm) / 25.4 * 100))).padStart(3, '0');
    return `\x02n\r\n\x02M0500\r\n\x02O0220\r\n\x02V0\r\n\x02f${f}\r\n\x02c0000\r\n\x02e\r\n`;
  }
  /* A imagem da fileira vai uma vez só. Cada fileira é uma etiqueta própria com Q0001, como o driver do PC faz
     página por página. Não usar Q maior que 1: com a parada (f) maior que o início (O0220), a Argox leva a cópia
     até a saída e começa a próxima 3 etiquetas depois (6 etiquetas = fileira, 3 em branco, fileira).
     Etiquetas separadas voltam o papel certo antes de imprimir. A imagem é apagada uma vez, no fim. */
  const MAX_DOTS = 832;        /* cabeça de 104 mm: o que passar disso a Argox não imprime */
  function job(canvas, fileiras, saidaMm){
    if(canvas.width > MAX_DOTS){
      const c = document.createElement('canvas'); c.width = MAX_DOTS; c.height = canvas.height;
      c.getContext('2d').drawImage(canvas, 0, 0); canvas = c;
    }
    const pcx = toPCX(toBits(canvas));
    const n = Math.max(1, Math.min(9999, Math.round(fileiras) || 1));
    const fileira = '\x02L\r\nD11\r\nA2\r\n1Y1100000000000gfx0\r\nQ0001\r\nE\r\n';
    return join([
      ascii(setup(saidaMm) + '\x01D\r\n\x02ICPgfx0\r'), pcx,
      ascii('\r\n' + fileira.repeat(n) + '\x02xCGgfx0\r\n')
    ]);
  }

  /* ---------- USB ---------- */
  const nameOf = dev => [dev.manufacturerName, dev.productName].filter(Boolean).join(' ') || 'Impressora USB';
  function explain(err){
    const n = err && err.name;
    if(n === 'NotFoundError') return 'Nenhuma impressora foi escolhida na lista.';
    if(n === 'SecurityError' || n === 'NotAllowedError') return 'O tablet não deu permissão. Toque de novo e escolha Permitir.';
    if(n === 'NetworkError') return 'O tablet não conseguiu falar com a impressora. Tire e coloque o cabo.';
    if(n === 'InvalidStateError') return 'A impressora foi desligada ou o cabo saiu.';
    return (err && err.message) || String(err);
  }
  async function open(dev){
    if(!dev.opened) await dev.open();
    if(dev.configuration === null) await dev.selectConfiguration(1);
    for(const intf of dev.configuration.interfaces){
      for(const alt of intf.alternates){
        if(alt.interfaceClass !== 7 && dev.vendorId !== VENDOR) continue;
        const out = alt.endpoints.find(e => e.direction === 'out' && e.type === 'bulk');
        if(!out) continue;
        if(!intf.claimed) await dev.claimInterface(intf.interfaceNumber);
        if(alt.alternateSetting) await dev.selectAlternateInterface(intf.interfaceNumber, alt.alternateSetting);
        return {dev, ep: out.endpointNumber};
      }
    }
    throw new Error('Este aparelho não tem saída de impressora.');
  }
  async function use(dev){
    try{ printer = await open(dev); emit('ok', nameOf(dev)); return true; }
    catch(err){ printer = null; console.warn(err); emit('erro', explain(err)); return false; }
  }
  async function connect(){
    if(!('usb' in navigator)) throw new Error('Abra no Google Chrome do tablet. Este navegador não fala com impressoras USB.');
    try{ return await use(await navigator.usb.requestDevice({filters:[{vendorId: VENDOR}, {classCode: 7}]})); }
    catch(err){ if(err.name === 'NotFoundError'){ if(!printer) emit('off'); return false; } emit('erro', explain(err)); return false; }
  }
  async function send(bytes){
    if(!printer) throw new Error('Impressora não conectada.');
    try{
      for(let o=0; o<bytes.length; o+=4096){
        const r = await printer.dev.transferOut(printer.ep, bytes.subarray(o, o+4096));
        if(r.status !== 'ok') throw new Error('Envio interrompido (' + r.status + ').');
      }
    }catch(err){ printer = null; emit('erro', explain(err)); throw new Error(explain(err)); }
  }
  function start(){
    if(!('usb' in navigator)){ emit('erro', 'Abra no Google Chrome do tablet.'); return; }
    navigator.usb.addEventListener('connect', e => use(e.device));
    navigator.usb.addEventListener('disconnect', e => { if(printer && e.device === printer.dev){ printer = null; emit('off'); } });
    navigator.usb.getDevices().then(list => { const d = list.find(x => x.vendorId === VENDOR) || list[0]; if(d) use(d); else emit('off'); });
  }

  return { DOTS, MAX_DOTS, job, connect, send, start, onChange: f => listeners.add(f), get ready(){ return !!printer; }, _test: {toBits, toPCX, setup} };
})();
