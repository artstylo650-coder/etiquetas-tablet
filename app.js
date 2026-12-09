/* Central de Etiquetas no tablet: etiquetas de várias colunas na Argox ligada no USB.
   O desenho segue as mesmas regras do etiquetas-argox.html do PC (medidas em mm, texto que encolhe para caber,
   ajuste de posição dx/dy/dp), mas vai direto para a impressora, sem janela de impressão. */
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'etiquetas-tablet-v1', SAIDA_KEY = 'etiquetas-saida-mm';
const PT = 25.4/72;                         /* mm por ponto tipográfico */
const r1 = n => Math.round(n*10)/10;
const fmt = n => String(r1(n)).replace('.', ',');
const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : null; };

/* ---------- modelo padrão "Peça – 3 colunas", com as medidas do rolo real ---------- */
/* v2 (09/12/2026, paquímetro do usuário): etiqueta 32,3 mm, papel 110,8 mm. Vão de 3 mm pelas fotos (o paquímetro
   deu 2,0, mas o passo impresso e as margens batem com 3). dx 2,6: na foto, a coluna 1 saiu 5,6 mm para a esquerda.
   A cabeça tem 104 mm e o papel 110,8: os últimos ~5 mm da coluna 3 não imprimem. */
const PADRAO_V = 2;
let seq = 0; const uid = () => 'e' + (++seq) + Math.random().toString(36).slice(2, 6);
const txt = o => Object.assign({id:uid(), type:'text', bind:'fixo', name:'', value:'', prefix:'', font:'Arial', size:10, bold:false, italic:false, upper:false, align:'left', valign:'top', fit:false, x:0, y:0, w:20, h:5}, o);
const line = (x, y, len, dir, t=0.4) => ({id:uid(), type:'line', dir, t, x, y, w:dir==='h'?len:t, h:dir==='h'?t:len});
function padrao(){
  return { id:'m-3col', padrao:true, v:PADRAO_V, name:'Peça – 3 colunas', w:32.3, h:22, cols:3, gap:3, pw:110.8, gv:3, dx:2.6, dp:0, dy:0, els:[
    txt({x:1.5, y:1.5, w:29.3, h:4, bind:'campo', name:'Descrição', value:'CAMISA POLO', size:8, bold:true, align:'center', upper:true, fit:true}),
    txt({x:1.5, y:6, w:29.3, h:9.5, bind:'campo', name:'Tamanho', value:'GG', size:28, bold:true, align:'center', valign:'middle', upper:true, fit:true}),
    line(5.15, 16, 22, 'h', 0.3),
    txt({x:1.5, y:16.8, w:29.3, h:4, bind:'campo', name:'Referência', prefix:'REF ', value:'1042', size:8, align:'center', upper:true, fit:true})
  ]};
}

/* ---------- estado guardado no tablet ---------- */
/* troca um modelo padrão antigo pelo novo, mantendo o que estava digitado em cada campo (pelo nome do campo) */
function novoPadrao(velho, s){
  const novo = padrao(), doCampo = m => m.els.filter(e => e.bind === 'campo');
  const antes = (s.vals || {})[velho.id] || {}, depois = {};
  doCampo(velho).forEach(e => { const n = doCampo(novo).find(x => x.name === e.name); if(n && antes[e.id] != null) depois[n.id] = antes[e.id]; });
  s.vals = s.vals || {}; s.vals[novo.id] = depois;
  return novo;
}
function load(){
  try{
    const s = JSON.parse(localStorage.getItem(KEY));
    if(s && Array.isArray(s.models) && s.models.length){
      s.models = s.models.map(m => m.padrao && (m.v || 1) < PADRAO_V ? novoPadrao(m, s) : m);
      return s;
    }
  }catch(e){}
  return {models:[padrao()], cur:'m-3col', vals:{}, qty:{}, memory:{}};
}
let state = load();
let saidaMm = (() => { const v = num(localStorage.getItem(SAIDA_KEY)); return v != null ? v : 24; })();
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(state)); }catch(e){ show('erro', 'Não deu para guardar no tablet: ' + e.message); } }

