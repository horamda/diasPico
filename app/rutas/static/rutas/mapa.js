/* Mapa de rutas de entrega — consulta clientes, días importados y ventas */
(() => {
const DAYS = ['LU','MA','MI','JU','VI','SA'];
const DAYNAME = {LU:'Lunes',MA:'Martes',MI:'Miércoles',JU:'Jueves',VI:'Viernes',SA:'Sábado'};
const DAYSHORT = {LU:'Lun',MA:'Mar',MI:'Mié',JU:'Jue',VI:'Vie',SA:'Sáb'};
const PCOL = {LUJU:'#2f6fde',MAVI:'#159a62',MISA:'#8a4fd0',MAJU:'#0e97ad',MASA:'#c2559b',LU:'#86a9ec',JU:'#86a9ec',MA:'#74c7a1',VI:'#74c7a1',MI:'#b89be6',SA:'#b89be6'};
// Paleta categórica para localidades: localidades vecinas nunca comparten color.
const LOC_PAL = ['#2563eb','#dc2626','#16a34a','#9333ea','#ea580c','#0891b2','#c026d3','#65a30d','#b45309','#0f766e','#db2777','#4f46e5'];
const VER = {loc:'Localidad', dias:'Días', vol:'Volumen', estado:'Estado', venta:'Venta $'};
// Volumen: bultos por semana en 5 escalones (quintiles de los clientes con compras).
const VOL_PAL = ['#c6dcf2','#8bbbe6','#4b93d4','#2166ad','#123d75'];
let VOL_Q = [];
const volNivel = c => { const v = venta(c); if (!v || !v.bultos) return -1; let i = 0; while (i < VOL_Q.length && v.bultos_sem > VOL_Q[i]) i++; return i; };
const num = (n, d = 0) => Number(n || 0).toLocaleString('es-AR', {maximumFractionDigits: d});
const PERIODOS = [7, 15, 30, 45, 60, 90, 120];
// Pallets equivalentes: pueden ser fraccionarios; * indica bultos sin BxP.
const palletTexto = v => `${num(v?.pallets, 2)} pallets${v?.bultos_sin_bxp ? '*' : ''}`;
const volumenTexto = v => `${num(v?.bultos, 1)} b · ${num(v?.hl, 2)} HL · ${palletTexto(v)}`;
const volumenCelda = v => `<span class="rec-vol"><span>~${num(v?.bultos,1)} b</span><span>${num(v?.hl,2)} HL</span><span>${palletTexto(v)}</span></span>`;
const cargaVacia = () => ({bultos:0, hl:0, pallets:0, bultos_sin_bxp:0});
function sumarCarga(total, v) {
  total.bultos += v?.drop || 0; total.hl += v?.drop_hl || 0;
  total.pallets += v?.drop_pallets || 0; total.bultos_sin_bxp += v?.bultos_sin_bxp || 0;
  return total;
}
const notaPallets = '<p class="note">Pallets equivalentes = bultos / BxP de cada artículo. * Total parcial: hay bultos sin BxP.</p>';
function agregarVolumenAnalisis(resultado, ventas, clientes) {
  const localidades = new Map();
  resultado.volumen = cargaVacia();
  resultado.volumenClientes = clientes.map(c => {
    const v = ventas.clientes[c.id] || cargaVacia();
    const key = JSON.stringify([c.suc, c.loc]);
    if (!localidades.has(key)) localidades.set(key, {suc:c.suc, loc:c.loc, ...cargaVacia()});
    for (const k of Object.keys(resultado.volumen)) {
      resultado.volumen[k] += v[k] || 0;
      localidades.get(key)[k] += v[k] || 0;
    }
    return {id:c.id, n:c.n, suc:c.suc, loc:c.loc, ...v};
  });
  resultado.volumenLocalidades = [...localidades.values()].sort(RutasVista.compararFilasLocalidad);
}
function volumenAnalisisHTML(r) {
  if (!r.volumen) return '';
  return `<section><h2>Volumen del período</h2><p>${volumenTexto(r.volumen)}</p>${notaPallets}
    <div class="tw"><table><thead><tr><th>Sucursal</th><th>Localidad</th><th>Bultos</th><th>HL</th><th>Pallets</th><th>Bultos sin BxP</th></tr></thead><tbody>
    ${r.volumenLocalidades.map(v => `<tr><td>${esc(v.suc)}</td><td>${esc(v.loc)}</td><td>${num(v.bultos,1)}</td><td>${num(v.hl,2)}</td><td>${palletTexto(v)}</td><td>${num(v.bultos_sin_bxp,1)}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function csvVolumenAnalisis(r, lineas, q) {
  lineas.push('', ['VOLUMEN DEL PERIODO', r.desde, r.hasta].map(q).join(';'));
  lineas.push(['SUCURSAL', 'LOCALIDAD', 'CLIENTE', 'NOMBRE', 'BULTOS', 'HL', 'PALLETS', 'BULTOS SIN BXP'].join(';'));
  for (const v of r.volumenClientes || []) lineas.push([v.suc, v.loc, v.id, v.n, v.bultos || 0, v.hl || 0, v.pallets || 0, v.bultos_sin_bxp || 0].map(q).join(';'));
}
const RADIOS = [300, 500, 1000, 2000];   // metros alrededor del punto buscado
// Comparar días: un color por día de entrega.
const DAY_COL = {LU:'#2563eb', MA:'#16a34a', MI:'#9333ea', JU:'#ea580c', VI:'#0891b2', SA:'#db2777'};
const VARIOS_COL = '#374151';
const API = window.RUTAS.api;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const tok = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

const S = {suc:'TODAS', day:'TODOS', q:'', flt:null, sel:null, D:null, ver:'loc', V:null, zonas:true, ctx:true, foco:null, periodo:60, panel:true, panelW:0, comp:false, cdias:[], compStats:[], ref:null, radio:500};
const ESTADO = {activo:'Activo', riesgo:'En riesgo', inactivo:'Inactivo', sin_compras:'Sin compras'};
const ABC_COL = {A:'#2f6fde', B:'#0e97ad', C:'#86a9ec', '-':'#9a9f9b'};
// Top 10 por localidad: clase Pareto dentro de la localidad (A: hasta 80% acumulado, B: hasta 95%, C: resto).
const PARETO_COL = {A:'#d62828', B:'#f77f00', C:'#fcbf49'};
const TOP_MET = {bultos:'Bultos', hl:'HL', neto:'Venta $'};
const TOP = {on:false, met:'bultos', n:10};
try { const t = JSON.parse(localStorage.getItem('rutas.top.v1') || '{}'); if (typeof t.on === 'boolean') TOP.on = t.on; if (TOP_MET[t.met]) TOP.met = t.met; } catch {}
const saveTop = () => { try { localStorage.setItem('rutas.top.v1', JSON.stringify({on:TOP.on, met:TOP.met})); } catch {} };
function topLocalidades(list) {
  const g = new Map();
  for (const c of list) {
    const v = venta(c), x = Math.max(0, v?.[TOP.met] || 0);
    if (c.an || !x) continue;
    const k = c.suc + '|' + c.loc; if (!g.has(k)) g.set(k, {suc:c.suc, loc:c.loc, total:0, cs:[]});
    const e = g.get(k); e.total += x; e.cs.push({c, x});
  }
  const rank = new Map(), grupos = [];
  for (const e of g.values()) {
    e.cs.sort((a, b) => b.x - a.x);
    let acum = 0;
    e.cs.forEach((r, i) => { const antes = acum / e.total; acum += r.x; r.pct = r.x / e.total; r.acum = acum / e.total; r.rank = i + 1;
      r.clase = antes < .8 ? 'A' : antes < .95 ? 'B' : 'C'; });
    e.top = e.cs.slice(0, TOP.n); e.topPct = e.top.reduce((t, r) => t + r.pct, 0); e.nA = e.cs.filter(r => r.clase === 'A').length;
    e.top.forEach(r => rank.set(r.c.id, r)); grupos.push(e);
  }
  grupos.sort(RutasVista.compararFilasLocalidad);
  return {grupos, rank};
}
let topLayer = null;
const venta = c => S.V && S.V.clientes[c.id];
const estadoDe = c => venta(c)?.estado || 'sin_compras';
const money = n => '$ ' + Math.round(n || 0).toLocaleString('es-AR');

// Preferencias del usuario (solo en este navegador)
const PREF = 'rutas.mapa.v1';
try {
  const p = JSON.parse(localStorage.getItem(PREF) || '{}');
  if (p.day === 'TODOS' || DAYS.includes(p.day)) S.day = p.day;
  if (VER[p.ver]) S.ver = p.ver;
  if (typeof p.suc === 'string') S.suc = p.suc;
  if (typeof p.zonas === 'boolean') S.zonas = p.zonas;
  if (typeof p.ctx === 'boolean') S.ctx = p.ctx;
  if (PERIODOS.includes(p.periodo)) S.periodo = p.periodo;
  if (typeof p.panel === 'boolean') S.panel = p.panel;
  if (Number.isFinite(p.panelW)) S.panelW = p.panelW;
  if (typeof p.comp === 'boolean') S.comp = p.comp;
  if (Array.isArray(p.cdias)) S.cdias = DAYS.filter(d => p.cdias.includes(d));
  if (RADIOS.includes(p.radio)) S.radio = p.radio;
} catch {}
function savePrefs(){ try { localStorage.setItem(PREF, JSON.stringify({suc:S.suc, day:S.day, ver:S.ver, zonas:S.zonas, ctx:S.ctx, periodo:S.periodo, panel:S.panel, panelW:S.panelW, comp:S.comp, cdias:S.cdias, radio:S.radio})); } catch {} }

let byId = new Map();
let mapPositioned = false;
const isGeo = c => c.lat != null && c.lng != null;
const sinDias = c => !c.d;
const FLT = {
  sindias: sinDias, singeo: c => !isGeo(c), far: c => c.far, anulado: c => c.an && c.d,
  fuera: c => !c.pl && !c.an, cambia: c => !c.an && c.d !== c.de, pend: c => c.pend && !c.an,
};
const FLT_LABEL = {sindias:'sin días de entrega', singeo:'sin geolocalizar', far:'ubicación a revisar',
  anulado:'inactivos con días asignados', cambia:'días distintos al ERP', pend:'pendientes de subir a BEES',
  riesgo:'en riesgo de dejar de comprar', inactivo:'sin comprar hace más de 45 días', sin_compras:'sin compras en el período'};
for (const e of ['riesgo','inactivo','sin_compras']) FLT[e] = c => !c.an && estadoDe(c) === e;
FLT.sin_compras = c => !c.an && !venta(c)?.compras;

function toast(msg, err){ const t=document.createElement('div'); t.className='toast'+(err?' err':''); t.setAttribute('role', err?'alert':'status'); t.textContent=msg;
  document.body.appendChild(t); setTimeout(()=>t.remove(), 3500); }

async function api(path, opts={}) {
  const r = await fetch(API + path, {headers:{'Content-Type':'application/json'}, credentials:'same-origin', ...opts});
  const j = await r.json().catch(()=>({}));
  if (r.status === 401) throw new Error('La sesión venció. Ingresá nuevamente al portal.');
  if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
  return j;
}

const prioridades = RutasPrioridades.crear({el:$('p-pri'), api, sucursal:()=>S.suc, periodo:()=>S.periodo, cambiarPeriodo, automatico:true, seleccion:()=>({ids:S.D?visible().map(c=>c.id):[],dias:compActivo()?S.cdias:S.day==='TODOS'?DAYS:[S.day]}),
  verCliente:async id=>{
    if (!byId.has(id)) { $('activeClients').value='si'; $('assignedDays').value='todos'; await load(); }
    verClienteRevision(id);
  }});

// ---------- colores por localidad ----------
let locColor = new Map();
function asignarColores(clientes) {
  const acc = new Map();
  for (const c of clientes) {
    if (!isGeo(c) || c.far) continue;
    const p = acc.get(c.loc) || {loc:c.loc, lat:0, lng:0, n:0};
    p.lat += c.lat; p.lng += c.lng; p.n++; acc.set(c.loc, p);
  }
  const locs = [...acc.values()].map(p => ({loc:p.loc, lat:p.lat/p.n, lng:p.lng/p.n, n:p.n}))
    .sort((a,b) => b.n - a.n || a.loc.localeCompare(b.loc));
  const km = (a,b) => Math.hypot((a.lat-b.lat)*111, (a.lng-b.lng)*111*Math.cos(a.lat*Math.PI/180));
  // Cada localidad toma el color cuyo uso más cercano está más lejos: primero agota la
  // paleta y, si hay más localidades que colores, repite lo más lejos posible.
  locColor = new Map();
  for (const l of locs) {
    let mejor = LOC_PAL[0], lejos = -1;
    for (const col of LOC_PAL) {
      const d = Math.min(Infinity, ...locs.filter(o => locColor.get(o.loc) === col).map(o => km(l, o)));
      if (d > lejos) { mejor = col; lejos = d; }
    }
    locColor.set(l.loc, mejor);
  }
  for (const c of clientes) if (!locColor.has(c.loc)) locColor.set(c.loc, LOC_PAL[locColor.size % LOC_PAL.length]);
}
const colorLoc = loc => locColor.get(loc) || '#8d8a5c';

// ---------- mapa ----------
const map = L.map('map', {preferCanvas:true, zoomSnap:.25}).fitBounds([[-37.1,-58.6],[-35.3,-56.8]]);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19,
  attribution:'&copy; OpenStreetMap'}).addTo(map);
map.createPane('zonas').style.zIndex = 350;
const zonaLayer = L.layerGroup().addTo(map);
const ctxLayer = L.layerGroup().addTo(map);
const ptLayer = L.layerGroup().addTo(map);

// Alfiler: cabeza redonda de color sobre una aguja cuya punta marca la ubicación exacta.
// Se dibuja en el mismo canvas que los círculos, así miles de clientes siguen siendo livianos.
const PIN_ZOOM = 11;            // desde la vista de ciudad; más lejos, puntos chicos
const PIN_ALTO = 2.4;           // alto de la aguja, en radios de la cabeza
const Pin = L.CircleMarker.extend({
  _cabeza() { return L.point(this._point.x, this._point.y - this._radius * PIN_ALTO); },
  _updateBounds() {
    const r = this._radius, w = this._clickTolerance(), p = this._point;
    this._pxBounds = new L.Bounds([p.x - r - w, p.y - r * PIN_ALTO - r - w], [p.x + r + w, p.y + w]);
  },
  _containsPoint(pt) {
    const c = this._cabeza(), w = this._clickTolerance();
    return pt.distanceTo(c) <= this._radius + w || (Math.abs(pt.x - c.x) <= 3 + w && pt.y >= c.y && pt.y <= this._point.y + w);
  },
  _updatePath() {
    const r = this._renderer;
    if (!(r instanceof L.Canvas)) return r._updateCircle(this);   // SVG: se ve como círculo
    if (!r._drawing || this._empty()) return;
    const ctx = r._ctx, p = this._point, hr = Math.max(this._radius, 2), c = this._cabeza();
    ctx.save();
    // sombra en el piso y aguja
    ctx.globalAlpha = .25; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(p.x + 1.5, p.y, hr * .55, hr * .22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = this.options.fillOpacity < .6 ? .5 : .9; ctx.strokeStyle = '#3f464c';
    ctx.lineWidth = Math.max(1.3, hr / 3.6); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    ctx.restore();
    // cabeza
    ctx.beginPath(); ctx.arc(c.x, c.y, hr, 0, Math.PI * 2, false);
    r._fillStroke(ctx, this);
    // brillo
    ctx.save(); ctx.globalAlpha = this.options.fillOpacity * .6; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(c.x - hr * .35, c.y - hr * .35, hr * .3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },
});
let modoPin = false;
const tagLayer = L.layerGroup().addTo(map);
const refLayer = L.layerGroup().addTo(map);

const loading = document.createElement('div');
loading.className = 'map-loading'; loading.innerHTML = '<span class="spinner"></span>Cargando clientes…';
$('map').appendChild(loading);

const compActivo = () => S.comp && S.cdias.length > 0;
const diasDe = c => S.cdias.filter(d => c.d.includes(d));   // días comparados que tiene el cliente
const conDia = () => S.day !== 'TODOS' || compActivo();
map.on('zoomend', () => { if (S.D && (map.getZoom() >= PIN_ZOOM) !== modoPin) drawPoints(visible()); else drawRef(); });
function visible(){
  const extra = c => (!S.flt || FLT[S.flt](c)) && (!compActivo() || diasDe(c).length > 0);
  return RutasVista.filtrar(S.D.clientes, compActivo() ? {...S, day:'TODOS'} : S, extra);
}
let viewData=null;
function centrarSeleccion(){const points=visible().filter(c=>isGeo(c)&&!c.far);if(points.length)map.fitBounds(points.map(c=>[c.lat,c.lng]),{padding:[50,50],maxZoom:15})}
function zoomLoc(loc){
  const pts=visible().filter(c=>c.loc===loc&&isGeo(c)&&!c.far);
  if(!pts.length){toast(`${loc}: sin clientes geolocalizados en la vista.`,true);return}
  map.fitBounds(pts.map(c=>[c.lat,c.lng]),{padding:[50,50],maxZoom:15});
  S.foco=loc; drawZonas(visible());
  clearTimeout(zoomLoc.t); zoomLoc.t=setTimeout(()=>{S.foco=null;if(S.D)drawZonas(visible())},2500);
}

function colorDe(c, sd) {
  if (compActivo() && !c.an) { const k = diasDe(c); return k.length === 1 ? DAY_COL[k[0]] : VARIOS_COL; }
  if (S.ver === 'estado' && S.V) return {activo:tok('--ok'), riesgo:tok('--warn'), inactivo:tok('--bad'), sin_compras:'#9a9f9b'}[estadoDe(c)];
  if (S.ver === 'venta' && S.V) return ABC_COL[venta(c)?.abc || '-'];
  if (S.ver === 'vol' && S.V) { const n = volNivel(c); return n < 0 ? '#9a9f9b' : VOL_PAL[n]; }
  if (c.an) return '#9a9f9b';
  if (S.ver !== 'dias') return colorLoc(c.loc);   // también Estado/Venta sin ventas cargadas
  return sd ? tok('--bad') : (PCOL[c.d] || '#8d8a5c');
}
function drawPoints(list) {
  ptLayer.clearLayers(); ctxLayer.clearLayers();
  if (S.sel && !list.some(c => c.id === S.sel)) { S.sel=null; renderCard(); }
  // Contexto: con un día elegido, el resto de los clientes queda atenuado.
  if (S.ctx && conDia()) {
    const ids = new Set(list.map(c => c.id));
    RutasVista.filtrar(S.D.clientes, {suc:S.suc, day:'TODOS', q:S.q}).forEach(c => {
      if (!isGeo(c) || ids.has(c.id) || c.an) return;
      ctxLayer.addLayer(L.circleMarker([c.lat,c.lng], {radius:3, weight:0, fillColor:'#7a817c', fillOpacity:.28, interactive:false}));
    });
  }
  modoPin = map.getZoom() >= PIN_ZOOM;
  // Los alfileres del sur se dibujan encima de los del norte, como se apoyan sobre un plano.
  (modoPin ? [...list].sort((a, b) => (b.lat ?? 0) - (a.lat ?? 0) || (S.sel === a.id) - (S.sel === b.id)) : list).forEach(c => {
    if (!isGeo(c)) return;
    const sd = sinDias(c), sel = S.sel === c.id;
    const borde = sel ? tok('--ink') : c.far ? tok('--warn') : (S.ver === 'loc' && sd && !c.an) ? tok('--bad') : 'rgba(0,0,0,.45)';
    const rad = S.ver === 'vol' && S.V ? 3.5 + 1.6 * Math.max(0, volNivel(c)) : modoPin ? (sd?7:6.5) : (sd?6:5);
    const Marca = modoPin ? Pin : L.CircleMarker;
    const m = new Marca([c.lat,c.lng], {radius: sel?(modoPin?10:9):rad, weight: sel?3:(c.far||(S.ver==='loc'&&sd)?2.5:1),
      color: borde, fillColor: colorDe(c, sd), fillOpacity: c.an?.5:.92});
    const v = venta(c), vt = S.V ? `<br>${ESTADO[estadoDe(c)]}${v?` · ${num(v.compras)} compras · ${num(v.bultos_sem,1)} b/sem · ${num(v.hl_sem,2)} HL/sem · ${num(v.pallets_sem,2)} pallets/sem${v.bultos_sin_bxp ? '*' : ''}`:''}` : '';
    m.bindTooltip(`<b>${c.id}</b> ${esc(c.n)}<br><i class="sw" style="background:${colorLoc(c.loc)}"></i>${esc(c.loc)} · entrega ${esc(c.d || 'sin días')}${c.df ? ' (FLEX: '+esc(c.df)+')' : ''}${c.vis?` · visita ${c.vis}`:''}${c.an?' · inactivo':''}${vt}`,
      modoPin ? {direction:'top', offset:[0, -(sel?10:rad) * (PIN_ALTO + 1)]} : {});
    m.on('click', () => select(c.id));
    ptLayer.addLayer(m);
  });
  drawTop(list);
  drawZonas(list);
  drawRef();
}
function drawTop(list) {
  if (!topLayer) topLayer = L.layerGroup().addTo(map);
  topLayer.clearLayers();
  if (!TOP.on || !S.V) return;
  const rank = topLocalidades(list).rank, sube = modoPin ? 6.5 * (PIN_ALTO + 1) : 0;
  for (const c of list) {
    const r = rank.get(c.id); if (!r || !isGeo(c)) continue;
    const m = L.marker([c.lat, c.lng], {keyboard:false, zIndexOffset:900 - r.rank, icon:L.divIcon({className:'top-wrap', iconSize:[22,22],
      iconAnchor:[-2, 24 + sube], html:`<span class="top-badge" style="--c:${PARETO_COL[r.clase]}">${r.rank}</span>`})});
    m.bindTooltip(`<b>#${r.rank} de ${esc(c.loc)}</b> · Pareto ${r.clase}<br>${c.id} ${esc(c.n)}<br>${num(r.pct * 100, 1)}% de la localidad · acumulado ${num(r.acum * 100, 0)}%`);
    m.on('click', () => select(c.id));
    topLayer.addLayer(m);
  }
}
function renderTop() {
  const el = $('p-top'); if (!el) return;
  if (!S.V) { el.innerHTML = '<h2>Top 10 por localidad</h2><p class="empty">No hay ventas importadas en el período.</p>'; return; }
  const {grupos} = topLocalidades(visible());
  const val = x => TOP.met === 'neto' ? money(x) : num(x, TOP.met === 'hl' ? 2 : 1);
  let suc = null, html = '';
  for (const e of grupos) {
    if (e.suc !== suc) { suc = e.suc; html += `<h2 class="top-suc">${esc(suc)}</h2>`; }
    html += `<details class="top-loc"><summary><i class="sw" style="background:${colorLoc(e.loc)}"></i><b>${esc(e.loc)}</b>
      <span class="note">${e.cs.length} clientes · top ${e.top.length} = ${num(e.topPct * 100, 0)}% · ${e.nA} hacen el 80%</span>
      <span class="top-bar">${e.top.map(r => `<i style="width:${r.pct * 100}%;background:${PARETO_COL[r.clase]}"></i>`).join('')}</span></summary>
      <div class="tw"><table><thead><tr><th>#</th><th>Cliente</th><th>${TOP_MET[TOP.met]}</th><th>%</th><th>Acum.</th><th>Días</th></tr></thead><tbody>
      ${e.top.map(r => `<tr data-id="${r.c.id}" tabindex="0" class="top-row"><td><span class="top-badge" style="--c:${PARETO_COL[r.clase]}">${r.rank}</span></td><td>${r.c.id} ${esc(r.c.n)}</td><td>${val(r.x)}</td><td>${num(r.pct * 100, 1)}%</td><td>${num(r.acum * 100, 0)}% <small>${r.clase}</small></td><td>${esc(r.c.d || '—')}</td></tr>`).join('')}
      </tbody></table></div><button type="button" class="btn" data-zloc="${esc(e.loc)}">Ver en el mapa</button></details>`;
  }
  el.innerHTML = `<h2>Top 10 por localidad</h2>
    <p class="status">Ventas del ${esc(S.V.desde)} al ${esc(S.V.hasta)} · clientes activos de la vista actual, agrupados por sucursal de entrega.</p>
    <label class="top-chk"><input type="checkbox" data-topon ${TOP.on ? 'checked' : ''}> Marcar el top 10 en el mapa</label>
    <div class="seg seg-sm" role="group" aria-label="Medida del ranking">${Object.entries(TOP_MET).map(([k, l]) => `<button type="button" data-tm="${k}" aria-pressed="${TOP.met === k}">${l}</button>`).join('')}</div>
    <p class="top-ley">${Object.entries(PARETO_COL).map(([k, c]) => `<span><span class="top-badge" style="--c:${c}">${k}</span>${k === 'A' ? 'hasta 80% acumulado' : k === 'B' ? '80–95%' : 'último 5%'}</span>`).join('')}</p>
    <p class="note">Pareto dentro de cada localidad. El número en el mapa es el puesto del cliente en su localidad; el color, su clase.</p>
    ${html || '<p class="empty">Sin clientes con compras en la vista.</p>'}
    <button type="button" class="btn" data-topcsv>Descargar CSV</button>`;
  el.querySelector('[data-topon]').onchange = e => { TOP.on = e.target.checked; saveTop(); drawTop(visible()); };
  el.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { TOP.met = b.dataset.tm; saveTop(); drawTop(visible()); renderTop(); });
  el.querySelectorAll('[data-zloc]').forEach(b => b.onclick = () => { if (!TOP.on) { TOP.on = true; saveTop(); drawTop(visible()); el.querySelector('[data-topon]').checked = true; } zoomLoc(b.dataset.zloc); });
  el.querySelectorAll('tr[data-id]').forEach(t => t.onclick = () => select(+t.dataset.id, true));
  el.querySelector('[data-topcsv]').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`, l = [['Sucursal','Localidad','Puesto','Cliente','Nombre',TOP_MET[TOP.met],'% localidad','% acumulado','Clase','Días'].map(q).join(';')];
    for (const e of grupos) for (const r of e.top) l.push([e.suc, e.loc, r.rank, r.c.id, r.c.n, r.x.toFixed(2), (r.pct * 100).toFixed(1), (r.acum * 100).toFixed(1), r.clase, r.c.d].map(q).join(';'));
    const url = URL.createObjectURL(new Blob(['\ufeff' + l.join('\r\n')], {type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = `top10_localidad_${S.suc}_${S.V.hasta}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}

// Envolvente convexa (monotone chain) de [lat,lng], ampliada `pad` grados (~400 m) para que los puntos queden adentro.
function hull(pts, pad = .004) {
  const p = [...new Map(pts.map(x => [x.join(), x])).values()].sort((a,b) => a[1]-b[1] || a[0]-b[0]);
  if (p.length < 3) return p;
  const cross = (o,a,b) => (a[1]-o[1])*(b[0]-o[0]) - (a[0]-o[0])*(b[1]-o[1]);
  const lo = [], up = [];
  for (const x of p) { while (lo.length >= 2 && cross(lo.at(-2), lo.at(-1), x) <= 0) lo.pop(); lo.push(x); }
  for (const x of [...p].reverse()) { while (up.length >= 2 && cross(up.at(-2), up.at(-1), x) <= 0) up.pop(); up.push(x); }
  const h = lo.slice(0,-1).concat(up.slice(0,-1));
  const cy = h.reduce((t,x) => t+x[0], 0)/h.length, cx = h.reduce((t,x) => t+x[1], 0)/h.length;
  return h.map(([y,x]) => { const d = Math.hypot(y-cy, x-cx) || 1e-9, k = (d + pad)/d; return [cy + (y-cy)*k, cx + (x-cx)*k]; });
}
function drawZonas(list) {
  zonaLayer.clearLayers(); tagLayer.clearLayers();
  if (compActivo()) return zonasComparadas(list);
  const g = new Map();
  for (const c of list) {
    if (c.an) continue;
    const x = g.get(c.loc) || {loc:c.loc, n:0, pts:[], carga:cargaVacia()};
    x.n++; sumarCarga(x.carga, venta(c)); if (isGeo(c) && !c.far) x.pts.push([c.lat, c.lng]); g.set(c.loc, x);
  }
  const zonas = S.zonas && S.day !== 'TODOS', carga = !!S.V && S.day !== 'TODOS';
  for (const x of g.values()) {
    if (!x.pts.length) continue;
    const col = colorLoc(x.loc), foco = S.foco === x.loc;
    if (zonas || foco) {
      const h = hull(x.pts), style = {pane:'zonas', color:col, weight:foco?3.5:2, opacity:.95, fillColor:col,
        fillOpacity:foco?.28:.13, dashArray:foco?null:'6 5', interactive:false};
      if (h.length >= 3) zonaLayer.addLayer(L.polygon(h, style));
      else {
        const lat = x.pts.reduce((t,p)=>t+p[0],0)/x.pts.length, lng = x.pts.reduce((t,p)=>t+p[1],0)/x.pts.length;
        const r = Math.max(450, ...x.pts.map(p => map.distance([lat,lng], p) + 350));
        zonaLayer.addLayer(L.circle([lat,lng], {...style, radius:r}));
      }
    }
    const norte = Math.max(...x.pts.map(p => p[0])), lng = x.pts.reduce((t,p)=>t+p[1],0)/x.pts.length;
    const m = L.marker([norte + .0035, lng], {keyboard:false, riseOnHover:true, icon:L.divIcon({className:'loc-tag-wrap', iconSize:null,
      html:`<span class="loc-tag${foco?' foco':''}" style="--c:${col}" title="Acercar a ${esc(x.loc)}${carga?' · carga estimada: promedio de volumen por entrega de sus clientes':''}">${esc(x.loc)}<b>${x.n}</b>${carga?`<em>~${volumenTexto(x.carga)}</em>`:''}</span>`})});
    m.on('click', () => zoomLoc(x.loc));
    tagLayer.addLayer(m);
  }
}

// Punto dentro de polígono (ray casting) sobre [lat,lng].
function dentro([y, x], poly) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
// Una zona por día comparado dentro de cada localidad, y cuántos clientes de un día caen en la zona de otro.
function zonasComparadas(list) {
  const porLoc = new Map();
  for (const c of list) {
    if (c.an) continue;
    if (!porLoc.has(c.loc)) porLoc.set(c.loc, []);
    porLoc.get(c.loc).push(c);
  }
  const stats = [];
  for (const [loc, cs] of porLoc) {
    const geo = cs.filter(c => isGeo(c) && !c.far), crudas = {}, n = {};
    for (const d of S.cdias) {
      const pts = geo.filter(c => c.d.includes(d)).map(c => [c.lat, c.lng]);
      n[d] = cs.filter(c => c.d.includes(d)).length;
      if (!pts.length) continue;
      const style = {pane:'zonas', color:DAY_COL[d], weight:2, opacity:.95, fillColor:DAY_COL[d], fillOpacity:.16, dashArray:'6 5', interactive:false};
      const h = hull(pts);
      if (S.zonas) {
        if (h.length >= 3) zonaLayer.addLayer(L.polygon(h, style));
        else zonaLayer.addLayer(L.circle(pts[0], {...style, radius:450}));
      }
      const raw = hull(pts, 0);
      if (raw.length >= 3) crudas[d] = raw;
    }
    // Superposición: clientes con un solo día comparado que quedan dentro de la zona de otro día.
    const unicos = geo.filter(c => diasDe(c).length === 1);
    const ajenos = unicos.filter(c => { const mio = diasDe(c)[0];
      return S.cdias.some(o => o !== mio && crudas[o] && dentro([c.lat, c.lng], crudas[o])); });
    const pct = unicos.length ? Math.round(ajenos.length / unicos.length * 100) : 0;
    const varios = cs.filter(c => diasDe(c).length > 1).length;
    stats.push({loc, n, unicos:unicos.length, ajenos:ajenos.length, pct, varios});
    if (!geo.length) continue;
    const norte = Math.max(...geo.map(c => c.lat)), lng = geo.reduce((t, c) => t + c.lng, 0) / geo.length;
    const nivel = S.cdias.length < 2 ? '' : pct >= 40 ? 'bad' : pct >= 15 ? 'warn' : 'ok';
    const m = L.marker([norte + .0035, lng], {keyboard:false, riseOnHover:true, icon:L.divIcon({className:'loc-tag-wrap', iconSize:null,
      html:`<span class="loc-tag cmp" style="--c:${colorLoc(loc)}" title="${esc(loc)}: ${ajenos.length} de ${unicos.length} clientes de un solo día caen en la zona de otro día">${esc(loc)}${S.cdias.map(d => n[d] ? `<i style="background:${DAY_COL[d]}">${n[d]}</i>` : '').join('')}${nivel ? `<b class="${nivel}">${pct}%</b>` : ''}</span>`})});
    m.on('click', () => zoomLoc(loc));
    tagLayer.addLayer(m);
  }
  S.compStats = stats.sort(RutasVista.compararFilasLocalidad);
}

// ---------- controles sobre el mapa ----------
const Tools = L.Control.extend({options:{position:'topright'}, onAdd(){
  const d = L.DomUtil.create('div', 'map-tools');
  d.innerHTML = `<button type="button" data-t="centrar" title="Encuadrar los clientes de la vista">Centrar</button>
    <button type="button" data-t="zonas" title="Sombrear la zona de cada localidad con entregas el día elegido">Zonas</button>
    <button type="button" data-t="ctx" title="Mostrar atenuados los clientes de otros días">Otros días</button>`;
  L.DomEvent.disableClickPropagation(d);
  d.querySelectorAll('button').forEach(b => b.onclick = () => {
    if (b.dataset.t === 'centrar') return centrarSeleccion();
    S[b.dataset.t] = !S[b.dataset.t]; savePrefs(); renderTools(); drawPoints(visible());
  });
  return d;
}});
const tools = new Tools().addTo(map);
const PanelBtn = L.Control.extend({options:{position:'topleft'}, onAdd(){
  const b = L.DomUtil.create('button', 'panel-toggle');
  b.type = 'button'; L.DomEvent.disableClickPropagation(b);
  b.onclick = () => setPanel(!S.panel);
  return b;
}});
const panelBtn = new PanelBtn().addTo(map);
function setPanel(v, init) {
  S.panel = v; $('main').classList.toggle('sin-panel', !v); $('aside').hidden = !v;
  const b = panelBtn.getContainer();
  b.textContent = v ? '◀' : '▶ Panel'; b.title = (v ? 'Ocultar' : 'Mostrar') + ' el panel lateral (tecla P)';
  b.setAttribute('aria-expanded', v);
  if (!init) { savePrefs(); setTimeout(() => map.invalidateSize({pan:false}), 60); }
}
setPanel(S.panel, true);
const PANEL_MIN = 300;
const panelMax = () => Math.max(PANEL_MIN, Math.min(960, innerWidth * .7));
function setAncho(w, guardar) {
  S.panelW = w ? Math.round(Math.min(panelMax(), Math.max(PANEL_MIN, w))) : 0;
  if (S.panelW) $('main').style.setProperty('--panel-w', S.panelW + 'px'); else $('main').style.removeProperty('--panel-w');
  $('resizer').setAttribute('aria-valuenow', S.panelW || $('aside').offsetWidth);
  if (guardar) { savePrefs(); map.invalidateSize({pan:false}); }
}
setAncho(S.panelW);
(() => {
  const r = $('resizer');
  r.addEventListener('pointerdown', e => {
    e.preventDefault(); r.setPointerCapture(e.pointerId); r.classList.add('drag');
    const x0 = $('aside').getBoundingClientRect().left;
    const mover = ev => setAncho(ev.clientX - x0);
    const soltar = () => { r.classList.remove('drag'); r.removeEventListener('pointermove', mover); setAncho(S.panelW, true); };
    r.addEventListener('pointermove', mover);
    r.addEventListener('pointerup', soltar, {once:true});
  });
  r.addEventListener('dblclick', () => setAncho(0, true));
  r.addEventListener('keydown', e => {
    const paso = e.key === 'ArrowRight' ? 40 : e.key === 'ArrowLeft' ? -40 : 0;
    if (paso) { e.preventDefault(); setAncho((S.panelW || $('aside').offsetWidth) + paso, true); }
  });
})();
function renderTools(){
  const el = tools.getContainer(), dia = conDia();
  for (const k of ['zonas','ctx']) { const b = el.querySelector(`[data-t="${k}"]`); b.setAttribute('aria-pressed', S[k]); b.disabled = !dia; }
  el.querySelector('[data-t="zonas"]').title = dia ? 'Sombrear la zona de cada localidad con entregas el día elegido' : 'Elegí un día para ver las zonas';
}

const Legend = L.Control.extend({options:{position:'bottomright'}, onAdd(){
  const d = L.DomUtil.create('div', 'map-legend');
  L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
  return d;
}});
const legend = new Legend().addTo(map);
let legendOpen = true;
function aclaracionCargaHTML() {
  if (!S.V?.desde || !S.V?.hasta) return '';
  const fecha = f => esc(f.slice(0, 10).split('-').reverse().join('/'));
  return `<div class="carga-aclaracion"><b>~ Carga estimada por compra</b><br>
    Base: ${num(S.V.dias || S.periodo)} días · ${fecha(S.V.desde)} al ${fecha(S.V.hasta)}.
    <details><summary>¿Cómo se calcula?</summary>
    <p>Suma del promedio de cada cliente: volumen comprado en el período dividido por los días en que compró. Se expresa en bultos, HL y pallets equivalentes.</p>
    <p>No es el promedio de los viernes ni de otro día específico. No son pedidos confirmados y no ajusta por la probabilidad de que cada cliente compre ese día.</p>
    <p>El período termina en la última fecha de ventas cargada. Podés cambiarlo en la pestaña Ventas.</p></details></div>`;
}
function renderLegend(list) {
  const el = legend.getContainer(); let body = '';
  if (compActivo()) {
    body = S.cdias.map(d => `<span><i class="sw" style="background:${DAY_COL[d]}"></i>${DAYNAME[d]}</span>`).join('')
      + (S.cdias.length > 1 ? `<span><i class="sw" style="background:${VARIOS_COL}"></i>Tiene más de uno de estos días</span>` : '')
      + '<p class="note">Cada zona encierra a los clientes de ese día en su localidad. El % de la etiqueta indica cuántos clientes de un solo día caen en la zona de otro.</p>';
    el.innerHTML = `<details ${legendOpen?'open':''}><summary>Comparando días</summary><div class="lg-body">${body}</div></details>`;
    el.querySelector('details').ontoggle = e => { legendOpen = e.target.open; };
    return;
  }
  if (S.ver === 'loc') {
    const n = new Map(); list.forEach(c => { if (!c.an) n.set(c.loc, (n.get(c.loc)||0) + 1); });
    body = [...n].sort((a,b) => RutasVista.compararLocalidades(a[0],b[0])).map(([loc,k]) =>
      `<button type="button" class="lg-loc" data-loc="${esc(loc)}"><i class="sw" style="background:${colorLoc(loc)}"></i><span>${esc(loc)}</span><b>${k}</b></button>`).join('')
      || '<p class="note">Sin clientes en la vista.</p>';
  } else if (S.ver === 'dias') {
    body = ['LUJU','MAVI','MISA','MAJU','MASA'].map(p => `<span><i class="sw" style="background:${PCOL[p]}"></i>${p}</span>`).join('')
      + `<span><i class="sw" style="background:#86a9ec"></i>Un solo día</span><span><i class="sw" style="background:var(--bad)"></i>Sin días</span>`;
  } else if (!S.V) {
    body = '<p class="note">No hay ventas cargadas.</p>';
  } else if (S.ver === 'vol') {
    const r = [0, ...VOL_Q];
    body = VOL_PAL.map((col, i) => `<span><i class="sw" style="background:${col}"></i>${i < VOL_Q.length ? `${num(r[i],1)}–${num(VOL_Q[i],1)}` : `más de ${num(r[i],1)}`} bultos/sem</span>`).join('')
      + '<span><i class="sw" style="background:#9a9f9b"></i>Sin compras</span><p class="note">El tamaño del punto también crece con el volumen.</p>';
  } else if (S.ver === 'estado') {
    body = [['--ok','Activo'],['--warn','En riesgo'],['--bad','Inactivo']].map(([v,l]) => `<span><i class="sw" style="background:var(${v})"></i>${l}</span>`).join('')
      + '<span><i class="sw" style="background:#9a9f9b"></i>Sin compras</span>';
  } else {
    body = [['A','A · 80% de la venta'],['B','B · siguiente 15%'],['C','C · último 5%'],['-','Sin venta']].map(([k,l]) => `<span><i class="sw" style="background:${ABC_COL[k]}"></i>${l}</span>`).join('');
  }
  const extra = `<span><i class="sw" style="background:#9a9f9b"></i>Inactivo en el maestro</span><span><i class="sw ring"></i>Ubicación a revisar</span>`;
  el.innerHTML = `<details ${legendOpen?'open':''}><summary>Color: ${VER[S.ver]}</summary><div class="lg-body ${S.ver==='loc'?'lg-scroll':''}">${body}</div>${S.ver==='loc'?'':`<div class="lg-body">${extra}</div>`}</details>`;
  el.querySelector('details').ontoggle = e => { legendOpen = e.target.open; };
  if (S.day !== 'TODOS') el.insertAdjacentHTML('beforeend', aclaracionCargaHTML());
  el.querySelectorAll('[data-loc]').forEach(b => b.onclick = () => zoomLoc(b.dataset.loc));
}

// ---------- paneles ----------
function scope(){return [...visible()].sort(RutasVista.compararFilasLocalidad)}
function csvLocalidades() {
  const rows = viewData.por_localidad;
  if (!rows.length) return;
  const days = compActivo() ? S.cdias : S.day === 'TODOS' ? DAYS : [S.day];
  const blob = new Blob([RutasVista.csvLocalidades(rows, days)], {type:'text/csv;charset=utf-8'});
  const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(blob), download:`localidades_${days.join('-')}_${new Date().toISOString().slice(0,10)}.csv`});
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function renderLoc() {
  const sc = scope(), k = f => sc.filter(FLT[f]).length;
  const kp = [['',sc.length,'clientes filtrados',null],['',sc.filter(isGeo).length,'geolocalizados',null],
    ['bad',k('sindias'),'sin días de entrega','sindias'],['bad',k('singeo'),'sin geolocalizar','singeo'],
    ['warn',k('far'),'ubicación a revisar','far'],['warn',k('anulado'),'inactivos con días asignados','anulado']];
  const rows=viewData.por_localidad;
  const days=compActivo()?S.cdias:S.day==='TODOS'?DAYS:[S.day];
  let html = '', last = '';
  rows.forEach(r => { if (r.suc !== last) { html += `<tr class="suc"><td colspan="${4+days.length}">Sale de ${esc(r.suc)}</td></tr>`; last = r.suc; }
    html += `<tr data-loc="${esc(r.loc)}" tabindex="0"><td><i class="sw" style="background:${colorLoc(r.loc)}"></i>${esc(r.loc)}</td><td>${r.clientes}</td><td class="${r.sin_geo?'bad':''}">${r.sin_geo||'·'}</td><td class="${r.sin_dias?'bad':''}">${r.sin_dias||'·'}</td>${days.map(d=>`<td class="${r[d]?'':'z'}">${r[d]||'·'}</td>`).join('')}</tr>`; });
  $('p-loc').innerHTML = `
   <div class="loc-health">${kp.filter(([,n,,f])=>f&&(n>0||S.flt===f)).map(([c,n,l,f])=>`<button class="btn ${c}" data-f="${f}" aria-pressed="${S.flt===f}"><b>${n}</b> ${l}</button>`).join('')||'<span>Sin alertas de ubicación o días en esta vista</span>'}</div>
   ${S.flt?`<p class="note">Filtro aplicado: <b>${FLT_LABEL[S.flt]||S.flt}</b> · <a href="#" id="clrF">quitar</a></p>`:''}
   ${compActivo()?tablaComparar():''}
   <div class="rec-head"><h2>${compActivo()?'Clientes por localidad · '+S.cdias.map(d=>DAYSHORT[d]).join(' + '):S.day==='TODOS'?'Clientes por localidad y día':'Localidades · '+DAYNAME[S.day]}</h2><button type="button" class="btn" id="exportLoc" ${rows.length?'':'disabled'} title="Descargar las localidades y los días de esta vista en CSV compatible con Excel">Exportar CSV</button></div>
   ${rows.length?`<div class="loc-cards">${rows.map(r=>`<button type="button" class="loc-card" data-loc="${esc(r.loc)}" title="Ver ${esc(r.loc)} en el mapa"><span class="loc-card-title"><span><i class="sw" style="background:${colorLoc(r.loc)}"></i>${esc(r.loc)}</span><b>${num(r.clientes)}</b></span><span class="loc-card-sub">${esc(r.suc)} <span>${r.sin_geo?`${r.sin_geo} sin ubicación`:'Con ubicación'}</span></span><span class="loc-days">${days.map(d=>`<span class="${r[d]?'':'empty-day'}"><span>${DAYSHORT[d]}</span><b>${r[d]||'—'}</b></span>`).join('')}</span></button>`).join('')}</div><p class="note">Seleccioná una localidad para acercar el mapa. Un cliente puede tener varios días.</p>`:'<p class="empty">No hay clientes para los filtros elegidos.</p>'}`;
  $('p-loc').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.flt = S.flt===b.dataset.f ? null : b.dataset.f; render(); });
  $('exportLoc').onclick = csvLocalidades;
  const cf = $('clrF'); if (cf) cf.onclick = e => { e.preventDefault(); S.flt = null; render(); };
  $('p-loc').querySelectorAll('[data-loc]').forEach(tr => { tr.onclick = () => zoomLoc(tr.dataset.loc);
    tr.onkeydown = e => { if (e.key === 'Enter') zoomLoc(tr.dataset.loc); }; });
}
function tablaComparar() {
  if (S.cdias.length < 2) return `<div class="cmp-hint"><b>Comparar días</b><p class="note">Elegí al menos otro día para ver si las zonas se superponen.</p></div>`;
  const filas = S.compStats.filter(r => r.unicos);
  return `<div><h2>Superposición · ${S.cdias.map(d => DAYSHORT[d]).join(' + ')}</h2>
    <p class="note">Clientes con un solo día de los comparados que quedan dentro de la zona de otro día de su misma localidad. Quienes tienen varios de estos días no cuentan.</p></div>
    ${filas.length ? `<div class="tw"><table><thead><tr><th>Localidad</th>${S.cdias.map(d => `<th><i class="sw" style="background:${DAY_COL[d]}"></i>${d}</th>`).join('')}<th title="Clientes de un solo día que quedan dentro de la zona de otro día">Ajenos</th><th>%</th></tr></thead><tbody>
    ${filas.map(r => `<tr data-loc="${esc(r.loc)}" tabindex="0"><td><i class="sw" style="background:${colorLoc(r.loc)}"></i>${esc(r.loc)}</td>${S.cdias.map(d => `<td class="${r.n[d]?'':'z'}">${r.n[d]||'·'}</td>`).join('')}<td title="${r.ajenos} de ${r.unicos} clientes de un solo día">${r.ajenos}/${r.unicos}</td><td class="${r.pct>=40?'bad':r.pct>=15?'warn':''}">${r.pct}%</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="empty">No hay localidades con clientes de estos días.</p>'}`;
}
function visitaEntregaHTML(c) {
  const esperado = RutasRevision.trasVisita(c.vis || '');
  const nombres = ds => (ds || '').match(/../g)?.map(d => DAYNAME[d] || (d === 'DO' ? 'Domingo' : d)).join(', ') || 'sin datos';
  const actual = DAYS.filter(d => (c.d || '').includes(d)).join('');
  const comparable = esperado && !(c.vis || '').includes('DO');
  return `<p class="note">Visita: ${esc(nombres(c.vis))} · Entrega: ${esc(nombres(c.d))}${comparable ? `<br>Entrega esperada: ${esc(nombres(esperado))} · <b class="${actual === esperado ? '' : 'warn'}">${actual === esperado ? 'Coincide' : 'Revisar secuencia'}</b>` : ''}</p>`;
}
function renderDia() {
  const days = compActivo() ? S.cdias : S.day==='TODOS' ? DAYS : [S.day];
  $('p-dia').innerHTML = '<p class="note">Visitas programadas del maestro y entregas asignadas. Referencia: entrega al día siguiente de la visita; sábado → lunes. Las diferencias pueden ser excepciones operativas. El filtro de día corresponde a la entrega.</p>' + days.map(d => {
    const clients=scope().filter(c=>c.d.includes(d));
    return `<h2>${DAYNAME[d]} · ${clients.length} clientes</h2><div class="list">${clients.map(c=>`<div>${itemHTML(c,`<span class="pill">${esc(c.suc)}</span>`)}${visitaEntregaHTML(c)}</div>`).join('')||'<p class="note">No hay clientes para los filtros seleccionados.</p>'}</div>`;
  }).join('');
  bindItems($('p-dia'));
}
function itemHTML(c, tag) { return `<div class="item" data-id="${c.id}" tabindex="0"><span class="id">${c.id}</span><span class="nm">${esc(c.n)}</span>${tag}<span class="sub"><i class="sw" style="background:${colorLoc(c.loc)}"></i>${esc(c.loc)} · ${esc(c.dom)||'sin domicilio'}${c.ven?' · '+esc(c.ven):''}</span></div>`; }
function bindItems(el) { el.querySelectorAll('.item[data-id]').forEach(x => { x.onclick = () => select(+x.dataset.id, true);
  x.onkeydown = e => { if (e.key === 'Enter') select(+x.dataset.id, true); }; }); }
function renderPen() {
  const sc = scope(), sd = sc.filter(sinDias), sg = sc.filter(FLT.singeo), fr = sc.filter(FLT.far), an = sc.filter(FLT.anulado);
  $('penN').textContent = (sd.length + sg.length) || '';
  const sec = (t,list,tag,note) => `<div><h2>${t} · ${list.length}</h2>${note?`<p class="note">${note}</p>`:''}</div><div class="list">${list.map(c=>itemHTML(c,tag(c))).join('') || '<p class="note">Nada pendiente.</p>'}</div>`;
  $('p-pen').innerHTML =
    sec('Sin días de entrega', sd, c => c.pl ? '<span class="pill bad">sin días</span>' : '<span class="pill warn">no estaba en planilla</span>', 'Clientes filtrados sin días asignados.') +
    sec('Sin geolocalizar', sg, () => '<span class="pill bad">sin coord.</span>', 'Clientes sin coordenadas disponibles.') +
    sec('Ubicación a revisar', fr, () => '<span class="pill warn">lejos</span>', 'Coordenada fuera de la provincia o a más de 15 km del centro de su localidad.') +
    sec('Inactivos con días asignados', an, c => `<span class="pill">${c.d}</span>`, 'Revisá si corresponde quitarles los días de entrega.');
  bindItems($('p-pen'));
}
function renderExp(){
  $('p-exp').innerHTML=`<h2>Rutas de entrega · Solo consulta</h2><p>${scope().length} clientes · ${S.day==='TODOS'?'Semana':DAYNAME[S.day]} · ${esc(S.suc==='TODAS'?'Todas las sucursales':S.suc)}</p>
   <p class="note">Al elegir un día, cada localidad con entregas se sombrea con su color y muestra cuántos clientes tiene. Tocá la etiqueta para acercarte.</p>
   <p class="note">Los días provienen del archivo importado: un 1 en LUNES a SÁBADO indica <b>entrega</b> ese día. Los días de <b>visita</b> del vendedor vienen del maestro de clientes (ERP) y se muestran aparte: en preventa la entrega es el día hábil siguiente a la visita.</p>
   <h2>Atajos de teclado</h2><dl class="kv"><dt><kbd>0</kbd>–<kbd>6</kbd></dt><dd>Semana, lunes a sábado</dd><dt><kbd>/</kbd></dt><dd>Buscar cliente o dirección</dd><dt>Clic derecho</dt><dd>Ver qué días tienen los clientes cercanos a ese punto</dd><dt><kbd>Esc</kbd></dt><dd>Cerrar la ficha</dd><dt><kbd>P</kbd></dt><dd>Ocultar o mostrar este panel</dd><dt><kbd>Ctrl</kbd>+clic</dt><dd>Sumar un día para comparar zonas</dd></dl>
   <p class="status">${S.D.ultima_sync?'Última actualización: '+esc(S.D.ultima_sync.origen)+' · '+esc((S.D.ultima_sync.fin||'').replace('T',' ').slice(0,16)):'Sin actualización registrada.'}</p>`;
}
function renderVen() {
  const el = $('p-ven');
  const selector = `<div class="seg seg-sm" role="group" aria-label="Período de ventas">${PERIODOS.map(d => `<button type="button" data-vp="${d}" aria-pressed="${S.periodo === d}">${d} d</button>`).join('')}</div>`;
  const bindPeriodo = () => el.querySelectorAll('[data-vp]').forEach(b => b.onclick = () => { cambiarPeriodo(+b.dataset.vp); });
  if (!S.V) { el.innerHTML = selector + '<h2>Ventas</h2><p class="empty">No hay ventas importadas en el período. Se cargan desde Importaciones de datos → Ventas detalle.</p>'; bindPeriodo(); return; }
  const act = scope().filter(c => !c.an), cnt = e => act.filter(c => e === 'sin_compras' ? !venta(c)?.compras : estadoDe(c) === e).length;
  const tot = k => act.reduce((t, c) => t + (venta(c)?.[k] || 0), 0);
  const kp = [['',cnt('activo'),'activos',null],['warn',cnt('riesgo'),'en riesgo','riesgo'],
    ['bad',cnt('inactivo'),'inactivos (+45 días)','inactivo'],['',cnt('sin_compras'),'sin compras','sin_compras']];
  const lista = (e, n) => act.filter(c => estadoDe(c) === e).sort((a, b) => (venta(b)?.bultos || 0) - (venta(a)?.bultos || 0)).slice(0, n).sort(RutasVista.compararFilasLocalidad);
  const top = act.filter(venta).sort((a, b) => venta(b).bultos - venta(a).bultos).slice(0, 15).sort(RutasVista.compararFilasLocalidad);
  const tag = c => { const v = venta(c); return v ? `<span class="pill">${num(v.bultos_sem,1)} b/sem · ${num(v.hl_sem,2)} HL/sem · ${num(v.pallets_sem,2)} pallets/sem${v.bultos_sin_bxp ? '*' : ''}</span><span class="pill">${v.dias_sin} d</span>` : ''; };
  el.innerHTML = selector + `<p class="status">Ventas importadas del ${esc(S.V.desde)} al ${esc(S.V.hasta)} (${S.V.dias} días) · sin remitos ni comodatos · volumen de mercadería</p>
   <div class="vtot"><div title="Una compra por cliente y día · ${num(tot('comprobantes'))} comprobantes"><b>${num(tot('compras'))}</b><span>compras</span></div><div><b>${num(tot('bultos'))}</b><span>bultos</span></div><div><b>${num(tot('hl'),1)}</b><span>HL</span></div><div><b>${num(tot('pallets'),2)}${tot('bultos_sin_bxp') ? '*' : ''}</b><span>pallets equivalentes</span></div><div><b>${money(tot('neto'))}</b><span>venta neta</span></div></div>
   ${notaPallets}${tot('bultos_sin_bxp') ? `<p class="note">${num(tot('bultos_sin_bxp'),1)} bultos sin BxP.</p>` : ''}
   <div class="kpis">${kp.map(([c,n,l,f])=>`<button class="kpi ${c}" ${f?`data-f="${f}" aria-pressed="${S.flt===f}"`:'disabled style="cursor:default"'}><b>${n}</b><span>${l}</span></button>`).join('')}</div>
   <p class="note">Actividad al cierre de los datos: en riesgo si supera 2,5 veces su frecuencia histórica (mínimo 21 días); inactivo si supera 45 días. Frecuencia calculada sobre 120 días, independiente del período elegido. Sin compras cuenta la ventana seleccionada y puede incluir clientes activos.</p>
   <h2>Mayor volumen ? por localidad</h2><div class="list">${top.map(c => itemHTML(c, `<span class="pill">${volumenTexto(venta(c))}</span>`)).join('') || '<p class="note">Sin datos.</p>'}</div>
   <h2>En riesgo · mayor volumen primero</h2><div class="list">${lista('riesgo', 40).map(c => itemHTML(c, tag(c))).join('') || '<p class="note">Ninguno.</p>'}</div>
   <h2>Inactivos · mayor volumen primero</h2><div class="list">${lista('inactivo', 40).map(c => itemHTML(c, tag(c))).join('') || '<p class="note">Ninguno.</p>'}</div>`;
  el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.flt = S.flt===b.dataset.f ? null : b.dataset.f; render(); });
  bindPeriodo();
  bindItems(el);
}

