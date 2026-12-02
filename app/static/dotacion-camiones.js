'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const names = {'1': 'Casa Central', '2': 'Dolores'};
  const fmt = n => new Intl.NumberFormat('es-AR', {maximumFractionDigits: 1}).format(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name = id => names[id] || `Sucursal ${id}`;
  let rows = [], visible = [], requestId = 0;
  const sum = (rs, key) => rs.reduce((n, r) => n + Number(r[key] || 0), 0);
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
    const groups = new Map();
    for (const r of filtered) {
      const key = `${r.fecha}|${r.sucursal_id}`;
      if (!groups.has(key)) groups.set(key, {fecha:r.fecha, sucursal_id:String(r.sucursal_id)});
      groups.get(key)[`s${r.nro_salida}`] = r;
    }
    visible = [...groups.values()].sort((a,b) => a.fecha.localeCompare(b.fecha) || a.sucursal_id.localeCompare(b.sucursal_id));
    $('results').hidden = !visible.length;
    $('export').disabled = !visible.length;
    $('status').className = '';
    $('status').textContent = visible.length ? `${visible.length} registros de día/sucursal · Mes ${$('month').value} · Datos sincronizados disponibles` : 'No hay registros para este mes y sucursal. Esto no significa que no haya habido operación.';
    if (!visible.length) return;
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
    const daily = dates.map(fecha => ({fecha, first:sum(first.filter(r=>r.fecha===fecha),'camiones'), second:sum(second.filter(r=>r.fecha===fecha),'camiones')}));
    const max = Math.max(1,...daily.map(d=>d.first+d.second));
    $('chart').innerHTML = daily.map(d => `<div class="day" title="${esc(d.fecha)}: reparto ${d.first}, recargas ${d.second}" aria-label="${esc(d.fecha)}: reparto ${d.first}, recargas ${d.second}"><div class="bar-area"><b>${fmt(d.first+d.second)}</b><div class="bar recarga" style="height:${d.second/max*110}px"></div><div class="bar reparto" style="height:${d.first/max*110}px"></div></div><b>${d.fecha.slice(8)}</b></div>`).join('');
    $('detail').innerHTML = visible.map(r => `<tr><td>${esc(r.fecha.split('-').reverse().join('/'))}</td><td>${esc(name(r.sucursal_id))}</td>${[1,2].map(t => ['camiones','choferes','ayudantes','personas'].map(k=>`<td>${r[`s${t}`] ? fmt(r[`s${t}`][k]) : '—'}</td>`).join('')).join('')}<td><b>${fmt((r.s1?.camiones || 0)+(r.s2?.camiones || 0))}</b></td></tr>`).join('');
  }
  async function load() {
    const token = ++requestId;
    $('results').hidden = true; $('export').disabled = true; $('load').disabled = true;
    $('status').className = ''; $('status').textContent = 'Consultando reparto y recargas…';
    try {
      const [anio,mes] = $('month').value.split('-');
      const qs = new URLSearchParams({empresa_id:'1', sucursal_id:'TODAS', anio, mes});
      const data = await json(`/api/sync/operacion-camiones/mensual?${qs}`);
      if (token !== requestId) return;
      if (!Array.isArray(data.filas)) throw new Error('La fuente no devolvió un detalle válido.');
      rows = data.filas; render();
    } catch (error) {
      if (token !== requestId) return;
      rows = []; visible = []; $('status').className = 'error'; $('status').textContent = error.message;
    } finally { if (token === requestId) $('load').disabled = false; }
  }
  $('filters').addEventListener('submit', e => {e.preventDefault(); load();});
  $('branch').addEventListener('change', () => {if (!$('load').disabled) render();});
  $('month').addEventListener('change', () => {if ($('month').value) load();});
  $('export').addEventListener('click', () => {
    const csv = [['Fecha','Sucursal','Camiones reparto','Choferes reparto','Ayudantes reparto','Dotación reparto','Camiones recargas','Choferes recargas','Ayudantes recargas','Dotación recargas','Salidas totales'], ...visible.map(r=>[r.fecha,name(r.sucursal_id),...[1,2].flatMap(t=>['camiones','choferes','ayudantes','personas'].map(k=>r[`s${t}`]?.[k] ?? '')), (r.s1?.camiones||0)+(r.s2?.camiones||0)])];
    const body = csv.map(row=>row.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href=url; a.download=`dotacion-camiones-${$('month').value}-${$('branch').value}.csv`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  async function init() {
    $('load').disabled = true;
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit'}).formatToParts(new Date());
    $('month').value = `${parts.find(p=>p.type==='year').value}-${parts.find(p=>p.type==='month').value}`;
    try {
      const data = await json('/api/sync/operacion-camiones/anios?empresa_id=1');
      if (data.anio_mas_reciente && data.mes_mas_reciente) $('month').value = `${data.anio_mas_reciente}-${String(data.mes_mas_reciente).padStart(2,'0')}`;
    } catch (_) { /* El mes seleccionado todavía puede consultarse directamente. */ }
    await load();
  }
  init();
})();