const pm = () => state.models.find(m => m.id === state.cur) || state.models[0];
const cols = m => m.cols || 1;
const pageW = m => m.pw || m.w;
const mlOf = m => (pageW(m) - cols(m)*m.w - (cols(m)-1)*(m.gap||0)) / 2;
const labelX = (m, i, print) => mlOf(m) + i*(m.w + (m.gap||0)) + (print ? (m.dx||0) + i*(m.dp||0) : 0);
const campos = m => m.els.filter(e => (e.type==='text' || e.type==='barcode') && e.bind==='campo');
const sizeTxt = m => `${fmt(m.w)} × ${fmt(m.h)} mm`;
function valsOf(m){
  const v = state.vals[m.id] = state.vals[m.id] || {};
  campos(m).forEach(e => { if(v[e.id] == null) v[e.id] = e.value || ''; });
  return v;
}
function textOf(e, vals){
  const v = e.bind==='campo' ? (vals && vals[e.id] != null ? vals[e.id] : e.value) : e.value;
  if(!v) return '';
  const t = (e.prefix||'') + v;
  return e.upper ? t.toUpperCase() : t;
}

/* ---------- desenho em pontos da impressora (8 por mm) ---------- */
const imgCache = new Map();
function imageFor(src){
  if(!imgCache.has(src)){ const i = new Image(); i.onload = () => redraw(); i.src = src; imgCache.set(src, i); }
  const i = imgCache.get(src); return i.complete && i.naturalWidth ? i : null;
}
const fontCss = (e, pt, d) => `${e.italic?'italic ':''}${e.bold?700:400} ${pt*PT*d}px "${e.font||'Arial'}", Arial, Roboto, sans-serif`;
function fitPt(ctx, t, e, d){
  let s = e.size;
  if(t){
    ctx.font = fontCss(e, s, d);
    const lines = t.split('\n');
    const tw = Math.max(...lines.map(l => ctx.measureText(l).width)), bw = e.w*d*0.97;
    if(tw > bw) s *= bw/tw;
    s = Math.min(s, e.h / (PT*1.12*lines.length));
  }
  return Math.max(3, s);
}
function wrap(ctx, t, maxW){
  const out = [];
  for(const para of t.split('\n')){
    let ln = '';
    for(const w of para.split(/(\s+)/)){
      if(ctx.measureText(ln + w).width > maxW && ln.trim()){ out.push(ln.trimEnd()); ln = w.trimStart(); }
      else ln += w;
    }
    out.push(ln);
  }
  return out;
}
let semCodigo = false;
function drawEl(ctx, e, vals, x0, y0, d){
  const x = x0 + e.x*d, y = y0 + e.y*d, w = e.w*d, h = e.h*d;
  if(e.type === 'line'){ ctx.fillRect(x, y, w, h); return; }
  if(e.type === 'rect'){
    const t = e.t*d, r = Math.max(0, (e.r||0)*d);
    ctx.beginPath();
    if(e.fill){ ctx.roundRect(x, y, w, h, r); ctx.fill(); }
    else{ ctx.lineWidth = t; ctx.roundRect(x + t/2, y + t/2, w - t, h - t, Math.max(0, r - t/2)); ctx.stroke(); }
    return;
  }
  if(e.type === 'image'){
    const i = e.src && imageFor(e.src); if(!i) return;
    const k = Math.min(w/i.naturalWidth, h/i.naturalHeight), iw = i.naturalWidth*k, ih = i.naturalHeight*k;
    ctx.drawImage(i, x + (w-iw)/2, y + (h-ih)/2, iw, ih); return;
  }
  if(e.type === 'barcode'){ semCodigo = true; return; }
  const t = textOf(e, vals); if(!t) return;
  const pt = e.fit ? fitPt(ctx, t, e, d) : e.size;
  ctx.font = fontCss(e, pt, d);
  const lh = pt*PT*d*1.1, lines = e.fit ? t.split('\n') : wrap(ctx, t, w), total = lines.length*lh;
  const ty = e.valign==='middle' ? y + (h-total)/2 : e.valign==='bottom' ? y + h - total : y;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.textBaseline = 'middle';
  ctx.textAlign = e.align==='center' ? 'center' : e.align==='right' ? 'right' : 'left';
  const tx = e.align==='center' ? x + w/2 : e.align==='right' ? x + w : x;
  lines.forEach((l, i) => ctx.fillText(l, tx, ty + i*lh + lh/2));
  ctx.restore();
}
/* uma fileira: branco com desenho preto. print=true aplica o ajuste de posição */
function drawRow(canvas, m, perLabel, print){
  const d = Argox.DOTS;
  /* para imprimir, a imagem ocupa a cabeça inteira (104 mm): com o ajuste de posição a última coluna pode passar da largura do modelo */
  canvas.width = print ? Argox.MAX_DOTS : Math.round(pageW(m)*d); canvas.height = Math.round(m.h*d);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000'; ctx.strokeStyle = '#000';
  semCodigo = false;
  for(let i=0; i<cols(m); i++){
    const x0 = labelX(m, i, print)*d, y0 = (print ? (m.dy||0) : 0)*d;
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, m.w*d, m.h*d); ctx.clip();
    perLabel(ctx, i, x0, y0, d);
    ctx.restore();
  }
  return canvas;
}
const drawModel = (canvas, m, vals, print) => drawRow(canvas, m, (ctx, i, x0, y0, d) => m.els.forEach(e => drawEl(ctx, e, vals, x0, y0, d)), print);
/* moldura a 3 mm da borda: com erro de até 3 mm ela ainda cai em cima da etiqueta (no vão não imprime) */
const MOLDURA = 3;
const drawTest = (canvas, m) => drawRow(canvas, m, (ctx, i, x0, y0, d) => {
  const t = Math.max(2, Math.round(0.3*d)), k = MOLDURA*d;
  ctx.lineWidth = t; ctx.strokeRect(x0 + k + t/2, y0 + k + t/2, (m.w - 2*MOLDURA)*d - t, (m.h - 2*MOLDURA)*d - t);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(Math.min(m.h*0.45, m.w*0.4)*d)}px Roboto, Arial, sans-serif`;
  ctx.fillText(String(i+1), x0 + m.w*d/2, y0 + m.h*d*0.45);
}, true);

/* prévia: etiquetas brancas sobre o rolo, com exatamente os pontos que vão sair */
const work = document.createElement('canvas');
function redraw(){
  const m = pm(), c = $('prev');
  drawModel(work, m, valsOf(m), false);
  const W = work.width, H = work.height;
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const d = Argox.DOTS;
  ctx.fillStyle = '#fff';
  for(let i=0; i<cols(m); i++){ ctx.beginPath(); ctx.roundRect(labelX(m, i, false)*d, 0, m.w*d, H, 1.5*d); ctx.fill(); }
  const src = work.getContext('2d').getImageData(0, 0, W, H), dst = ctx.getImageData(0, 0, W, H);
  for(let k=0; k<src.data.length; k+=4){
    const lum = 0.299*src.data[k] + 0.587*src.data[k+1] + 0.114*src.data[k+2];
    if(lum < 128){ dst.data[k] = dst.data[k+1] = dst.data[k+2] = 0; dst.data[k+3] = 255; }
  }
  ctx.putImageData(dst, 0, 0);
  $('prevCap').textContent = `Uma fileira · ${cols(m)} etiquetas de ${sizeTxt(m)}` + (semCodigo ? ' · código de barras ainda não sai no tablet' : '');
}

/* ---------- tela ---------- */
function render(){
  const m = pm();
  const box = $('models');
  box.hidden = state.models.length < 2; box.innerHTML = '';
  state.models.forEach(x => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = x.name;
    b.setAttribute('aria-pressed', String(x.id === m.id));
    b.onclick = () => { state.cur = x.id; save(); render(); };
    box.appendChild(b);
  });
  const v = valsOf(m), list = $('fieldList'); list.innerHTML = '';
  const cs = campos(m);
  if(!cs.length) list.innerHTML = '<p class="muted">Este modelo não tem campos para digitar. Ele sai sempre igual.</p>';
  cs.forEach((e, i) => {
    const mem = (state.memory[e.name] || []);
    const lab = document.createElement('label'); lab.className = 'field';
    lab.innerHTML = `<span></span><input autocomplete="off" enterkeyhint="${i < cs.length-1 ? 'next' : 'done'}"><datalist></datalist>`;
    lab.querySelector('span').textContent = e.name || 'Campo';
    const inp = lab.querySelector('input'), dl = lab.querySelector('datalist');
    dl.id = 'dl-' + e.id; inp.setAttribute('list', dl.id);
    mem.forEach(x => { const o = document.createElement('option'); o.value = x; dl.appendChild(o); });
    if(e.upper) inp.classList.add('up');
    inp.value = v[e.id];
    inp.addEventListener('input', () => { v[e.id] = inp.value; save(); redraw(); });
    inp.addEventListener('keydown', ev => { if(ev.key !== 'Enter') return; ev.preventDefault(); const all = [...list.querySelectorAll('input')]; (all[i+1] || inp).focus(); if(!all[i+1]) inp.blur(); });
    list.appendChild(lab);
  });
  setQty(state.qty[m.id] || cols(m)*10, false);
  redraw();
}

function setQty(n, explain){
  const m = pm(), c = cols(m);
  const q = Math.max(1, Math.round(n) || 1), fixed = Math.ceil(q/c)*c;
  state.qty[m.id] = fixed; save();
  $('qtd').value = fixed;
  const f = fixed/c;
  let info = c > 1 ? `${fixed} etiquetas = ${f} fileira${f>1?'s':''} completa${f>1?'s':''}` : '';
  if(explain && fixed !== q) info = `Ajustado para ${fixed}, para fechar a fileira de ${c} e não sobrar etiqueta em branco.`;
  $('qtyInfo').textContent = info;
  $('qMenos').disabled = fixed <= c;
  $('printText').textContent = `Imprimir ${fixed} etiqueta${fixed>1?'s':''}`;
}
$('qMenos').onclick = () => setQty((state.qty[pm().id] || 3) - cols(pm()), false);
$('qMais').onclick = () => setQty((state.qty[pm().id] || 0) + cols(pm()), false);
$('qtd').addEventListener('change', e => setQty(num(e.target.value), true));
$('qtd').addEventListener('focus', e => e.target.select());
$('qtd').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); e.target.blur(); } });

function show(s, msg){ const r = $('result'); r.dataset.s = s; r.textContent = msg; r.hidden = !msg; }

function remember(m, vals){
  campos(m).forEach(e => {
    const x = (vals[e.id] || '').trim(); if(!e.name || !x) return;
    const mem = state.memory[e.name] || [], i = mem.indexOf(x);
    if(i >= 0) mem.splice(i, 1); mem.unshift(x);
    state.memory[e.name] = mem.slice(0, 15);
  });
  save();
}

let busy = false;
async function enviar(canvas, fileiras, btn, okMsg){
  if(busy) return; busy = true; btn.disabled = true;
  try{
    if(!Argox.ready && !(await Argox.connect())){ show('erro', 'A impressora não está conectada. Ligue o cabo e toque em "Conectar impressora".'); return false; }
    await Argox.send(Argox.job(canvas, fileiras, saidaMm));
    show('ok', okMsg); return true;
  }catch(err){ show('erro', 'Não imprimiu: ' + err.message); return false; }
  finally{ busy = false; btn.disabled = false; }
}
$('btnPrint').onclick = async () => {
  const m = pm(), vals = valsOf(m), qtd = state.qty[m.id];
  show('', '');
  const ok = await enviar(drawModel(document.createElement('canvas'), m, vals, true), qtd/cols(m), $('btnPrint'), `${qtd} etiquetas enviadas para a Argox.`);
  if(ok){ remember(m, vals); render(); }
};

/* ---------- impressora no topo ---------- */
Argox.onChange((s, info) => {
  const chip = $('printerChip'); chip.dataset.s = s;
  $('printerText').textContent = s === 'ok' ? 'Argox conectada' : s === 'erro' ? 'Impressora com problema' : 'Conectar impressora';
  chip.title = info || '';
  if(s === 'erro' && info) show('erro', info);
  if(s === 'ok' && $('result').dataset.s === 'erro') show('', '');
});
$('printerChip').onclick = () => { if(!Argox.ready) Argox.connect(); };

/* ---------- ajustes ---------- */
const dlg = $('ajustes');
function showSaida(){ $('saidaValor').value = `${fmt(saidaMm)} mm`; $('saidaMenos').disabled = saidaMm <= 0; $('saidaMais').disabled = saidaMm >= 40; }
function changeSaida(dd){ saidaMm = Math.max(0, Math.min(40, saidaMm + dd)); try{ localStorage.setItem(SAIDA_KEY, String(saidaMm)); }catch(e){} showSaida(); }
$('saidaMenos').onclick = () => changeSaida(-1);
$('saidaMais').onclick = () => changeSaida(1);
function showModelo(){
  const m = pm();
  $('ajModelo').textContent = m.padrao
    ? `Usando o modelo padrão (${sizeTxt(m)}). No PC: Modelos → Salvar em arquivo. Depois carregue esse arquivo aqui.`
    : `${state.models.length} modelo${state.models.length>1?'s':''} do PC. Em uso: ${m.name} · ${sizeTxt(m)}.`;
}
$('btnAjustes').onclick = () => { showSaida(); showModelo(); $('calRes').textContent = ''; dlg.showModal(); };
$('fecharAjustes').onclick = () => dlg.close();
dlg.addEventListener('close', () => render());

$('btnTeste').onclick = () => {
  const m = pm();
  enviar(drawTest(document.createElement('canvas'), m), 1, $('btnTeste'), 'Teste de posição enviado. Meça e preencha as medidas.')
    .then(ok => { $('calRes').textContent = ok ? 'Teste enviado. Meça cada lado com a régua e preencha.' : $('result').textContent; });
};
/* lado que não apareceu (ex.: fim da coluna 3, fora da cabeça de 104 mm): como a moldura está a MOLDURA mm
   das duas bordas, um lado + o outro = 2 × MOLDURA */
const par = (a, b) => a != null && b == null ? [a, 2*MOLDURA - a] : a == null && b != null ? [2*MOLDURA - b, b] : [a, b];
$('btnAplicar').onclick = () => {
  const m = pm(), g = id => num($(id).value);
  const [L1, R1] = par(g('mL1'), g('mR1')), [LN, RN] = par(g('mLN'), g('mRN')), [T, B] = par(g('mT'), g('mB'));
  if(L1 == null && R1 == null && T == null && B == null){ $('calRes').textContent = 'Preencha pelo menos esquerda e direita da coluna 1.'; return; }
  const msgs = [];
  if(L1 != null && R1 != null){
    const c1 = r1((R1 - L1)/2);
    m.dx = r1((m.dx||0) + c1);
    if(c1) msgs.push(`moveu ${fmt(Math.abs(c1))} mm para a ${c1>0?'direita':'esquerda'}`);
    if(cols(m) > 1 && LN != null && RN != null){
      const dp = r1(((RN - LN)/2 - (R1 - L1)/2)/(cols(m)-1));
      m.dp = r1((m.dp||0) + dp);
      if(dp) msgs.push(`${dp>0?'aumentou':'diminuiu'} ${fmt(Math.abs(dp))} mm a distância entre colunas`);
    }
  }
  if(T != null && B != null){ const cy = r1((B - T)/2); m.dy = r1((m.dy||0) + cy); if(cy) msgs.push(`moveu ${fmt(Math.abs(cy))} mm para ${cy>0?'baixo':'cima'}`); }
  save();
  ['mL1','mR1','mLN','mRN','mT','mB'].forEach(id => $(id).value = '');
  $('calRes').textContent = msgs.length ? `Pronto: ${msgs.join(', ')}. Imprima o teste de novo para conferir.` : 'Já está centralizado, nada a corrigir.';
};
$('btnZerar').onclick = () => {
  const m = pm(), base = m.padrao ? padrao() : {dx:0, dp:0, dy:0};
  m.dx = base.dx; m.dy = base.dy; m.dp = base.dp; save();
  $('calRes').textContent = m.padrao ? 'Ajuste de posição voltou ao inicial (medido na foto).' : 'Ajuste de posição zerado.';
};

$('fileModelos').onchange = e => {
  const f = e.target.files[0]; if(!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try{
      const s = JSON.parse(rd.result);
      if(!s || !Array.isArray(s.models)) throw new Error('Esse arquivo não é uma cópia de modelos.');
      const multi = s.models.filter(m => (m.cols||1) > 1 && Array.isArray(m.els));
      if(!multi.length) throw new Error('O arquivo não tem modelo de colunas.');
      state.models = state.models.filter(m => !m.padrao);
      multi.forEach(m => { const i = state.models.findIndex(x => x.id === m.id); if(i >= 0) state.models[i] = m; else state.models.push(m); });
      if(!state.models.some(m => m.id === state.cur)) state.cur = state.models[0].id;
      save(); showModelo(); $('calRes').textContent = '';
      $('ajModelo').textContent = `${multi.length} modelo${multi.length>1?'s':''} carregado${multi.length>1?'s':''} do PC. Em uso: ${pm().name} · ${sizeTxt(pm())}.`;
    }catch(err){ $('ajModelo').textContent = err.message; }
    e.target.value = '';
  };
  rd.readAsText(f);
};

/* ---------- app instalável ---------- */
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(err => console.warn('modo app indisponível', err));
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('btnInstall').hidden = false; });
$('btnInstall').onclick = async () => { if(!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('btnInstall').hidden = true; };
addEventListener('appinstalled', () => { $('btnInstall').hidden = true; });

render();
Argox.start();