// ---------- recorridos por camión (cuadro tipo INFORME) y clientes por día y localidad ----------
const DIASLARGO = {LU:'LUNES', MA:'MARTES', MI:'MIÉRCOLES', JU:'JUEVES', VI:'VIERNES', SA:'SÁBADO'};
// Clientes activos por sucursal/búsqueda, sin filtrar por día: el cuadro siempre muestra la semana.
const baseSemana = () => visible().filter(c=>!c.an);
function matrizLocalidades(base) {
  const g = new Map();
  for (const c of base) {
    const k = c.suc + '|' + c.loc;
    if (!g.has(k)) g.set(k, {suc:c.suc, loc:c.loc, total:0, sin:0, carga:{}, ...Object.fromEntries(DAYS.map(d => [d, 0]))});
    const r = g.get(k); r.total++; if (!c.d) r.sin++;
    for (const d of DAYS) if (c.d.includes(d)) { r[d]++; r.carga[d] = sumarCarga(r.carga[d] || cargaVacia(), venta(c)); }
  }
  return [...g.values()].sort(RutasVista.compararFilasLocalidad);
}
function renderRec() {
  const DAYS=compActivo()?S.cdias:S.day==='TODOS'?RutasEfectividad.DAYS:[S.day];
  const el = $('p-rec'), base = baseSemana(), carga = RutasVista.resumir(base, S.D.plan, S.suc).carga;
  matrizIdx = new Map(matrizLocalidades(base).map(r => [r.suc + '|' + r.loc, r]));
  const vehs = S.D.plan.vehiculos.filter(v => S.suc === 'TODAS' || v.deposito === S.suc);
  const porDia = Object.fromEntries(DAYS.map(d => [d, base.filter(c => c.d.includes(d)).length]));
  // Cuadro de recorridos
  let cuadro;
  if (!vehs.length) {
    cuadro = `<div class="empty rec-empty"><b>No hay recorridos cargados${S.suc !== 'TODAS' ? ' para ' + esc(S.suc) : ''}.</b>
      <p>Importalos en <a href="${esc(window.RUTAS.importarRutas || '#')}">Importaciones de datos → Rutas armadas por camión</a> con una fila por parada:
      <code>SUCURSAL;VEHICULO;DIA;LOCALIDAD;ORDEN</code>. Por ejemplo <code>DOLORES;VEHICULO 1;MARTES;MAIPU;1</code>.</p></div>`;
  } else {
    let filas = '', dep = '';
    for (const v of vehs) {
      const celdas = DAYS.map(d => {
        const info = carga[d].vehiculos.find(x => x.id === v.id);
        if (!info || !info.paradas.length) return `<td class="vacio" title="Sin recorrido el ${DAYNAME[d].toLowerCase()}">—</td>`;
        const exceso = v.capacidad_clientes && info.total > v.capacidad_clientes;
        const volumen = info.paradas.reduce((t, p) => { const cargaLoc = matrizIdx.get(v.deposito + '|' + p.loc)?.carga[d]; for (const k of Object.keys(t)) t[k] += cargaLoc?.[k] || 0; return t; }, cargaVacia());
        return `<td class="rec-cell${exceso ? ' exceso' : ''}" data-dia="${d}" data-locs="${esc(info.paradas.map(p => p.loc).join('|'))}" tabindex="0"
          title="${esc(v.nombre)} · ${DAYNAME[d]}: ${info.total} clientes${v.capacidad_clientes ? ' de ' + v.capacidad_clientes + ' de tope' : ''}${S.V ? ' · ~' + volumenTexto(volumen) : ''}. Tocá para verlo en el mapa.">
          <div class="rec-locs">${[...info.paradas].sort(RutasVista.compararFilasLocalidad).map(p => `<span><i class="sw" style="background:${colorLoc(p.loc)}"></i>${esc(p.loc)}<b>${p.n}</b>${p.compartida ? '<em title="Localidad compartida con otro vehículo el mismo día">⇄</em>' : ''}</span>`).join('')}</div>
          <div class="rec-tot">${info.total} clientes${S.V ? volumenCelda(volumen) : ''}</div></td>`;
      }).join('');
      filas += `<tr><td class="rec-dep">${v.deposito !== dep ? esc(v.deposito) : ''}</td><td class="rec-veh"><i class="sw" style="background:${esc(v.color)}"></i>${esc(v.nombre)}${v.patente ? `<small>${esc(v.patente)}</small>` : ''}</td>${celdas}</tr>`;
      dep = v.deposito;
    }
    const sinCamion = DAYS.map(d => { const l = carga[d].sin_camion;
      return `<td class="${l.length ? 'falta' : 'z'}">${l.map(x => `<span>${esc(x.loc)}<b>${x.n}</b></span>`).join('') || '·'}</td>`; }).join('');
    cuadro = `<div class="tw"><table class="rec-tabla"><thead><tr><th>Depósito</th><th>Vehículo</th>${DAYS.map(d => `<th>${DIASLARGO[d]}</th>`).join('')}</tr></thead>
      <tbody>${filas}</tbody><tfoot><tr><td colspan="2">Localidades con clientes y sin camión</td>${sinCamion}</tr></tfoot></table></div>`;
  }
  // Clientes por día y localidad
  const filasM = matrizLocalidades(base), max = Math.max(1, ...filasM.flatMap(r => DAYS.map(d => r[d])));
  let html = '', suc = '';
  for (const r of filasM) {
    if (r.suc !== suc) { html += `<tr class="suc"><td colspan="${DAYS.length + 3}">Sale de ${esc(r.suc)}</td></tr>`; suc = r.suc; }
    html += `<tr data-loc="${esc(r.loc)}"><td><i class="sw" style="background:${colorLoc(r.loc)}"></i>${esc(r.loc)}</td>${DAYS.map(d => r[d]
      ? `<td class="heat" style="--h:${Math.round(r[d] / max * 100)}%" data-dia="${d}" data-locs="${esc(r.loc)}" tabindex="0" title="${esc(r.loc)} · ${DAYNAME[d]}: ${r[d]} clientes${r.carga[d] ? ' · ~' + volumenTexto(r.carga[d]) : ''}">${r[d]}${S.V && r.carga[d] ? `<small>${volumenCelda(r.carga[d])}</small>` : ''}</td>`
      : '<td class="z">·</td>').join('')}<td><b>${r.total}</b></td><td class="${r.sin ? 'bad' : 'z'}">${r.sin || '·'}</td></tr>`;
  }
  el.innerHTML = `<div class="rec-head"><div><h2>Recorridos por camión</h2><p class="note">${S.suc === 'TODAS' ? 'Todas las sucursales' : esc(S.suc)} · cada celda suma los clientes activos de ese día en las localidades del recorrido. Tocá una celda para verla en el mapa.</p></div>
      <div class="row"><button class="btn" id="recCsv" type="button">Descargar CSV</button><button class="btn primary" id="recVolver" type="button">Volver al mapa</button></div></div>
    ${cuadro}
    ${S.V ? notaPallets : ''}
    <div><h2>Clientes por día y localidad</h2><p class="note">Clientes activos con entrega cada día${S.V ? '; debajo, bultos, HL y pallets estimados según su promedio por compra' : ''}. Un cliente con dos días cuenta en ambos; el total de la semana lo cuenta una vez.</p></div>
    <div class="tw"><table class="rec-matriz"><thead><tr><th>Localidad</th>${DAYS.map(d => `<th>${DIASLARGO[d]}</th>`).join('')}<th>Clientes</th><th title="Sin días asignados">Sin días</th></tr></thead>
      <tbody>${html}</tbody><tfoot><tr><td>Total</td>${DAYS.map(d => `<td>${porDia[d]}</td>`).join('')}<td>${base.length}</td><td>${base.filter(c => !c.d).length}</td></tr></tfoot></table></div>`;
  el.querySelectorAll('[data-dia]').forEach(td => { const ir = () => irARecorrido(td.dataset.dia, td.dataset.locs.split('|'));
    td.onclick = ir; td.onkeydown = e => { if (e.key === 'Enter') ir(); }; });
  $('recVolver').onclick = () => elegirTab('t-loc');
  $('recCsv').onclick = () => descargarCsv(vehs, carga, filasM);
}
let matrizIdx = new Map();
// ---------- revisión de días: análisis a pedido, CSV e informe imprimible ----------
const REV_MOTIVO = {visita:'Cargado = día de visita', fuera:'Factura fuera de su día', aislado:'Distinto a sus vecinos', sindias:'Sin días', frecuencia:'2 días y compra poco'};
const REV = {res:null, dias:90, busy:false, motivo:'', loc:'', limite:150};
async function generarRevision() { await load(); }
const pct = x => x == null ? '—' : Math.round(x * 100) + '%';
const revClientes = () => REV.res.clientes.filter(r => (!REV.motivo || r.motivos.includes(REV.motivo)) && (!REV.loc || r.loc === REV.loc));
function revDiasCelda(f, d) {
  const r = f.reales[d], a = f.asig[d], max = Math.max(1, ...RutasRevision.DAYS.map(x => f.reales[x]));
  const cls = f.sinDias < f.clientes && !a && r >= Math.max(3, .25 * max) ? 'falta' : a >= 5 && r < Math.max(3, .2 * max) ? 'flojo' : '';
  return `<td class="heat rv-d ${cls}" style="--h:${Math.round(r / max * 100)}%" title="${DAYNAME[d]}: ${a} clientes asignados · ~${r.toFixed(1)} compras registradas por semana">${r >= .5 ? Math.round(r) : '·'}<small>${a ? a + ' asig.' : 'sin asig.'}</small></td>`;
}
function renderRev() {
  const el = $('p-rev'), R = REV.res;
  const otraSuc = R && R.suc !== S.suc;
  const head = `<div class="rec-head"><div><h2>Revisión de días de entrega</h2>
      <p class="note">Usa los clientes de la selección del mapa y el período común. Compara días asignados con fechas de comprobantes y vecinos de esa selección; no confirma entregas físicas. ${esc(S.suc === 'TODAS' ? 'Todas las sucursales' : S.suc)}.</p></div>
    <div class="row rv-acc"><div class="seg seg-sm" role="group" aria-label="Período de ventas">${PERIODOS.map(d => `<button type="button" data-rd="${d}" aria-pressed="${REV.dias === d}" ${REV.busy ? 'disabled' : ''}>${d} d</button>`).join('')}</div>
      <button class="btn primary" id="revGen" type="button" ${REV.busy ? 'disabled' : ''}>${REV.busy ? 'Analizando…' : R ? 'Volver a generar' : 'Generar análisis'}</button>
      ${R ? '<button class="btn" id="revCsv" type="button">Descargar CSV</button><button class="btn" id="revInf" type="button">Informe para imprimir</button>' : ''}
      <button class="btn" id="revVolver" type="button">Volver al mapa</button></div></div>`;
  if (!R) {
    el.innerHTML = head + `<div class="empty rec-empty"><b>Todavía no se generó el análisis.</b><p>Elegí el período de ventas y tocá <b>Generar análisis</b>. Se evalúan los clientes activos de la sucursal elegida.</p></div>`;
  } else {
    const s = R.resumen, lista = revClientes(), locs = [...new Set(R.clientes.map(r => r.loc))].sort(RutasVista.compararLocalidades);
    const kp = [['', s.activos, 'clientes activos', ''], ['', pct(s.acierto), `factura en su día (${s.evaluadosAcierto} con 4+ compras)`, ''],
      ['bad', s.sinDias, 'sin días', 'sindias'], ['bad', s.fuera, 'factura fuera de su día', 'fuera'],
      ['bad', s.visita, 'cargado el día de visita, no de entrega', 'visita'], ['warn', s.aislados, 'distinto a sus vecinos', 'aislado'], ['warn', s.frecuencia, '2 días y compra < cada 2 semanas', 'frecuencia']];
    let filas = '', suc = '';
    for (const f of R.localidades) {
      if (f.suc !== suc) { filas += `<tr class="suc"><td colspan="11">Sale de ${esc(f.suc)}</td></tr>`; suc = f.suc; }
      filas += `<tr data-rloc="${esc(f.loc)}" tabindex="0"><td><i class="sw" style="background:${colorLoc(f.loc)}"></i>${esc(f.loc)}</td><td>${f.clientes}</td><td class="${f.sinDias ? 'bad' : 'z'}">${f.sinDias || '·'}</td>
        ${RutasRevision.DAYS.map(d => revDiasCelda(f, d)).join('')}<td class="${f.acierto != null && f.acierto < .6 ? 'warn' : ''}">${pct(f.acierto)}</td>
        <td class="rv-notas">${f.notas.map(n => `<span class="pill ${n.t}" title="${esc(n.d)}">${esc(n.m)}</span>`).join('') || '<span class="z">Sin observaciones</span>'}</td></tr>`;
    }
    const chips = d => d ? `<span class="dlbl">${diasChips(d)}</span>` : '<span class="z">—</span>';
    const filasC = lista.slice(0, REV.limite).map(r => `<tr data-rid="${r.id}" tabindex="0" title="Ver en el mapa con sus vecinos"><td class="mono">${r.id}</td><td class="rv-nom">${esc(r.n)}<small>${esc(r.dom) || ''}</small></td><td>${esc(r.loc)}</td>
      <td>${chips(r.actual)}</td><td>${r.visita ? `<span class="dlbl vis">${r.visita.match(/../g).map(d => `<i>${d}</i>`).join('')}</span>` : '<span class="z">—</span>'}</td><td>${r.sugerido ? chips(r.sugerido) : '<span class="z">—</span>'}</td><td>${chips(r.factura)}</td><td>${chips(r.vecinos)}</td>
      <td class="${r.acierto != null && r.acierto < .5 ? 'bad' : ''}">${pct(r.acierto)}</td><td>${r.compras}</td><td class="rv-mot">${r.motivos.map(m => `<span class="pill">${REV_MOTIVO[m]}</span>`).join('')}</td></tr>`).join('');
    el.innerHTML = head + `
      <p class="status">${otraSuc ? `<b class="warn-t">Generado para ${esc(R.suc === 'TODAS' ? 'todas las sucursales' : R.suc)}: volvé a generar para ${esc(S.suc === 'TODAS' ? 'todas' : S.suc)}.</b> ` : ''}Ventas del ${esc(R.desde)} al ${esc(R.hasta)} · generado ${esc(R.generado.slice(0, 16).replace('T', ' '))}</p>
      ${volumenAnalisisHTML(R)}
      <div class="kpis rv-kpis">${kp.map(([c, n, l, f]) => `<button class="kpi ${c}" ${f ? `data-rm="${f}" aria-pressed="${REV.motivo === f}"` : 'disabled style="cursor:default"'}><b>${n}</b><span>${l}</span></button>`).join('')}</div>
      <div><h2>Por localidad · compras registradas por semana</h2><p class="note">Cada celda: compras por semana en ese día de facturación, y debajo cuántos clientes tienen ese día asignado. No acredita entregas físicas. <span class="rv-ley falta">Rojo</span>: facturación sin clientes asignados. <span class="rv-ley flojo">Rayado</span>: día asignado casi sin compras. Tocá una localidad para filtrar los clientes.</p></div>
      <div class="tw"><table class="rec-matriz rv-loc"><thead><tr><th>Localidad</th><th>Clientes</th><th>Sin días</th>${RutasRevision.DAYS.map(d => `<th>${DIASLARGO[d]}</th>`).join('')}<th title="Promedio de compras en sus días asignados">En su día</th><th>Observaciones</th></tr></thead><tbody>${filas}</tbody></table></div>
      <div class="rv-fil"><h2>Clientes a revisar · ${lista.length}</h2>
        <label>Localidad <select id="revLoc"><option value="">Todas</option>${locs.map(l => `<option ${l === REV.loc ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${REV.motivo ? `<span class="pill">${REV_MOTIVO[REV.motivo]} <a href="#" id="revClrM" aria-label="Quitar filtro">×</a></span>` : ''}</div>
      <p class="note">Sugerido: el patrón que mejor cubre los días en que factura, priorizando los que ya usan sus vecinos y su localidad. Si compra poco, se propone quedarse con el día que más usa. Tocá un cliente para verlo en el mapa con sus vecinos.</p>
      ${lista.length ? `<div class="tw"><table class="rv-cli"><thead><tr><th>Cliente</th><th>Nombre</th><th>Localidad</th><th>Entrega actual</th><th title="Días de visita del vendedor (maestro ERP)">Visita</th><th>Sugerido</th><th>Factura en</th><th>Vecinos</th><th>En su día</th><th>Compras</th><th>Motivo</th></tr></thead><tbody>${filasC}</tbody></table></div>
        ${lista.length > REV.limite ? `<button class="btn" id="revMas" type="button">Mostrar ${Math.min(300, lista.length - REV.limite)} más (quedan ${lista.length - REV.limite})</button>` : ''}`
      : '<p class="empty">No hay clientes para este filtro.</p>'}`;
  }
  el.querySelectorAll('[data-rd]').forEach(b => b.onclick = () => { cambiarPeriodo(+b.dataset.rd); });
  $('revGen').onclick = generarRevision;
  $('revVolver').onclick = () => elegirTab('t-loc');
  if (!R) return;
  $('revCsv').onclick = csvRevision;
  $('revInf').onclick = informeRevision;
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { REV.motivo = REV.motivo === b.dataset.rm ? '' : b.dataset.rm; REV.limite = 150; renderRev(); });
  el.querySelectorAll('tr[data-rloc]').forEach(tr => { const f = () => { REV.loc = REV.loc === tr.dataset.rloc ? '' : tr.dataset.rloc; REV.limite = 150; renderRev(); };
    tr.onclick = f; tr.onkeydown = e => { if (e.key === 'Enter') f(); }; });
  $('revLoc').onchange = e => { REV.loc = e.target.value; REV.limite = 150; renderRev(); };
  const cm = $('revClrM'); if (cm) cm.onclick = e => { e.preventDefault(); REV.motivo = ''; renderRev(); };
  const mas = $('revMas'); if (mas) mas.onclick = () => { REV.limite += 300; renderRev(); };
  el.querySelectorAll('tr[data-rid]').forEach(tr => { const f = () => verClienteRevision(+tr.dataset.rid);
    tr.onclick = f; tr.onkeydown = e => { if (e.key === 'Enter') f(); }; });
}
function verClienteRevision(id) {
  const c = byId.get(id); if (!c) return;
  if (isGeo(c) && !c.far) ponerRef({tipo:'cliente', id:c.id, lat:c.lat, lng:c.lng, label:`#${c.id} ${c.n}`, sub:`${c.dom || 'sin domicilio'} · ${c.loc}`});
  else { toast(`#${c.id} no tiene una ubicación confiable: se busca su domicilio.`); ubicarDireccion(`${c.dom}, ${c.loc}`, c); }
}
function csvRevision() {
  const R = REV.res, q = v => /[;"\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
  const lineas = [['SUCURSAL', 'LOCALIDAD', 'CLIENTE', 'NOMBRE', 'DOMICILIO', 'DIAS_ENTREGA_ACTUALES', 'DIAS_VISITA_VENDEDOR', 'DIAS_ENTREGA_SUGERIDOS', 'FACTURA_EN', 'VECINOS', 'EN_SU_DIA_%', 'COMPRAS', 'COMPRAS_POR_SEMANA', 'MOTIVOS'].join(';')];
  for (const r of revClientes()) lineas.push([r.suc, r.loc, r.id, r.n, r.dom, r.actual, r.visita, r.sugerido, r.factura, r.vecinos, r.acierto == null ? '' : Math.round(r.acierto * 100),
    r.compras, r.compSem.toFixed(2).replace('.', ','), r.motivos.map(m => REV_MOTIVO[m]).join(' / ')].map(q).join(';'));
  lineas.push('', ['SUCURSAL', 'LOCALIDAD', 'CLIENTES', 'SIN_DIAS', ...RutasRevision.DAYS.map(d => 'COMPRAS_SEM_' + d), ...RutasRevision.DAYS.map(d => 'ASIGNADOS_' + d), 'EN_SU_DIA_%', 'SUPERPOSICION_%', 'OBSERVACIONES'].join(';'));
  for (const f of R.localidades) lineas.push([f.suc, f.loc, f.clientes, f.sinDias, ...RutasRevision.DAYS.map(d => f.reales[d].toFixed(1).replace('.', ',')), ...RutasRevision.DAYS.map(d => f.asig[d]),
    f.acierto == null ? '' : Math.round(f.acierto * 100), f.superp ? f.superp.pct : '', f.notas.map(n => n.m + (n.d ? ': ' + n.d : '')).join(' / ')].map(q).join(';'));
  csvVolumenAnalisis(R, lineas, q);
  const blob = new Blob(['﻿' + lineas.join('\r\n')], {type:'text/csv;charset=utf-8'});
  const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(blob), download:`revision_dias_${new Date().toISOString().slice(0, 10)}.csv`});
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function informeRevision() {
  const R = REV.res, s = R.resumen, D = RutasRevision.DAYS;
  const alertas = R.localidades.filter(f => f.notas.length);
  const top = R.clientes.filter(r => r.motivos.some(m => m === 'visita' || m === 'fuera' || m === 'aislado')).slice(0, 80);
  // Días sugeridos por localidad para los clientes sin días (útil para cargar la planilla).
  const sinDias = new Map();
  R.clientes.filter(r => r.motivos.includes('sindias')).forEach(r => { const k = r.suc + ' · ' + r.loc, m = sinDias.get(k) || new Map(); m.set(r.sugerido || 'sin datos', (m.get(r.sugerido || 'sin datos') || 0) + 1); sinDias.set(k, m); });
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Revisión de días de entrega</title><style>
    body{font:12px/1.45 system-ui,sans-serif;color:#1d2421;margin:24px}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:22px 0 6px;text-transform:uppercase;letter-spacing:.05em;color:#5d6862}
    p{margin:4px 0}.m{color:#5d6862}table{border-collapse:collapse;width:100%;margin-top:6px}th,td{border-bottom:1px solid #d5d9d2;padding:4px 5px;text-align:left;vertical-align:top}
    th{font-size:10.5px;text-transform:uppercase;color:#5d6862}.n{text-align:right;font-variant-numeric:tabular-nums}.k{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
    .k div{border:1px solid #d5d9d2;border-radius:6px;padding:8px}.k b{display:block;font-size:20px}.bad{color:#c9362f}.warn{color:#b26b00}.falta{background:#fde2e0}
    @media print{body{margin:10mm}button{display:none}tr{break-inside:avoid}}</style></head><body>
    <button onclick="print()" style="float:right">Imprimir / guardar PDF</button>
    <h1>Revisión de días de entrega</h1><p class="m">${esc(R.suc === 'TODAS' ? 'Todas las sucursales' : R.suc)} · ventas del ${esc(R.desde)} al ${esc(R.hasta)} · generado ${esc(new Date(R.generado).toLocaleString('es-AR'))}</p>
    ${volumenAnalisisHTML(R)}
    <div class="k"><div><b>${s.activos}</b>clientes activos</div><div><b>${pct(s.acierto)}</b>factura en su día asignado (${s.evaluadosAcierto} clientes con 4+ compras)</div><div><b class="bad">${s.sinDias}</b>sin días asignados</div>
      <div><b class="bad">${s.fuera}</b>facturan menos de la mitad en su día</div><div><b class="warn">${s.aislados}</b>con días distintos a todos sus vecinos</div><div><b class="warn">${s.frecuencia}</b>con 2 días que compran menos de una vez cada 2 semanas</div><div><b class="bad">${s.visita}</b>con el día de visita cargado como día de entrega</div></div>
    <h2>Observaciones por localidad</h2>
    ${alertas.length ? `<table><thead><tr><th>Sucursal</th><th>Localidad</th><th class="n">Clientes</th><th>Observación</th></tr></thead><tbody>${alertas.map(f => f.notas.map((n, i) => `<tr>${i ? '<td></td><td></td><td></td>' : `<td>${esc(f.suc)}</td><td><b>${esc(f.loc)}</b></td><td class="n">${f.clientes}</td>`}<td class="${n.t}"><b>${esc(n.m)}</b>${n.d ? ' — ' + esc(n.d) : ''}</td></tr>`).join('')).join('')}</tbody></table>` : '<p>Sin observaciones.</p>'}
    <h2>Compras registradas por semana y clientes asignados</h2>
    <table><thead><tr><th>Sucursal</th><th>Localidad</th>${D.map(d => `<th class="n">${d}</th>`).join('')}<th class="n">En su día</th><th class="n">Zonas superpuestas</th></tr></thead><tbody>
    ${R.localidades.map(f => { const mx = Math.max(...D.map(d => f.reales[d])); return `<tr><td>${esc(f.suc)}</td><td>${esc(f.loc)}</td>${D.map(d => `<td class="n ${f.sinDias < f.clientes && !f.asig[d] && f.reales[d] >= Math.max(3, .25 * mx) ? 'falta' : ''}">${f.reales[d] >= .5 ? Math.round(f.reales[d]) : '·'} <span class="m">/ ${f.asig[d]}</span></td>`).join('')}<td class="n">${pct(f.acierto)}</td><td class="n">${f.superp ? f.superp.pct + '%' : '—'}</td></tr>`; }).join('')}</tbody></table>
    <p class="m">Cada celda: compras por semana según fecha de comprobantes / clientes con ese día asignado. No confirma entregas físicas. En rojo, facturación sin clientes asignados.</p>
    ${sinDias.size ? `<h2>Clientes sin días: días sugeridos según la facturación</h2><table><thead><tr><th>Localidad</th><th>Sugerencia (clientes)</th></tr></thead><tbody>${[...sinDias].sort((a, b) => RutasVista.compararLocalidades(a[0], b[0])).map(([k, m]) => `<tr><td>${esc(k)}</td><td>${[...m].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${esc(p)}: <b>${n}</b>`).join(' · ')}</td></tr>`).join('')}</tbody></table>` : ''}
    <h2>Clientes a revisar (día de visita cargado como entrega, factura fuera de su día o distinto a sus vecinos)${top.length === 80 ? ' · primeros 80' : ''}</h2>
    ${top.length ? `<table><thead><tr><th>Cliente</th><th>Localidad</th><th>Entrega actual</th><th>Visita</th><th>Sugerido</th><th>Factura en</th><th>Vecinos</th><th class="n">En su día</th><th class="n">Compras</th></tr></thead><tbody>${top.map(r => `<tr><td>#${r.id} ${esc(r.n)}</td><td>${esc(r.loc)}</td><td>${r.actual || '—'}</td><td>${r.visita || '—'}</td><td><b>${r.sugerido || '—'}</b></td><td>${r.factura || '—'}</td><td>${r.vecinos || '—'}</td><td class="n">${pct(r.acierto)}</td><td class="n">${r.compras}</td></tr>`).join('')}</tbody></table>` : '<p>Ninguno.</p>'}
    <p class="m" style="margin-top:18px">La fecha de factura se toma como día de entrega. Pedidos extra o urgentes pueden aparecer fuera del día asignado, por eso los porcentajes son una referencia. El listado completo está en el CSV.</p>
    </body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast('El navegador bloqueó la ventana del informe. Permití las ventanas emergentes para este sitio.', true); return; }
  w.document.open(); w.document.write(html); w.document.close();
}
function irARecorrido(dia, locs) {
  if (S.comp) { S.comp = false; S.cdias = []; }
  S.day = dia; S.sel = null; renderCard(); savePrefs(); elegirTab('t-loc'); render();
  setTimeout(() => {
    map.invalidateSize({pan:false});
    const pts = visible().filter(c => locs.includes(c.loc) && isGeo(c) && !c.far);
    if (pts.length) map.fitBounds(pts.map(c => [c.lat, c.lng]), {padding:[50,50], maxZoom:15});
  }, 80);
}
function descargarCsv(vehs, carga, filasM) {
  const DAYS=compActivo()?S.cdias:S.day==='TODOS'?RutasEfectividad.DAYS:[S.day];
  const q = v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const lineas = [['DEPOSITO', 'VEHICULO', ...DAYS.map(d => DIASLARGO[d])].join(';')];
  for (const v of vehs) lineas.push([v.deposito, v.nombre, ...DAYS.map(d => {
    const i = carga[d].vehiculos.find(x => x.id === v.id);
    return i && i.paradas.length ? [...i.paradas].sort(RutasVista.compararFilasLocalidad).map(p => `${p.loc} (${p.n})`).join(' / ') : '-';
  })].map(q).join(';'));
  lineas.push('', ['SUCURSAL', 'LOCALIDAD', ...DAYS.map(d => DIASLARGO[d]), 'CLIENTES', 'SIN DIAS'].join(';'));
  for (const r of filasM) lineas.push([r.suc, r.loc, ...DAYS.map(d => r[d]), r.total, r.sin].map(q).join(';'));
  if (S.V) {
    lineas.push('', ['CARGA ESTIMADA', S.V.desde, S.V.hasta].join(';'));
    lineas.push(['SUCURSAL', 'LOCALIDAD', 'DIA', 'BULTOS', 'HL', 'PALLETS', 'PALLETS PARCIALES'].join(';'));
    for (const r of filasM) for (const d of DAYS) if (r[d]) {
      const v = r.carga[d] || cargaVacia();
      lineas.push([r.suc, r.loc, d, v.bultos.toFixed(2), v.hl.toFixed(2), v.pallets.toFixed(4), v.bultos_sin_bxp ? 'SI' : 'NO'].map(q).join(';'));
    }
  }
  const blob = new Blob(['﻿' + lineas.join('\r\n')], {type:'text/csv;charset=utf-8'});
  const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(blob), download:`recorridos_${new Date().toISOString().slice(0,10)}.csv`});
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- efectividad de visita: visitas del maestro contra días con venta ----------
const EFE = {res:null, dias:90, busy:false, filtro:'', loc:'', ven:'', limite:150};
const EFE_FILTRO = {cero:'Sin ninguna venta', bajo:'Menos de 25%'};
const efeCls = x => x == null ? '' : x >= .6 ? 'ok' : x >= .4 ? 'warn' : 'bad';
const efeBarra = x => x == null ? '—' : `<span class="ef-bar ${efeCls(x)}" style="--p:${Math.round(x * 100)}%"><b>${Math.round(x * 100)}%</b></span>`;
async function generarEfectividad() { await load(); }
const efeClientes = () => EFE.res.clientes.filter(r => (!EFE.loc || r.loc === EFE.loc) && (!EFE.ven || r.ven === EFE.ven)
  && (EFE.filtro !== 'cero' || !r.efectivas) && (EFE.filtro !== 'bajo' || r.pct < .25));
function vendedoresEfectividadHTML(R) {
  return `<section class="ef-vendedores"><h2>Vendedores: visita y entrega posterior</h2>
    <p class="note">Clientes de la selección del mapa y agenda actual del maestro. Clientes únicos por día en una semana habitual, no pedidos confirmados. Sábado → lunes; no contempla feriados. La efectividad mide ciclos completos con alguna venta, incluida BEES: no acredita una visita realizada ni atribuye la venta al vendedor.</p>
    ${(R.vendedores || []).map(v => `<details><summary>${esc(v.suc)} · ${esc(v.ven)} · ${v.cartera} clientes · ${pct(v.pct)} efectividad</summary>
      <p class="note">${v.sinVisita} sin visita válida de lunes a sábado · ${v.clientes} clientes evaluados · ${num(v.efectivas)} de ${num(v.visitas)} ciclos con venta · ${pct(v.bees)} de los días con venta por BEES.</p>
      <div class="tw"><table><thead><tr><th>Visita → entrega</th><th>Clientes a visitar</th><th>Con entrega al día siguiente</th><th>Secuencia a revisar</th><th>Total a entregar de su cartera</th><th>Ciclos con venta / evaluados</th><th>Efectividad</th></tr></thead><tbody>
      ${v.dias.map(d => `<tr><td>${DAYNAME[d.dia]} → ${DAYNAME[d.entrega]}</td><td>${d.programados}</td><td>${d.coinciden}</td><td class="${d.revisar ? 'warn' : ''}">${d.revisar}</td><td>${d.entregas}</td><td>${d.efectivas} / ${d.visitas}</td><td>${pct(d.pct)}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}</section>`;
}
function renderEfe() {
  const el = $('p-efe'), R = EFE.res;
  const head = `<div class="rec-head"><div><h2>Efectividad de visita</h2>
      <p class="note">Venta entre visitas programadas según el maestro (vendedor o BEES). No hay registro de visitas realizadas; se excluyen ciclos incompletos. ${esc(S.suc === 'TODAS' ? 'Todas las sucursales' : S.suc)}.</p></div>
    <div class="row rv-acc"><div class="seg seg-sm" role="group" aria-label="Período">${PERIODOS.map(d => `<button type="button" data-ed="${d}" aria-pressed="${EFE.dias === d}" ${EFE.busy ? 'disabled' : ''}>${d} d</button>`).join('')}</div>
      <button class="btn primary" id="efeGen" type="button" ${EFE.busy ? 'disabled' : ''}>${EFE.busy ? 'Calculando…' : R ? 'Volver a calcular' : 'Calcular efectividad'}</button>
      ${R ? '<button class="btn" id="efeCsv" type="button">Descargar CSV</button><button class="btn" id="efeInf" type="button">Informe para imprimir</button>' : ''}
      <button class="btn" id="efeVolver" type="button">Volver al mapa</button></div></div>`;
  if (!R) {
    el.innerHTML = head + `<div class="empty rec-empty"><b>Todavía no se calculó.</b><p>Se toman las visitas de todas las semanas según los días de visita del maestro (no hay registro de visitas reales) y se cruzan con los días en que el cliente compró.</p></div>`;
  } else {
    const s = R.resumen, lista = efeClientes(), locs = [...new Set(R.clientes.map(r => r.loc))].sort(RutasVista.compararLocalidades), otraSuc = R.suc !== S.suc;
    const kp = [['', s.clientes, 'clientes con visita', ''], ['', num(s.visitas), 'visitas en el período', ''], ['', num(s.efectivas), 'visitas con venta', ''],
      [efeCls(s.pct), pct(s.pct), 'efectividad de visita', ''], ['', pct(s.semPct), 'semanas con compra', ''], ['', pct(s.bees), 'de las ventas por BEES', ''],
      ['bad', s.ceros, 'sin ninguna venta', 'cero'], ['warn', s.bajos, 'con menos de 25%', 'bajo']];
    let filas = '', suc = '';
    for (const l of R.localidades) {
      if (l.suc !== suc) { filas += `<tr class="suc"><td colspan="9">Sale de ${esc(l.suc)}</td></tr>`; suc = l.suc; }
      filas += `<tr data-eloc="${esc(l.loc)}" tabindex="0" class="${EFE.loc === l.loc ? 'sel' : ''}"><td><i class="sw" style="background:${colorLoc(l.loc)}"></i>${esc(l.loc)}</td><td>${l.clientes}</td><td>${num(l.visitas)}</td><td>${num(l.efectivas)}</td>
        <td class="ef-c">${efeBarra(l.pct)}</td><td>${pct(l.semPct)}</td><td>${pct(l.bees)}</td><td class="${l.ceros ? 'bad' : 'z'}">${l.ceros || '·'}</td><td class="${l.bajos ? 'warn' : 'z'}">${l.bajos || '·'}</td></tr>`;
    }
    const chips = d => d ? `<span class="dlbl">${diasChips(d)}</span>` : '<span class="z">—</span>';
    const filasC = lista.slice(0, EFE.limite).map(r => `<tr data-eid="${r.id}" tabindex="0" title="Ver en el mapa"><td class="mono">${r.id}</td><td class="rv-nom">${esc(r.n)}<small>${esc(r.ven)} - ${esc(r.dom) || ''}</small></td><td>${esc(r.loc)}</td>
      <td><span class="dlbl vis">${r.vis.match(/../g).map(d => `<i>${d}</i>`).join('')}</span></td><td>${chips(r.d)}</td><td>${r.visitas}</td><td>${r.efectivas}</td><td class="ef-c">${efeBarra(r.pct)}</td>
      <td>${r.semCompra}/${r.semanas}</td><td>${pct(r.bees)}</td><td>${r.ultima ? esc(r.ultima.slice(5).split('-').reverse().join('/')) : '—'}</td></tr>`).join('');
    el.innerHTML = head + `
      <p class="status">${otraSuc ? `<b class="warn-t">Calculado para ${esc(R.suc === 'TODAS' ? 'todas las sucursales' : R.suc)}: volvé a calcular para ${esc(S.suc === 'TODAS' ? 'todas' : S.suc)}.</b> ` : ''}Ventas del ${esc(R.desde)} al ${esc(R.hasta)} · visitas estimadas con los días de visita del maestro · el último ciclo incompleto no cuenta</p>
      ${volumenAnalisisHTML(R)}
      ${vendedoresEfectividadHTML(R)}
      <div class="kpis rv-kpis">${kp.map(([c, n, l, f]) => `<button class="kpi ${c}" ${f ? `data-ef="${f}" aria-pressed="${EFE.filtro === f}"` : 'disabled style="cursor:default"'}><b>${n}</b><span>${l}</span></button>`).join('')}</div>
      <div><h2>Por día de visita</h2></div>
      <div class="ef-dias">${R.porDia.map(x => `<div class="ef-dia" title="${DAYNAME[x.dia]}: ${num(x.efectivas)} de ${num(x.visitas)} visitas con venta · ${x.clientes} clientes"><span>${DIASLARGO[x.dia]}</span>${efeBarra(x.pct)}<small>${num(x.efectivas)} de ${num(x.visitas)} · ${x.clientes} clientes</small></div>`).join('')}</div>
      <div><h2>Por localidad</h2><p class="note">Efectividad: visitas con venta sobre visitas. Un cliente con dos visitas por semana que compra una vez por semana da 50%: por eso se muestra también el porcentaje de semanas con compra. Tocá una localidad para ver sus clientes.</p></div>
      <div class="tw"><table class="ef-loc"><thead><tr><th>Localidad</th><th>Clientes</th><th>Visitas</th><th>Con venta</th><th>Efectividad</th><th>Semanas con compra</th><th>Por BEES</th><th title="Clientes sin ninguna venta en el período">Sin ventas</th><th title="Clientes con efectividad menor a 25%">&lt; 25%</th></tr></thead><tbody>${filas}</tbody></table></div>
      <div class="rv-fil"><h2>Clientes · ${lista.length}</h2>
        <label>Vendedor <select id="efeVen"><option value="">Todos</option>${[...new Set(R.vendedores.map(v => v.ven))].sort().map(v => `<option ${v === EFE.ven ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label>Localidad <select id="efeLoc"><option value="">Todas</option>${locs.map(l => `<option ${l === EFE.loc ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${EFE.filtro ? `<span class="pill">${EFE_FILTRO[EFE.filtro]} <a href="#" id="efeClr" aria-label="Quitar filtro">×</a></span>` : ''}</div>
      <p class="note">Ordenados de menor a mayor efectividad. Tocá un cliente para verlo en el mapa con sus vecinos.</p>
      ${lista.length ? `<div class="tw"><table class="rv-cli ef-cli"><thead><tr><th>Cliente</th><th>Nombre</th><th>Localidad</th><th>Visita</th><th>Entrega</th><th>Visitas</th><th>Con venta</th><th>Efectividad</th><th>Semanas con compra</th><th>Por BEES</th><th>Última</th></tr></thead><tbody>${filasC}</tbody></table></div>
        ${lista.length > EFE.limite ? `<button class="btn" id="efeMas" type="button">Mostrar ${Math.min(300, lista.length - EFE.limite)} más (quedan ${lista.length - EFE.limite})</button>` : ''}`
      : '<p class="empty">No hay clientes para este filtro.</p>'}`;
  }
  el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { cambiarPeriodo(+b.dataset.ed); });
  $('efeGen').onclick = generarEfectividad;
  $('efeVolver').onclick = () => elegirTab('t-loc');
  if (!R) return;
  $('efeCsv').onclick = csvEfectividad;
  $('efeInf').onclick = informeEfectividad;
  el.querySelectorAll('[data-ef]').forEach(b => b.onclick = () => { EFE.filtro = EFE.filtro === b.dataset.ef ? '' : b.dataset.ef; EFE.limite = 150; renderEfe(); });
  el.querySelectorAll('tr[data-eloc]').forEach(tr => { const f = () => { EFE.loc = EFE.loc === tr.dataset.eloc ? '' : tr.dataset.eloc; EFE.limite = 150; renderEfe(); };
    tr.onclick = f; tr.onkeydown = e => { if (e.key === 'Enter') f(); }; });
  $('efeVen').onchange = e => { EFE.ven = e.target.value; EFE.limite = 150; renderEfe(); };
  $('efeLoc').onchange = e => { EFE.loc = e.target.value; EFE.limite = 150; renderEfe(); };
  const cl = $('efeClr'); if (cl) cl.onclick = e => { e.preventDefault(); EFE.filtro = ''; renderEfe(); };
  const mas = $('efeMas'); if (mas) mas.onclick = () => { EFE.limite += 300; renderEfe(); };
  el.querySelectorAll('tr[data-eid]').forEach(tr => { const f = () => verClienteRevision(+tr.dataset.eid);
    tr.onclick = f; tr.onkeydown = e => { if (e.key === 'Enter') f(); }; });
}
function csvEfectividad() {
  const R = EFE.res, q = v => /[;"\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
  const p = x => x == null ? '' : Math.round(x * 100);
  const lineas = [['SUCURSAL', 'LOCALIDAD', 'CLIENTE', 'NOMBRE', 'DOMICILIO', 'VENDEDOR', 'DIAS_VISITA', 'DIAS_ENTREGA', 'VISITAS', 'VISITAS_CON_VENTA', 'EFECTIVIDAD_%', 'SEMANAS', 'SEMANAS_CON_COMPRA', 'DIAS_CON_VENTA', 'POR_BEES_%', 'ULTIMA_VENTA'].join(';')];
  for (const r of efeClientes()) lineas.push([r.suc, r.loc, r.id, r.n, r.dom, r.ven, r.vis, r.d, r.visitas, r.efectivas, p(r.pct), r.semanas, r.semCompra, r.compras, p(r.bees), r.ultima || ''].map(q).join(';'));
  lineas.push('', ['SUCURSAL', 'LOCALIDAD', 'CLIENTES', 'VISITAS', 'VISITAS_CON_VENTA', 'EFECTIVIDAD_%', 'SEMANAS_CON_COMPRA_%', 'POR_BEES_%', 'SIN_VENTAS', 'MENOS_25%'].join(';'));
  for (const l of R.localidades) lineas.push([l.suc, l.loc, l.clientes, l.visitas, l.efectivas, p(l.pct), p(l.semPct), p(l.bees), l.ceros, l.bajos].map(q).join(';'));
  lineas.push('', ['DIA_VISITA', 'CLIENTES', 'VISITAS', 'VISITAS_CON_VENTA', 'EFECTIVIDAD_%'].join(';'));
  for (const x of R.porDia) lineas.push([DIASLARGO[x.dia], x.clientes, x.visitas, x.efectivas, p(x.pct)].map(q).join(';'));
  lineas.push('', 'SUCURSAL;VENDEDOR;DIA_VISITA;DIA_ENTREGA;CLIENTES_A_VISITAR;COINCIDEN;REVISAR;TOTAL_ENTREGAS_CARTERA;CICLOS;CON_VENTA;EFECTIVIDAD_%');
  for (const v of R.vendedores) for (const d of v.dias) lineas.push([v.suc,v.ven,d.dia,d.entrega,d.programados,d.coinciden,d.revisar,d.entregas,d.visitas,d.efectivas,p(d.pct)].map(q).join(';'));
  csvVolumenAnalisis(R, lineas, q);
  const blob = new Blob(['﻿' + lineas.join('\r\n')], {type:'text/csv;charset=utf-8'});
  const a = Object.assign(document.createElement('a'), {href:URL.createObjectURL(blob), download:`efectividad_visita_${new Date().toISOString().slice(0, 10)}.csv`});
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function informeEfectividad() {
  const R = EFE.res, s = R.resumen;
  const peores = R.clientes.filter(r => r.visitas >= 4).slice(0, 60);
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Efectividad de visita</title><style>
    body{font:12px/1.45 system-ui,sans-serif;color:#1d2421;margin:24px}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:22px 0 6px;text-transform:uppercase;letter-spacing:.05em;color:#5d6862}
    p{margin:4px 0}.m{color:#5d6862}table{border-collapse:collapse;width:100%;margin-top:6px}th,td{border-bottom:1px solid #d5d9d2;padding:4px 5px;text-align:left}
    th{font-size:10.5px;text-transform:uppercase;color:#5d6862}.n{text-align:right;font-variant-numeric:tabular-nums}.k{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}
    .k div{border:1px solid #d5d9d2;border-radius:6px;padding:8px}.k b{display:block;font-size:20px}.ok{color:#2e8b57}.warn{color:#b26b00}.bad{color:#c9362f}
    @media print{body{margin:10mm}button{display:none}tr{break-inside:avoid}}</style></head><body>
    <button onclick="print()" style="float:right">Imprimir / guardar PDF</button>
    <h1>Efectividad de visita</h1><p class="m">${esc(R.suc === 'TODAS' ? 'Todas las sucursales' : R.suc)} · ventas del ${esc(R.desde)} al ${esc(R.hasta)} · generado ${esc(new Date(R.generado).toLocaleString('es-AR'))}</p>
    ${volumenAnalisisHTML(R)}
    ${vendedoresEfectividadHTML(R).replaceAll('<details>', '<details open>')}
    <div class="k"><div><b class="${efeCls(s.pct)}">${pct(s.pct)}</b>efectividad de visita (${num(s.efectivas)} de ${num(s.visitas)} visitas con venta)</div><div><b>${pct(s.semPct)}</b>de las semanas con compra</div>
      <div><b>${pct(s.bees)}</b>de las ventas entraron por BEES</div><div><b>${s.clientes}</b>clientes con visita · <span class="bad">${s.ceros} sin ventas</span> · <span class="warn">${s.bajos} bajo 25%</span></div></div>
    <h2>Por día de visita</h2><table><thead><tr><th>Día</th><th class="n">Clientes</th><th class="n">Visitas</th><th class="n">Con venta</th><th class="n">Efectividad</th></tr></thead><tbody>
    ${R.porDia.map(x => `<tr><td>${DIASLARGO[x.dia]}</td><td class="n">${x.clientes}</td><td class="n">${num(x.visitas)}</td><td class="n">${num(x.efectivas)}</td><td class="n ${efeCls(x.pct)}"><b>${pct(x.pct)}</b></td></tr>`).join('')}</tbody></table>
    <h2>Por localidad</h2><table><thead><tr><th>Sucursal</th><th>Localidad</th><th class="n">Clientes</th><th class="n">Visitas</th><th class="n">Con venta</th><th class="n">Efectividad</th><th class="n">Semanas con compra</th><th class="n">Por BEES</th><th class="n">Sin ventas</th></tr></thead><tbody>
    ${R.localidades.map(l => `<tr><td>${esc(l.suc)}</td><td>${esc(l.loc)}</td><td class="n">${l.clientes}</td><td class="n">${num(l.visitas)}</td><td class="n">${num(l.efectivas)}</td><td class="n ${efeCls(l.pct)}"><b>${pct(l.pct)}</b></td><td class="n">${pct(l.semPct)}</td><td class="n">${pct(l.bees)}</td><td class="n">${l.ceros || '·'}</td></tr>`).join('')}</tbody></table>
    <h2>Clientes con menor efectividad${peores.length === 60 ? ' · primeros 60' : ''}</h2>
    <table><thead><tr><th>Cliente</th><th>Localidad</th><th>Visita</th><th class="n">Visitas</th><th class="n">Con venta</th><th class="n">Efectividad</th><th class="n">Semanas con compra</th><th>Última venta</th></tr></thead><tbody>
    ${peores.map(r => `<tr><td>#${r.id} ${esc(r.n)}</td><td>${esc(r.loc)}</td><td>${r.vis}</td><td class="n">${r.visitas}</td><td class="n">${r.efectivas}</td><td class="n ${efeCls(r.pct)}">${pct(r.pct)}</td><td class="n">${r.semCompra}/${r.semanas}</td><td>${r.ultima || '—'}</td></tr>`).join('')}</tbody></table>
    <p class="m" style="margin-top:18px">No hay registro de visitas reales: se asume que el vendedor visitó todas las semanas en los días de visita del maestro de clientes. Una visita cuenta con venta si hubo una venta (del vendedor o por BEES) después de esa visita y hasta la siguiente. Un cliente con dos visitas por semana que compra una vez por semana da 50%. El listado completo está en el CSV.</p>
    </body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast('El navegador bloqueó la ventana del informe. Permití las ventanas emergentes para este sitio.', true); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

// ---------- ficha de consulta ----------
let card=null;
function select(id,fly){
  S.sel=id;const c=byId.get(id);if(!c)return;
  if(fly&&isGeo(c))map.flyTo([c.lat,c.lng],Math.max(map.getZoom(),15),{duration:.6});
  renderCard();drawPoints(visible());
}
function cerrarCard(){S.sel=null;renderCard();drawPoints(visible())}
function renderCard(){
  if(card)card.remove();card=null;if(!S.sel)return;
  const c=byId.get(S.sel);if(!c)return;
  card=document.createElement('div');card.className='card';card.setAttribute('role','dialog');card.setAttribute('aria-label','Ficha del cliente '+c.id);
  const gm=isGeo(c)?`https://www.google.com/maps?q=${c.lat},${c.lng}`:`https://www.google.com/maps/search/${encodeURIComponent(c.dom+', '+c.loc+', Buenos Aires')}`;
  card.innerHTML=`<button class="x" aria-label="Cerrar ficha (Esc)">×</button>
    <div class="card-head"><span class="mono">#${c.id}</span><span class="loc-chip" style="--c:${colorLoc(c.loc)}">${esc(c.loc)}</span>${c.an?'<span class="pill">Inactivo</span>':''}${c.far?'<span class="pill warn">Ubicación a revisar</span>':''}</div>
    <h3>${esc(c.n)}</h3>
    <div class="drow"><span class="dlab">Entrega</span><div class="dchips" aria-label="Días de entrega">${DAYS.map(d=>`<span class="dchip${c.d.includes(d)?' on':''}" title="${DAYNAME[d]}${(c.df||'').includes(d)?' FLEX':''}">${d}${(c.df||'').includes(d)?' <small>FLEX</small>':''}</span>`).join('')}</div></div>
    <div class="drow"><span class="dlab">Visita</span>${c.vis?`<div class="dchips vis" aria-label="Días de visita del vendedor">${[...DAYS,'DO'].filter(d=>c.vis.includes(d)).map(d=>`<span class="dchip on" title="${DAYNAME[d]||'Domingo'}: visita del vendedor">${d}</span>`).join('')}</div>`:'<span class="z">sin visita en el maestro</span>'}</div>
    <dl class="kv"><dt>Domicilio</dt><dd>${esc(c.dom)||'—'}, ${esc(c.loc)}</dd><dt>Sale de</dt><dd>${esc(c.suc)}</dd><dt>Horario</dt><dd>${esc(c.h)||'—'}</dd>${c.ven?`<dt>Vendedor</dt><dd>${esc(c.ven)}</dd>`:''}<dt>Nota</dt><dd>${esc(c.nota)||'—'}</dd></dl>
    <div class="row"><a class="btn" href="${gm}" target="_blank" rel="noopener">Ver en Google Maps</a><button class="btn" id="history">Historial</button></div><div id="clientHistory" role="status"></div>
    <section id="clientSales" class="pv" aria-live="polite"><p class="status">Consultando compras...</p></section>`;
  $('map').appendChild(card);L.DomEvent.disableClickPropagation(card);L.DomEvent.disableScrollPropagation(card);
  card.querySelector('.x').onclick=cerrarCard;
  cargarVentas(c, card.querySelector('#clientSales'));
  card.querySelector('#history').onclick=async()=>{
    const target=card.querySelector('#clientHistory');target.textContent='Consultando historial...';
    try{const rows=await api('/clientes/'+c.id+'/historial');target.innerHTML=rows.length?rows.map(r=>`<p><strong>${esc(r.campo)}</strong>: ${esc(r.antes??'—')} → ${esc(r.despues??'—')}<br><small>${esc(r.usuario||'Sin usuario')} · ${esc(r.fecha)}</small></p>`).join(''):'Sin cambios registrados.'}catch(e){target.textContent=e.message}
  };
}

async function cargarVentas(c, el) {
  const dias = PERIODOS.includes(S.periodo) ? S.periodo : 60;
  el.innerHTML = '<p class="status"><span class="spinner"></span> Consultando compras...</p>';
  let r;
  try { r = await api(`/clientes/${c.id}/ventas?dias=${dias}`); }
  catch (e) { if (el.isConnected) el.innerHTML = `<p class="status">No se pudieron consultar las compras: ${esc(e.message)}</p>`; return; }
  if (!el.isConnected) return;
  const selector = `<div class="seg seg-sm" role="group" aria-label="Período">${PERIODOS.map(p => `<button type="button" data-p="${p}" aria-pressed="${p===dias}">${p} d</button>`).join('')}</div>`;
  const head = `<div class="pv-head"><h2>Compras y volumen</h2>${selector}</div>`;
  const m = r.metricas;
  if (!m) {
    el.innerHTML = head + `<p class="empty">Sin compras entre el ${esc(r.desde || '—')} y el ${esc(r.hasta || '—')}.</p>`;
  } else {
    const ref = r.referencia, cls = {activo:'ok', riesgo:'warn', inactivo:'bad'}[m.estado] || '';
    const vsRef = ref && ref.drop ? Math.round((m.drop / ref.drop - 1) * 100) : null;
    const tend = m.tend == null ? null : Math.round(m.tend * 100);
    const asig = r.asignados || '', totEnt = Object.values(m.ent).reduce((a, b) => a + b, 0) || 1;
    const dias7 = [...DAYS, ...(m.ent.DO ? ['DO'] : [])];
    const barras = dias7.map(d => { const n = m.ent[d] || 0, pct = Math.round(n / totEnt * 100);
      return `<div class="wd${asig.includes(d)?' asig':''}" title="${n} compras (${pct}%)${asig.includes(d)?' · día asignado':''}"><i style="height:${Math.max(pct, 3)}%"></i><b>${pct}%</b><span>${d}</span></div>`; }).join('');
    const maxB = Math.max(1, ...r.semanas.map(s => s.bultos)), W = r.semanas.length;
    const spark = `<svg class="spark" viewBox="0 0 ${W * 10} 44" preserveAspectRatio="none" role="img" aria-label="Bultos por semana">${r.semanas.map((s, i) =>
      `<rect x="${i * 10 + 1}" y="${44 - Math.max(1, s.bultos / maxB * 42)}" width="8" height="${Math.max(1, s.bultos / maxB * 42)}" rx="1.5"><title>Semana del ${s.desde}: ${num(s.bultos,1)} bultos · ${num(s.hl,2)} HL · ${palletTexto(s)} · ${s.compras} compras</title></rect>`).join('')}</svg>`;
    const kpi = (t, v, sub, k='') => `<div class="pv-kpi ${k}"><span>${t}</span><b>${v}</b>${sub?`<small>${sub}</small>`:''}</div>`;
    el.innerHTML = head + `<p class="status">${esc(r.desde)} al ${esc(r.hasta)} · ventas importadas, sin remitos ni comodatos</p>
      <div class="pv-tags"><span class="pill ${cls}">${ESTADO[m.estado]}</span><span class="pill" title="Clasificación ABC por venta neta">ABC ${esc(m.abc)}</span>${tend!=null?`<span class="pill ${tend<-15?'warn':''}" title="Bultos de la segunda mitad del período contra la primera">${tend>0?'▲':'▼'} ${Math.abs(tend)}%</span>`:''}<span class="pill" title="Compras con al menos un pedido por BEES">BEES ${Math.round(m.bees * 100)}%</span></div>
      <div class="pv-kpis">
        ${kpi('Compras', num(m.compras), m.comprobantes > m.compras ? `${num(m.comprobantes)} comprobantes` : 'un comprobante por día')}
        ${kpi('Frecuencia histórica', m.frec_hist != null ? `cada ${num(m.frec_hist,1)} d` : 'Sin base', m.dias_sin != null ? `última hace ${m.dias_sin} d al cierre` : 'Sin compra registrada', m.estado === 'activo' ? '' : cls)}
        ${kpi('Bultos', num(m.bultos), `${num(m.hl,1)} HL · ${num(m.bultos_sem,1)}/sem`)}
        ${kpi('HL', num(m.hl,2), `${num(m.hl_sem,2)} HL/sem`)}
        ${kpi('Pallets equivalentes', `${num(m.pallets,2)}${m.bultos_sin_bxp ? '*' : ''}`, `${num(m.pallets_sem,2)} pallets/sem`)}
        ${kpi('Volumen por compra', `${num(m.drop_hl,2)} HL`, `${num(m.drop_pallets,2)} pallets${m.bultos_sin_bxp ? '*' : ''}`)}
        ${kpi('Por compra', `${num(m.drop,1)} b`, ref ? `${vsRef>0?'+':''}${vsRef}% vs ${esc(ref.localidad)} (${num(ref.drop,1)})` : `${num(m.drop_hl,2)} HL`)}
        ${kpi('Venta neta', money(m.neto), `ticket ${money(m.ticket)}`)}
        ${kpi('Rechazo', `${num(m.rech_pct * 100, 1)}%`, `${num(m.rech,1)} bultos`, m.rech_pct > .05 ? 'bad' : '')}
      </div>
      ${notaPallets}${m.bultos_sin_bxp ? `<p class="note">${num(m.bultos_sin_bxp,1)} bultos sin BxP.</p>` : ''}
      <h3>Días con compras registradas</h3><div class="wdays">${barras}</div>
      <p class="note">${r.sugerencia ? `${Math.round(r.sugerencia.en_dia * 100)}% de sus compras cae en sus días asignados (${asig || 'sin días'}). Compra más: ${esc(r.sugerencia.dias) || '—'}.` : 'Pocas compras para comparar con los días asignados.'}</p>
      <h3>Bultos por semana</h3>${spark}
      ${r.ultimos.length ? `<h3>Últimas compras</h3><div class="tw"><table><thead><tr><th>Fecha</th><th>Comprob.</th><th>Bultos</th><th>HL</th><th>Pallets</th><th>Neto</th><th>Rech.</th></tr></thead><tbody>${r.ultimos.slice(0, 8).map(u => `<tr title="${esc(u.docs.join(', '))} · ${esc(u.origen)}${u.motivo ? ' · ' + esc(u.motivo) : ''}"><td>${esc(u.fecha.slice(5).split('-').reverse().join('/'))}</td><td>${u.comprobantes > 1 ? `${u.comprobantes} · ` : ''}${esc(u.tipo)}</td><td>${num(u.bultos,1)}</td><td>${num(u.hl,2)}</td><td>${num(u.pallets,2)}${u.bultos_sin_bxp ? '*' : ''}</td><td>${money(u.neto)}</td><td class="${u.rech ? 'bad' : 'z'}">${u.rech ? num(u.rech,1) : '·'}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${r.articulos.length ? `<h3>Más comprado</h3><ol class="arts">${r.articulos.slice(0, 6).map(a => `<li><span>${esc(a.articulo)}</span><b>${volumenTexto(a)}</b></li>`).join('')}</ol>` : ''}
      ${Object.keys(m.motivos || {}).length ? `<p class="note">Motivos de rechazo: ${Object.entries(m.motivos).map(([k, n]) => `${esc(k)} (${n})`).join(', ')}</p>` : ''}`;
  }
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { cambiarPeriodo(+b.dataset.p); });
}

// ---------- controles ----------
function setDay(v, multi){
  if(v==='TODOS'){S.comp=false;S.cdias=[];}
  if (multi && v !== 'TODOS' && !S.comp) { S.comp = true; S.cdias = S.day !== 'TODOS' ? [S.day] : []; }
  if (S.comp) {
    S.cdias = v === 'TODOS' ? [] : S.cdias.includes(v) ? S.cdias.filter(d => d !== v) : DAYS.filter(d => S.cdias.includes(d) || d === v);
    S.day = 'TODOS';
  } else S.day = v;
  S.sel=null; renderCard(); savePrefs(); if(S.D){render();centrarSeleccion()}
}
function setComparar(v){
  if (v === S.comp) return;
  if (v) { S.cdias = S.day !== 'TODOS' ? [S.day] : []; S.day = 'TODOS'; }
  else { S.day = S.cdias.length === 1 ? S.cdias[0] : 'TODOS'; S.cdias = []; }
  S.comp = v; S.sel=null; renderCard(); savePrefs(); if(S.D){render();centrarSeleccion()}
}
$('compBtn').onclick = () => setComparar(!S.comp);
function seg(el, opts, key, label) {
  el.innerHTML = (label ? `<span class="seg-lbl" aria-hidden="true">${esc(label)}</span>` : '') + opts.map(([v,l,n,t]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${S[key]===v}"${t?` title="${esc(t)}"`:''}><span>${esc(l)}</span>${n!=null?`<small>${n}</small>`:''}</button>`).join('');
  el.querySelectorAll('button').forEach(b => b.onclick = e => {
    if (key === 'day') return setDay(b.dataset.v, true);
    S[key] = b.dataset.v; S.sel=null; renderCard(); savePrefs(); if(S.D){render(); if(key==='suc')centrarSeleccion()}
  });
}
function cambiarPeriodo(dias) {
  S.periodo=dias; savePrefs(); load();
}
let analisisScope='', revisionCache=null, efectividadCache=null;
function sincronizarAnalisis(clientes) {
  const key=JSON.stringify([S.suc,S.day,S.cdias,S.periodo,clientes.map(c=>c.id)]);
  if(key!==analisisScope){REV.loc='';REV.motivo='';EFE.loc='';EFE.ven='';EFE.filtro='';analisisScope=key;}
  REV.dias=EFE.dias=S.periodo;
  if(revisionCache?.key!==key||revisionCache?.ventas!==S.V||revisionCache?.datos!==S.D){
    REV.res=null;revisionCache=null;
  }
  if(!$('p-rev').hidden && !revisionCache){
    REV.res=S.V?.comprobantes?RutasRevision.analizar(clientes,S.V,{suc:S.suc}):null;
    if(REV.res)agregarVolumenAnalisis(REV.res,S.V,clientes.filter(c=>!c.an));
    revisionCache={key,ventas:S.V,datos:S.D};
  }
  if(efectividadCache?.key!==key||efectividadCache?.fechas!==fechasResumen||efectividadCache?.ventas!==S.V||efectividadCache?.datos!==S.D){
    EFE.res=null;efectividadCache=null;
  }
  if(!$('p-efe').hidden && !efectividadCache){
    EFE.res=fechasResumen?RutasEfectividad.analizar(clientes,fechasResumen,{suc:S.suc}):null;
    if(EFE.res && S.V){const ids=new Set(EFE.res.clientes.map(c=>c.id));agregarVolumenAnalisis(EFE.res,S.V,clientes.filter(c=>ids.has(c.id)));}
    efectividadCache={key,fechas:fechasResumen,ventas:S.V,datos:S.D};
  }
}
function renderDaySummary(clientes) {
  const dias=compActivo()?S.cdias:S.day==='TODOS'?DAYS:[S.day];
  const r=RutasVista.indicadores(clientes,dias,S.V,resumenEfectividad);
  const alertas=RutasVista.alertas(clientes,S.D.plan,dias);
  const cards=[
    [num(r.clientes),'Clientes',`${num(r.activos)} activos; incluye clientes sin coordenadas`],
    [num(r.promedio,1),'Promedio / día','Clientes activos asignados a los días seleccionados / cantidad de días seleccionados. No es un promedio histórico.'],
    [r.compradores===null?'—':num(r.compradores),'Con compra','Clientes activos de la selección con compras en el período'],
    [r.efectividad===null?(resumenCargando?'…':'—'):num(r.efectividad*100,1)+'%','Efectividad de visita',`${r.efectivos} de ${r.ciclos} ciclos completos con venta de los clientes activos seleccionados; usa todos sus días de visita. Incluye BEES, no acredita visitas realizadas.`],
    [r.carga===null?'—':'~'+num(r.carga,1),'Bultos estimados','Suma del promedio por compra de cada cliente activo seleccionado; no son pedidos confirmados.']
  ];
  const expanded=$('daySummary').querySelector('details')?.open;
  const label=compActivo()?S.cdias.map(d=>DAYSHORT[d]).join(' + '):S.day==='TODOS'?'Semana completa':DAYNAME[S.day];
  const fecha=s=>s.split('-').reverse().join('/');
  const notes=[`${num(r.activos)} activos`, 'Promedio de la selección', S.V?'En el período':'Sin datos de ventas',r.ciclos?`${num(r.efectivos)} / ${num(r.ciclos)} ciclos`:resumenCargando?'Calculando…':'Sin ciclos completos','Por compra · orientativo'];
  $('daySummary').innerHTML=`<div class="day-summary-heading"><span><b>${esc(label)}</b><span class="day-scope">${esc(S.suc==='TODAS'?'Todas las sucursales':S.suc)}</span></span><span class="day-period">${S.V?`${fecha(S.V.desde)} — ${fecha(S.V.hasta)}`:'Ventas no disponibles'}</span></div><div class="day-cards">`+
    cards.map(([valor,label,help],i)=>`<div class="day-stat${i===0?' primary-stat':''}" title="${esc(help)}"><span>${label}</span><strong>${valor}</strong><small>${esc(notes[i])}</small></div>`).join('')+`</div>`+
    `<details class="day-method" ${expanded?'open':''}><summary>Cómo se calculan estos indicadores</summary><div class="day-method-body"><p>${resumenEfectividad?`Efectividad: ${fecha(resumenEfectividad.desde)} al ${fecha(resumenEfectividad.hasta)}.`:resumenCargando?'Calculando efectividad…':'Efectividad no disponible: sin datos o ciclos completos.'}</p>${cards.map(([,label,help])=>`<p><b>${label}:</b> ${esc(help)}</p>`).join('')}</div></details>`;
  $('daySummary').insertAdjacentHTML('beforeend',`<div class="day-sync"><label>Período <select id="summaryPeriod">${PERIODOS.map(d=>`<option value="${d}" ${d===S.periodo?'selected':''}>${d} días</option>`).join('')}</select></label><span role="status">${errorActualizacion?'Error al actualizar; se conservan los datos anteriores.':`Consulta: ${ultimaActualizacion?.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})||'...'} / automática cada minuto`}</span></div><div class="day-alerts"><span>${alertas.sinDias} sin días</span><span>${alertas.sinGeo} sin ubicación</span><span>${alertas.sinCamion} sin cobertura de camión</span></div>`);
  const summary=$('daySummary'), footer=document.createElement('div');
  footer.className='day-footer';
  footer.append(summary.querySelector('.day-sync'),summary.querySelector('.day-alerts'),summary.querySelector('.day-method'));
  summary.append(footer);
  // Keep the period visible without repeating the active branch and day filters.
  const heading=summary.querySelector('.day-summary-heading');
  const dates=heading.querySelector('.day-period');
  footer.insertBefore(dates,footer.querySelector('.day-method'));
  heading.remove();
  const scopeVehicles=S.D.plan.vehiculos.filter(v=>S.suc==='TODAS'||v.deposito===S.suc);
  const alertBox=summary.querySelector('.day-alerts');
  alertBox.innerHTML=[alertas.sinDias?`${alertas.sinDias} sin días`:'',alertas.sinGeo?`${alertas.sinGeo} sin ubicación`:'',
    scopeVehicles.length?(alertas.sinCamion?`${alertas.sinCamion} sin cobertura`:''):'Sin recorridos cargados'].filter(Boolean).map(t=>`<span>${t}</span>`).join('');
  const sync=summary.querySelector('.day-sync [role="status"]');
  sync.title=sync.textContent;sync.textContent=errorActualizacion?'No actualizado':'Auto · 1 min';
  summary.querySelector('.day-method summary').textContent='Ver detalle';
  $('summaryPeriod').onchange=e=>cambiarPeriodo(+e.target.value);

}
function render() {
  const sucs = [...new Set(S.D.plan.depositos.map(d => d.nombre))];
  if(S.D.clientes.some(c=>c.suc==='SIN ASIGNAR'))sucs.push('SIN ASIGNAR');
  if(S.suc!=='TODAS'&&!sucs.includes(S.suc))S.suc='TODAS';
  seg($('sucSeg'), [['TODAS','Todas'], ...sucs.map(s => [s, s.charAt(0)+s.slice(1).toLowerCase()])], 'suc', 'Suc.');
  const base = RutasVista.filtrar(S.D.clientes, {suc:S.suc, day:'TODOS', q:S.q}, c => !c.an);
  seg($('daySeg'), [['TODOS','Semana',null,'Toda la semana (tecla 0)'], ...DAYS.map((d,i) => [d, DAYSHORT[d], base.filter(c=>c.d.includes(d)).length, `${DAYNAME[d]} · clientes activos (tecla ${i+1})`])], 'day');
  seg($('verSeg'), Object.entries(VER).map(([k,l]) => [k,l]), 'ver', 'Color');
  if (S.comp) $('daySeg').querySelectorAll('button').forEach(b => {
    const d = b.dataset.v; b.setAttribute('aria-pressed', d === 'TODOS' ? S.cdias.length === 0 : S.cdias.includes(d));
    if (d !== 'TODOS' && S.cdias.includes(d)) b.style.setProperty('--dc', DAY_COL[d]);
  });
  $('daySeg').classList.toggle('comparando', S.comp);
  $('compBtn').setAttribute('aria-pressed', S.comp);
  $('verSeg').classList.toggle('apagado', compActivo());
  const v = visible(); sincronizarAnalisis(v); renderDaySummary(v); viewData=RutasVista.resumir(v,S.D.plan,S.suc); drawPoints(v);
  renderLoc(); renderDia(); renderPen(); renderExp(); renderVen(); renderTop(); renderRec(); renderRev(); renderEfe(); prioridades.render(); renderCer(); renderLegend(v); renderTools();
  if (S.sel) { const c = byId.get(S.sel); if (c && !card) renderCard(); }
  const geo = v.filter(isGeo).length, nloc = new Set(v.filter(c=>!c.an).map(c=>c.loc)).size;
  $('sub').textContent = `${compActivo()?'Comparando '+S.cdias.map(d=>DAYSHORT[d]).join(' + ')+' · ':S.day!=='TODOS'?DAYNAME[S.day]+' · ':''}${v.length} clientes en ${nloc} localidades · ${geo} en el mapa${v.length-geo?` · ${v.length-geo} sin coordenadas`:''}`;
}
function elegirTab(id) {
  $('panelSection').value=id;
  document.querySelectorAll('.tab').forEach(x => x.setAttribute('aria-selected', x.id === id));
  ['cer','loc','dia','pen','rec','pri','rev','efe','ven','top','exp'].forEach(k => $('p-'+k).hidden = ('t-'+k) !== id);
  if(S.D){sincronizarAnalisis(visible());if(id==='t-rev')renderRev();if(id==='t-efe')renderEfe();}
  prioridades.render();
  const ancho = ['t-rec', 't-pri', 't-rev', 't-efe'].includes(id), antes = $('main').classList.contains('ancho');
  $('main').classList.toggle('ancho', ancho);
  if (antes && !ancho) setTimeout(() => map.invalidateSize({pan:false}), 60);
}
$('panelSection').onchange=e=>elegirTab(e.target.value);
document.querySelectorAll('.tab').forEach(t => t.onclick = () => elegirTab(t.id));
// ---------- punto de referencia: clientes cercanos a un cliente, una dirección o un punto del mapa ----------
const diasChips = (d, flex = '') => d ? DAYS.filter(x => d.includes(x)).map(x => `<i style="background:${DAY_COL[x]}">${x}${flex.includes(x)?' FLEX':''}</i>`).join('') : '<i class="sd">sin días</i>';
const metros = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${num(m / 1000, 1)} km`;
// Clientes activos y bien ubicados dentro del radio, sin importar sucursal, día ni filtros.
function cercanos() {
  if (!S.ref || !S.D) return [];
  const p = L.latLng(S.ref.lat, S.ref.lng);
  return S.D.clientes.filter(c => isGeo(c) && !c.far && !c.an && c.id !== S.ref.id)
    .map(c => ({c, m:p.distanceTo([c.lat, c.lng])})).filter(x => x.m <= S.radio).sort((a, b) => a.m - b.m);
}
const PIN_SVG = col => `<svg width="30" height="42" viewBox="0 0 30 42" aria-hidden="true"><path d="M15 40.5S2.5 24.6 2.5 15a12.5 12.5 0 0 1 25 0c0 9.6-12.5 25.5-12.5 25.5z" fill="${col}" stroke="#fff" stroke-width="2.5"/><circle cx="15" cy="15" r="5" fill="#fff"/></svg>`;
function drawRef() {
  refLayer.clearLayers();
  if (!S.ref || !S.D) return;
  const ll = [S.ref.lat, S.ref.lng];
  refLayer.addLayer(L.circle(ll, {pane:'zonas', radius:S.radio, color:tok('--ink'), weight:1.5, opacity:.8, dashArray:'3 6', fillColor:tok('--ink'), fillOpacity:.04, interactive:false}));
  // Con zoom de barrio, cada cliente cercano muestra sus días debajo del alfiler.
  if (map.getZoom() >= 14) {
    const cs = cercanos().slice(0, 150).map(x => x.c), rc = S.ref.id && byId.get(S.ref.id);
    if (rc && isGeo(rc)) cs.push(rc);
    cs.forEach(c => refLayer.addLayer(L.marker([c.lat, c.lng], {interactive:false, keyboard:false,
      icon:L.divIcon({className:'dlbl-wrap', iconSize:null, html:`<span class="dlbl">${diasChips(c.d, c.df)}</span>`})})));
  }
  const fijo = S.ref.tipo === 'cliente';
  const m = L.marker(ll, {draggable:!fijo, keyboard:false, zIndexOffset:1000, title:fijo ? S.ref.label : 'Arrastrá para ajustar la ubicación',
    icon:L.divIcon({className:'ref-wrap', iconSize:[30, 42], iconAnchor:[15, 41], html:`<span class="ref-pulso"></span>${PIN_SVG(fijo ? tok('--accent') : tok('--bad'))}`})});
  m.on('dragend', () => { const p = m.getLatLng(); S.ref = {...S.ref, lat:p.lat, lng:p.lng, exacta:true, ajustada:true}; render(); });
  refLayer.addLayer(m);
}
function encuadrarRef() {
  if (S.ref) map.flyToBounds(L.latLng(S.ref.lat, S.ref.lng).toBounds(S.radio * 2.2), {padding:[30, 30], maxZoom:17, duration:.6});
}
function ponerRef(r) {
  S.ref = r; S.flt = null;
  if (r.id) S.sel = r.id;
  if (!S.panel) setPanel(true);
  render(); renderCard(); elegirTab('t-cer');
  setTimeout(() => { map.invalidateSize({pan:false}); encuadrarRef(); }, 80);
}
function quitarRef(silencioso) {
  if (!S.ref) return;
  if (S.ref.id && S.sel === S.ref.id) { S.sel = null; renderCard(); }
  S.ref = null;
  if (!silencioso) { $('q').value = ''; render(); }
}
function renderCer() {
  const tab = $('t-cer'), el = $('p-cer');
  tab.hidden = !S.ref;
  if (!S.ref) { el.innerHTML = ''; if (tab.getAttribute('aria-selected') === 'true') elegirTab('t-loc'); return; }
  const r = S.ref, cs = cercanos(), n = cs.length, rc = r.id && byId.get(r.id);
  const porDia = DAYS.map(d => [d, cs.filter(x => x.c.d.includes(d)).length]), max = Math.max(1, ...porDia.map(x => x[1]));
  const top = [...porDia].sort((a, b) => b[1] - a[1])[0];
  const combos = new Map(); cs.forEach(({c}) => combos.set(c.d || '', (combos.get(c.d || '') || 0) + 1));
  el.innerHTML = `
    <div class="cer-head"><div><h2>${{cliente:'Cerca del cliente', dir:'Cerca de la dirección', punto:'Cerca del punto marcado'}[r.tipo]}</h2>
      <b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</div>
      <button class="btn" id="cerX" type="button" title="Quitar el punto de referencia (Esc)">Quitar</button></div>
    ${rc ? `<p class="cer-propio">Días del cliente <span class="dlbl">${diasChips(rc.d, rc.df)}</span></p>` : ''}
    ${r.tipo === 'dir' && !r.exacta ? '<p class="cer-aviso">El mapa no tiene esa altura exacta: el marcador quedó sobre la calle o la localidad. Arrastralo hasta el lugar correcto.</p>'
      : r.tipo !== 'cliente' && !r.ajustada ? '<p class="note">Si la ubicación no es exacta, arrastrá el marcador rojo.</p>' : ''}
    <div class="cer-radio"><span>Radio</span><div class="seg seg-sm" role="group" aria-label="Radio alrededor del punto">${RADIOS.map(m => `<button type="button" data-r="${m}" aria-pressed="${m === S.radio}">${metros(m)}</button>`).join('')}</div></div>
    <h2>${n} clientes activos a menos de ${metros(S.radio)}</h2>
    ${n ? `<div class="cer-dias">${porDia.map(([d, k]) => `<div class="cd${k ? '' : ' z'}" title="${DAYNAME[d]}: ${k} de ${n} clientes cercanos"><i style="height:${k ? Math.max(k / max * 100, 6) : 0}%;background:${DAY_COL[d]}"></i><b>${k || '·'}</b><span>${d}</span></div>`).join('')}</div>
      <p class="note">${top[1] ? `El día con más clientes en la zona es el <b>${DAYNAME[top[0]].toLowerCase()}</b> (${top[1]} de ${n}). ` : ''}Combinaciones: ${[...combos].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k || 'sin días'} <b>${v}</b>`).join(' · ')}</p>
      <div class="list">${cs.map(({c, m}) => `<div class="item" data-id="${c.id}" tabindex="0"><span class="id">${c.id}</span><span class="nm">${esc(c.n)}</span><span class="pill">${metros(m)}</span><span class="sub"><span class="dlbl">${diasChips(c.d, c.df)}</span>${esc(c.dom) || 'sin domicilio'} · ${esc(c.loc)} · sale de ${esc(c.suc)}</span></div>`).join('')}</div>`
    : `<p class="empty">No hay clientes activos geolocalizados a menos de ${metros(S.radio)}. Probá un radio mayor.</p>`}
    ${r.otras?.length ? `<div class="cer-otras"><h2>¿No era acá? Otras coincidencias</h2>${r.otras.map((o, i) => `<button type="button" class="btn" data-o="${i}">${esc(o.nombre)}</button>`).join('')}</div>` : ''}`;
  $('cerX').onclick = () => quitarRef();
  el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { S.radio = +b.dataset.r; savePrefs(); render(); encuadrarRef(); });
  el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const o = r.otras[+b.dataset.o], otras = r.otras.filter(x => x !== o).concat({lat:r.lat, lng:r.lng, nombre:r.sub, exacta:r.exacta});
    ponerRef({...r, lat:o.lat, lng:o.lng, sub:o.nombre, exacta:o.exacta, ajustada:false, otras});
  });
  bindItems(el);
}
map.on('contextmenu', e => {
  if (!S.D) return;
  ponerRef({tipo:'punto', lat:e.latlng.lat, lng:e.latlng.lng, label:'Punto marcado en el mapa', sub:`${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`, exacta:true});
});

// Direcciones: OpenStreetMap (Nominatim), primero dentro de la zona donde hay clientes.
function normalizarDireccion(t) {
  if (t.includes(',')) return t;
  // "Rivadavia 450 Dolores" -> "Rivadavia 450, Dolores" si termina en una localidad conocida.
  const T = t.toUpperCase(), locs = [...new Set(S.D.clientes.map(c => c.loc).filter(Boolean))].sort((a, b) => b.length - a.length);
  const l = locs.find(x => T.endsWith(' ' + x.toUpperCase()));
  return l ? `${t.slice(0, t.length - l.length).trim()}, ${l}` : t;
}
async function nominatim(q, caja) {
  const p = new URLSearchParams({format:'jsonv2', q, countrycodes:'ar', limit:'5', 'accept-language':'es'});
  if (caja) { p.set('viewbox', [caja.getWest(), caja.getNorth(), caja.getEast(), caja.getSouth()].join(',')); p.set('bounded', '1'); }
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + p);
  if (!r.ok) throw new Error('el servicio de mapas respondió ' + r.status);
  return r.json();
}
async function ubicarDireccion(txt, cliente) {
  const q = normalizarDireccion(txt.trim()), pts = S.D.clientes.filter(c => isGeo(c) && !c.far);
  const caja = pts.length ? L.latLngBounds(pts.map(c => [c.lat, c.lng])).pad(.15) : null;
  toast(`Buscando «${q}»…`);
  let res;
  try {
    res = caja ? await nominatim(q, caja) : [];
    if (!res.length) res = await nominatim(q + ', Buenos Aires');
  } catch (e) { toast('No se pudo buscar la dirección: ' + e.message, true); return; }
  if (!res.length) { toast(`No se encontró «${q}». Probá «Calle 123, Localidad» o hacé clic derecho en el mapa sobre el lugar.`, true); return; }
  const exacta = x => ['house', 'building'].includes(x.addresstype) || x.type === 'house';
  const [r, ...otras] = res;
  ponerRef({tipo:'dir', id:cliente?.id, lat:+r.lat, lng:+r.lon, label:cliente ? `#${cliente.id} ${cliente.n}` : q, sub:r.display_name, exacta:exacta(r),
    otras:otras.map(o => ({lat:+o.lat, lng:+o.lon, nombre:o.display_name, exacta:exacta(o)}))});
}

// ---------- buscador ----------
const qIn = $('q'), qDrop = $('qDrop');
let qOpts = [], qIdx = 0;
function opcionesBusqueda(txt) {
  const t = txt.trim();
  if (!t || !S.D) return [];
  const peso = c => String(c.id) === t ? 0 : String(c.id).startsWith(t) ? 1 : 2;
  const hits = RutasVista.filtrar(S.D.clientes, {q:t}).sort((a, b) => peso(a) - peso(b) || !!a.an - !!b.an || String(a.n ?? '').localeCompare(String(b.n ?? '')));
  const ops = hits.slice(0, 8).map(c => ({k:'cli', c}));
  if (!/^\d+$/.test(t) && t.length >= 3) ops.push({k:'dir', t});
  if (hits.length > 1) ops.push({k:'flt', t, n:hits.length});
  return ops;
}
function abrirDrop(ops) {
  qOpts = ops;
  qDrop.hidden = !ops.length; qIn.setAttribute('aria-expanded', ops.length > 0);
  qDrop.innerHTML = ops.map((o, i) => {
    const a = `role="option" id="qo${i}" data-i="${i}"`;
    if (o.k === 'cli') { const c = o.c;
      return `<button type="button" class="qopt" ${a}><span class="id">${c.id}</span><span class="nm">${esc(c.n)}${c.an ? ' <em>· inactivo</em>' : ''}<small>${esc(c.dom) || 'sin domicilio'} · ${esc(c.loc)}${isGeo(c) ? '' : ' · sin coordenadas'}</small></span><span class="dlbl">${diasChips(c.d, c.df)}</span></button>`; }
    if (o.k === 'dir') return `<button type="button" class="qopt" ${a}><span class="ico" aria-hidden="true">⌖</span><span class="nm">Ubicar la dirección «${esc(o.t)}»<small>Marca el lugar y muestra los días de entrega de los clientes cercanos</small></span></button>`;
    return `<button type="button" class="qopt" ${a}><span class="ico" aria-hidden="true">≡</span><span class="nm">Filtrar los ${o.n} clientes que contienen «${esc(o.t)}»<small>Oculta el resto de los clientes</small></span></button>`;
  }).join('');
  qDrop.querySelectorAll('.qopt').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => elegirOpcion(qOpts[+b.dataset.i]); });
  marcarOpcion(0);
}
function marcarOpcion(i) {
  qIdx = i;
  qDrop.querySelectorAll('.qopt').forEach((b, j) => b.setAttribute('aria-selected', j === i));
  const b = $('qo' + i);
  if (b) { b.scrollIntoView({block:'nearest'}); qIn.setAttribute('aria-activedescendant', b.id); } else qIn.removeAttribute('aria-activedescendant');
}
function cerrarDrop() { qDrop.hidden = true; qIn.setAttribute('aria-expanded', false); qIn.removeAttribute('aria-activedescendant'); }
function elegirOpcion(o) {
  if (!o) return;
  cerrarDrop();
  if (o.k === 'flt') {
    S.q = o.t; quitarRef(true); render();
    const v = visible().filter(isGeo);
    if (v.length) map.fitBounds(v.map(c => [c.lat, c.lng]), {padding:[50, 50], maxZoom:15});
    return;
  }
  S.q = '';
  if (o.k === 'dir') return ubicarDireccion(o.t);
  const c = o.c;
  if (isGeo(c) && !c.far) return ponerRef({tipo:'cliente', id:c.id, lat:c.lat, lng:c.lng, label:`#${c.id} ${c.n}`, sub:`${c.dom || 'sin domicilio'} · ${c.loc}`});
  toast(`#${c.id} no tiene una ubicación confiable: se busca su domicilio.`);
  ubicarDireccion(`${c.dom}, ${c.loc}`, c);
}
qIn.addEventListener('input', () => {
  if (qIn.value.trim()) return abrirDrop(opcionesBusqueda(qIn.value));
  // Buscador vacío: vuelve a la vista normal (sin filtro, sin punto de referencia ni ficha).
  cerrarDrop();
  if (!S.q && !S.ref) return;
  S.q = ''; S.ref = null; S.sel = null; renderCard();
  if (S.D) render();
});
qIn.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (qDrop.hidden) abrirDrop(opcionesBusqueda(qIn.value));
    else if (qOpts.length) marcarOpcion((qIdx + (e.key === 'ArrowDown' ? 1 : -1) + qOpts.length) % qOpts.length);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    elegirOpcion(qDrop.hidden ? opcionesBusqueda(qIn.value)[0] : qOpts[qIdx]);
  } else if (e.key === 'Escape' && !qDrop.hidden) { e.stopPropagation(); cerrarDrop(); }
});
qIn.addEventListener('focus', () => { if (qIn.value.trim()) abrirDrop(opcionesBusqueda(qIn.value)); });
qIn.addEventListener('blur', () => setTimeout(cerrarDrop, 150));

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input,select,textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
  if (e.key === '/') { e.preventDefault(); if(!S.panel)setPanel(true); $('q').focus(); return; }
  if (e.key === 'p' || e.key === 'P') { setPanel(!S.panel); return; }
  if (e.key === 'Escape' && S.sel) { cerrarCard(); return; }
  if (e.key === 'Escape' && S.ref) { quitarRef(); return; }
  const i = '0123456'.indexOf(e.key);
  if (i >= 0 && e.key.length === 1 && S.D) setDay(i ? DAYS[i-1] : 'TODOS', true);
});

