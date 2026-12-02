'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const names = {'1': 'Casa Central', '2': 'Dolores'};
  const fmt = n => new Intl.NumberFormat('es-AR', {maximumFractionDigits: 1}).format(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name = id => names[id] || `Sucursal ${id}`;
  let rows = [], palletRows = [], visible = [], requestId = 0;
  const palletFmt = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('es-AR', {minimumFractionDigits:1, maximumFractionDigits:1}).format(value);
  const palletSum = (rs, field) => !rs.length || rs.some(r=>r[field] === null) ? null : sum(rs, field);
  let periods = [], periodWarning = '';
  const period = () => `${$('year').value}${$('month').value === 'ALL' ? ' · Año completo' : '-' + $('month').value}`;
  const sum = (rs, key) => rs.reduce((n, r) => n + Number(r[key] || 0), 0);
  function drawChart(id, labels, series, title, seriesNames = ['Reparto','Recargas']) {
    const width = Math.max(640, labels.length * 30 + 65), height = 280;
    const left = 45, top = 20, plotHeight = 205, step = (width - left - 15) / labels.length;
    const maximum = Math.max(1, ...series.flat().filter(v => v !== null));
    const ceiling = Math.ceil(maximum / 4) * 4;
    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}"><title>${esc(title)}. ${esc(seriesNames.join(' y '))}. Sin dato completo: guion.</title>`;
    for (let i = 0; i <= 4; i++) {
      const y = top + plotHeight - plotHeight * i / 4;
      svg += `<line class="grid" x1="${left}" x2="${width-10}" y1="${y}" y2="${y}"/><text x="${left-8}" y="${y+4}" text-anchor="end">${id === 'palletChart' ? palletFmt(ceiling*i/4) : fmt(ceiling*i/4)}</text>`;
    }
    labels.forEach((label, index) => {
      const x = left + index * step;
      series.forEach((values, s) => {
        const value = values[index], barWidth = Math.min(32, step * .32);
        const bx = x + step / 2 + (s === 0 ? -barWidth-1 : 1);
        if (value === null) {
          svg += `<text x="${bx+barWidth/2}" y="${top+plotHeight-3}" text-anchor="middle"><title>${esc(label)} · ${esc(seriesNames[s])}: sin registro o incompleto</title>—</text>`;
        } else {
          const h = value/ceiling*plotHeight;
          svg += `<rect tabindex="0" class="series-${s+1}" x="${bx}" y="${top+plotHeight-h}" width="${barWidth}" height="${Math.max(h,1)}" rx="2"><title>${esc(label)} · ${esc(seriesNames[s])}: ${palletFmt(value)}</title></rect>`;
        }
      });
      svg += `<text x="${x+step/2}" y="${top+plotHeight+22}" text-anchor="middle">${esc(label)}</text>`;
    });
    svg += '</svg>';
    $(id).innerHTML = `<div class="legend"><span><i class="dot reparto"></i>${esc(seriesNames[0])}</span><span><i class="dot recarga"></i>${esc(seriesNames[1])}</span><span>— Sin dato completo</span></div>` + svg;
  }
  async function json(url) {
    const response = await fetch(url, {headers: {Accept: 'application/json'}});
    if (!response.ok) throw new Error(`No se pudo consultar la operación (HTTP ${response.status}). Reintentá o verificá tu sesión.`);
    const data = await response.json();
    if (data.error) throw new Error('La fuente de operación no está disponible. Reintentá en unos minutos.');
    return data;
  }
  function render() {
    const branch = $('branch').value;
    const filtered = rows.filter(r => branch === 'TODAS' || String(r.sucursal_id) === branch);
    const pallets = palletRows.filter(r => branch === 'TODAS' || String(r.sucursal_id) === branch);
    const groups = new Map();
    for (const r of filtered) {
      const key = `${r.fecha}|${r.sucursal_id}`;
      if (!groups.has(key)) groups.set(key, {fecha:r.fecha, sucursal_id:String(r.sucursal_id)});
      groups.get(key)[`s${r.nro_salida}`] = r;
    }
    for (const r of pallets) {
      const key = `${r.fecha}|${r.sucursal_id}`;
      if (!groups.has(key)) groups.set(key, {fecha:r.fecha,sucursal_id:String(r.sucursal_id)});
      groups.get(key).pallets = r;
    }
    visible = [...groups.values()].sort((a,b) => a.fecha.localeCompare(b.fecha) || a.sucursal_id.localeCompare(b.sucursal_id));
    const accumulated = new Map();
    for (const row of visible) {
      if (!accumulated.has(row.sucursal_id)) accumulated.set(row.sucursal_id, {venta:0,cuenta_orden:0,seen:false});
      const acc = accumulated.get(row.sucursal_id);
      if (row.pallets) {
        acc.seen = true;
        for (const key of ['venta','cuenta_orden']) acc[key] = acc[key] === null || row.pallets[key] === null ? null : acc[key] + row.pallets[key];
      }
      row.acum_venta = acc.seen ? acc.venta : null;
      row.acum_cuenta_orden = acc.seen ? acc.cuenta_orden : null;
    }
    $('results').hidden = !visible.length;
    $('export').disabled = !visible.length;
    $('status').className = '';
    $('status').textContent = visible.length ? `${visible.length} registros de día/sucursal · ${period()} · Datos sincronizados disponibles` : `No hay registros para ${period()} y esta sucursal. Esto no significa que no haya habido operación.`;
    if (!visible.length) return;
    const pv = palletSum(pallets,'venta'), pc = palletSum(pallets,'cuenta_orden');
    $('palletMetrics').innerHTML = [['Pallets venta',pv],['Pallets cta. y orden',pc],['Pallets totales',pv===null||pc===null ? null : pv+pc]].map(([label,value])=>`<article class="metric">${label}<strong>${palletFmt(value)}</strong><small>Acumulado documentado del período</small></article>`).join('');
    const missing = sum(pallets,'faltantes_venta')+sum(pallets,'faltantes_cuenta_orden');
    $('palletStatus').textContent = missing ? `${missing} líneas sin equivalencia de pallet o artículo: los totales afectados y sus acumulados se muestran como —. Revisá el maestro de artículos.` : 'Pallets según fecha del comprobante. — indica que no hay registros; 0 indica registros sin pallets de esa categoría.';
    const first = filtered.filter(r => r.nro_salida === 1), second = filtered.filter(r => r.nro_salida === 2);
    const dates = [...new Set(filtered.map(r => r.fecha))].sort();
    const cards = [ ['Reparto · salidas', sum(first,'camiones'), 'Acumulado de primera salida'], ['Recargas · salidas', sum(second,'camiones'), 'Acumulado de segunda salida'], ['Salidas totales', sum(filtered,'camiones'), 'Reparto + recargas; no vehículos únicos'], ['Días con registros', dates.length, 'Al menos una sucursal con datos'] ];
    $('metrics').innerHTML = cards.map(([title,value,note]) => `<article class="metric">${title}<strong>${fmt(value)}</strong><small>${note}</small></article>`).join('');
    $('branches').innerHTML = [...new Set(filtered.map(r => String(r.sucursal_id)))].sort().map(id => {
      const rs = filtered.filter(r => String(r.sucursal_id) === id);
      return `<article class="branch"><h3>${esc(name(id))}</h3>${[1,2].map(turn => {
        const ts = rs.filter(r => r.nro_salida === turn), days = new Set(ts.map(r => r.fecha)).size;
        return `<p><b>${turn === 1 ? 'Reparto' : 'Recargas'}</b><span>${days} días con registro</span></p><p>Camiones / día <b>${days ? fmt(sum(ts,'camiones')/days) : '—'}</b></p><p>Dotación / día <b>${days ? fmt(sum(ts,'personas')/days) : '—'}</b></p>`;
      }).join('')}<small>Dotación: asignaciones por salida.</small></article>`;
    }).join('');
    const annual = $('month').value === 'ALL';
    const count = annual ? 12 : new Date(Number($('year').value), Number($('month').value), 0).getDate();
    const keys = Array.from({length:count}, (_,i) => annual ? `${$('year').value}-${String(i+1).padStart(2,'0')}` : `${$('year').value}-${$('month').value}-${String(i+1).padStart(2,'0')}`);
    const labels = annual ? ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'] : keys.map(k=>k.slice(8));
    const values = field => [first,second].map(rs=>keys.map(k=>{const group=rs.filter(r=>r.fecha.startsWith(k));return group.length ? sum(group,field) : null;}));
    drawChart('chart', labels, values('camiones'), annual ? 'Salidas por mes' : 'Salidas por día');
    drawChart('peopleChart', labels, values('personas'), annual ? 'Asignaciones de dotación por mes' : 'Dotación por día');
    drawChart('palletChart', labels, ['venta','cuenta_orden'].map(field=>keys.map(k=>palletSum(pallets.filter(r=>r.fecha.startsWith(k)),field))), annual ? 'Pallets por mes' : 'Pallets por día', ['Venta','Cta. y orden']);
    const ids = [...new Set(filtered.map(r=>String(r.sucursal_id)))].sort();
    drawChart('branchChart', ids.map(name), [first,second].map(rs=>ids.map(id=>{const group=rs.filter(r=>String(r.sucursal_id)===id);return group.length ? sum(group,'camiones') : null;})), 'Salidas acumuladas por sucursal');
    renderTotals();
    $('detail').innerHTML = visible.map(r => `<tr><td>${esc(r.fecha.split('-').reverse().join('/'))}</td><td>${esc(name(r.sucursal_id))}</td>${[1,2].map(t => ['camiones','choferes','ayudantes','personas'].map(k=>`<td class="${t===1?'reparto-cell':'recarga-cell'}">${r[`s${t}`] ? fmt(r[`s${t}`][k]) : '—'}</td>`).join('')).join('')}<td class="total-cell"><b>${r.s1||r.s2 ? fmt((r.s1?.camiones || 0)+(r.s2?.camiones || 0)) : '—'}</b></td>${palletCells(r).map((value,i)=>`<td class="${i===0||i===3?'venta-cell':i===1||i===4?'cyo-cell':'total-cell'}">${palletFmt(value)}</td>`).join('')}</tr>`).join('');
  }
  function renderTotals() {
    const turnTotals = [1,2].map(t => {
      const records = visible.map(r=>r[`s${t}`]).filter(Boolean);
      return ['camiones','choferes','ayudantes','personas'].map(k=>`<td class="${t===1?'reparto-cell':'recarga-cell'}">${records.length ? fmt(sum(records,k)) : '—'}</td>`).join('');
    }).join('');
    const records = visible.flatMap(r=>[r.s1,r.s2].filter(Boolean));
    const pallets = visible.map(r=>r.pallets).filter(Boolean);
    const venta = palletSum(pallets,'venta'), cyo = palletSum(pallets,'cuenta_orden');
    // Acumulados finales del período, nunca la suma de acumulados diarios.
    const values = [venta,cyo,venta===null||cyo===null ? null : venta+cyo,venta,cyo];
    $('totals').innerHTML = `<tr><th colspan="2" scope="row">TOTAL DEL PERÍODO</th>${turnTotals}<td class="total-cell">${records.length ? fmt(sum(records,'camiones')) : '—'}</td>${values.map((v,i)=>`<td class="${i===0||i===3?'venta-cell':i===1||i===4?'cyo-cell':'total-cell'}">${palletFmt(v)}</td>`).join('')}</tr>`;
  }
  function palletCells(r) {
    const v=r.pallets?.venta ?? null, c=r.pallets?.cuenta_orden ?? null;
    return [v,c,v===null||c===null ? null : v+c,r.acum_venta,r.acum_cuenta_orden];
  }
  async function load() {
    const token = ++requestId;
    $('results').hidden = true; $('export').disabled = true; $('load').disabled = true;
    $('status').className = ''; $('status').textContent = 'Consultando reparto y recargas…';
    try {
      const anio = $('year').value;
      const months = $('month').value === 'ALL' ? Array.from({length:12},(_,i)=>String(i+1)) : [$('month').value];
      const results = [];
      // Limitar consultas concurrentes para no saturar el pool de conexiones.
      for (let i=0; i<months.length; i+=3) {
        const batch = await Promise.all(months.slice(i,i+3).map(mes=>json('/api/sync/operacion-camiones/mensual?' + new URLSearchParams({empresa_id:'1',sucursal_id:'TODAS',anio,mes,incluir_pallets:'1'}))));
        if (token !== requestId) return;
        results.push(...batch);
      }
      if (token !== requestId) return;
      if (results.some(data=>!Array.isArray(data.filas))) throw new Error('La fuente no devolvió un detalle válido.');
      rows = results.flatMap(data=>data.filas); palletRows = results.flatMap(data=>data.pallets || []); render();
    } catch (error) {
      if (token !== requestId) return;
      rows = []; palletRows = []; visible = []; $('status').className = 'error'; $('status').textContent = error.message;
    } finally { if (token === requestId) $('load').disabled = false; }
  }
  $('filters').addEventListener('submit', e => {e.preventDefault(); load();});
  $('branch').addEventListener('change', () => {if (!$('load').disabled) render();});
  function updateCoverage() {
    const found = periods.filter(p=>String(p.anio)===$('year').value);
    $('coverage').textContent = periodWarning || (found.length ? `Períodos sincronizados de ${$('year').value}: ${found.map(p=>String(p.mes).padStart(2,'0')).sort().join(', ')}. Los meses sin registros se indican con —.` : `No hay períodos sincronizados informados para ${$('year').value}. Podés consultar igualmente; si faltan datos, revisá la sincronización en Importaciones.`);
  }
  $('month').addEventListener('change', () => {if ($('month').value) load();});
  $('year').addEventListener('change', () => {updateCoverage(); load();});
  $('export').addEventListener('click', () => {
    const csv = [['Fecha','Sucursal','Camiones reparto','Choferes reparto','Ayudantes reparto','Dotación reparto','Camiones recargas','Choferes recargas','Ayudantes recargas','Dotación recargas','Salidas totales','Pallets venta día','Pallets cta. y orden día','Pallets total día','Pallets venta acumulados','Pallets cta. y orden acumulados'], ...visible.map(r=>[r.fecha,name(r.sucursal_id),...[1,2].flatMap(t=>['camiones','choferes','ayudantes','personas'].map(k=>r[`s${t}`]?.[k] ?? '')), r.s1||r.s2 ? (r.s1?.camiones||0)+(r.s2?.camiones||0) : '', ...palletCells(r).map(v=>v===null ? '' : v.toFixed(1).replace('.', ','))])];
    const body = csv.map(row=>row.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href=url; a.download=`dotacion-camiones-${$('year').value}-${$('month').value}-${$('branch').value}.csv`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  async function init() {
    $('load').disabled = true;
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit'}).formatToParts(new Date());
    const currentYear = Number(parts.find(p=>p.type==='year').value);
    let selectedYear = currentYear, selectedMonth = parts.find(p=>p.type==='month').value;
    $('year').disabled = true; $('month').disabled = true;
    try {
      const data = await json('/api/sync/operacion-camiones/anios?empresa_id=1');
      periods = data.periodos || [];
      if (data.anio_mas_reciente && data.mes_mas_reciente) {selectedYear=Number(data.anio_mas_reciente);selectedMonth=String(data.mes_mas_reciente).padStart(2,'0');}
    } catch (_) { periodWarning = 'No se pudo obtener el catálogo de períodos. Podés seleccionar un año y consultar directamente.'; }
    const years = new Set([selectedYear,...periods.map(p=>Number(p.anio)),...Array.from({length:currentYear-2019},(_,i)=>currentYear-i)]);
    $('year').innerHTML = [...years].sort((a,b)=>b-a).map(y=>`<option value="${y}">${y}</option>`).join('');
    $('year').value = String(selectedYear); $('month').value = selectedMonth;
    $('year').disabled = false; $('month').disabled = false;
    updateCoverage();
    await load();
  }
  init();
})();