// Tema claro / oscuro: los puntos toman colores del tema al dibujarse, así que se redibujan.
new MutationObserver(() => { if (S.D) drawPoints(visible()); })
  .observe(document.documentElement, {attributes:true, attributeFilter:['data-theme']});

let resumenEfectividad=null, fechasResumen=null, resumenCargando=false, ultimaActualizacion=null, errorActualizacion=false;
let loadRequest=0, loadBusy=false;
async function load(silencioso=false) {
  const request=++loadRequest; loadBusy=true;
  if(!silencioso)loading.hidden=false;
  try {
    const params=new URLSearchParams({activos:$('activeClients').value,dias_asignados:$('assignedDays').value});
    const [data, ventas] = await Promise.all([api('/datos?'+params), api(`/ventas/comportamiento?dias=${S.periodo}`).catch(() => null)]);
    if(request!==loadRequest)return;
    const datosCambiaron=JSON.stringify(S.D)!==JSON.stringify(data);
    const nuevasVentas=ventas && ventas.desde ? ventas : null;
    const ventasCambiaron=JSON.stringify(S.V)!==JSON.stringify(nuevasVentas);
    if(datosCambiaron)S.D=data;
    if(ventasCambiaron)S.V=nuevasVentas;
    resumenEfectividad=null; fechasResumen=null; resumenCargando=true;
    ultimaActualizacion=new Date(); errorActualizacion=false;
    api(`/ventas/fechas?dias=${S.periodo}`).then(f=>{
      if(request!==loadRequest)return;
      if(f.desde && f.hasta){fechasResumen=f;resumenEfectividad=RutasEfectividad.analizar(data.clientes,f);}
    }).catch(()=>{}).finally(()=>{
      if(request!==loadRequest)return;
      resumenCargando=false; render();
    });
    if(datosCambiaron||ventasCambiaron)prioridades.invalidar();
    VOL_Q = [];
    if (S.V) { const vs = Object.values(S.V.clientes).map(v => v.bultos_sem).filter(v => v > 0).sort((a,b) => a-b);
      VOL_Q = vs.length >= 5 ? [.2,.4,.6,.8].map(q => vs[Math.floor(q * (vs.length - 1))]) : []; }
    byId = new Map(S.D.clientes.map(c => [c.id, c]));
    asignarColores(S.D.clientes);
    render(); renderCard();
    if(!mapPositioned){const points=visible().filter(c=>isGeo(c)&&!c.far);if(points.length){map.fitBounds(points.map(c=>[c.lat,c.lng]),{padding:[30,30],maxZoom:13});mapPositioned=true}}
    if(!S.D.clientes.length)$('sub').textContent='No hay clientes cargados. Actualizá el maestro e importá los días desde Importaciones de datos.';
  } catch (e) { if(request===loadRequest){errorActualizacion=true; if(S.D)renderDaySummary(visible()); $('sub').textContent = 'No se pudieron cargar los datos: ' + e.message; toast('No se pudieron cargar los datos', true)} }
  finally { if(request===loadRequest){loading.hidden=true;loadBusy=false;} }
}
$('refreshView').onclick=()=>{document.querySelector('.more').open=false;load()};
document.addEventListener('click', e => { const m = document.querySelector('.more'); if (m.open && !m.contains(e.target)) m.open = false; });
for(const id of ['activeClients','assignedDays'])$(id).onchange=()=>{S.sel=null;S.flt=null;renderCard();load()};
setInterval(()=>{if(!document.hidden && !loadBusy)load(true);},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden && !loadBusy && (!ultimaActualizacion || Date.now()-ultimaActualizacion.getTime()>60000))load();});
load();
})();
