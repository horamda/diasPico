'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const names = {'1': 'Casa Central', '2': 'Dolores'};
  const fmt = n => new Intl.NumberFormat('es-AR', {maximumFractionDigits: 1}).format(n);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name = id => (id === 'TODAS' ? 'Todas las sucursales' : names[id]) || `Sucursal ${id}`;
  let rows = [], palletRows = [], visible = [], requestId = 0;
  let clientRows = [];
  let previousRows = [], previousPallets = [], comparisonState = 'loading';
  const palletFmt = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('es-AR', {minimumFractionDigits:1, maximumFractionDigits:1}).format(value);
  const palletSum = (rs, field) => !rs.length || rs.some(r=>r[field] === null) ? null : sum(rs, field);
  let periods = [], periodWarning = '';
  const period = () => `${$('year').value}${$('month').value === 'ALL' ? ' · Año completo' : '-' + $('month').value}`;
  const sum = (rs, key) => rs.reduce((n, r) => n + Number(r[key] || 0), 0);
  let simulationReady = false;
  function renderSimulation() {
    $('reductionBody').innerHTML = '';
    $('reductionStatus').textContent = '';
    $('reductionPanel').hidden = true;
    $('simulatorPeriod').textContent = `${period()} · ${name($('branch').value)}`;
    $('simulationBody').innerHTML = ''; $('simulationViewBody').innerHTML = ''; $('simulationMetrics').innerHTML = '';
    const raw = $('growth').value.trim(), growth = Number(raw);
    if (!raw || !Number.isFinite(growth) || growth < 0 || growth > 200) {
      $('simulationStatus').textContent = 'Ingresá un aumento entre 0 y 200 %.';
      return;
    }
    if (!simulationReady || !visible.length) {
      $('simulationStatus').textContent = simulationReady ? 'No hay registros para simular con estos filtros.' : 'Consultá un período con datos para simular.';
      return;
    }
    const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
    const total = r => valid(r.pallets?.venta) && valid(r.pallets?.cuenta_orden) ? r.pallets.venta+r.pallets.cuenta_orden : null;
    const historical = new Map();
    for (const r of visible) {
      const v = total(r);
      if (v !== null && (r.s1 || r.s2)) historical.set(r.sucursal_id,Math.max(historical.get(r.sucursal_id)||0,v));
    }
    const projected = visible.map(r => {
      const base = total(r), sale = valid(r.pallets?.venta) ? r.pallets.venta*(1+growth/100) : null;
      const volume = sale !== null && base !== null ? sale+r.pallets.cuenta_orden : null;
      const resource = key => {
        const records = [r.s1,r.s2].filter(Boolean);
        return records.length && records.every(s=>valid(s[key])) ? sum(records,key) : null;
      };
      const trucks = resource('camiones'), people = resource('personas');
      const estimate = actual => base > 0 && actual > 0 && volume !== null ? Math.ceil(actual*volume/base-1e-9) : null;
      const neededTrucks = estimate(trucks), neededPeople = estimate(people);
      const peak = historical.get(r.sucursal_id);
      return {r,sale,volume,trucks,people,neededTrucks,neededPeople,extraTrucks:neededTrucks===null?null:neededTrucks-trucks,extraPeople:neededPeople===null?null:neededPeople-people,above:volume!==null&&peak!==undefined ? volume>peak+1e-9 : null};
    });
    const covered = projected.filter(r=>r.neededTrucks!==null&&r.neededPeople!==null);
    renderReduction(projected);
    const allSales = projected.every(r=>r.sale!==null);
    const metrics = [
      ['Venta proyectada',allSales ? sum(projected,'sale') : null,'Pallets; total solo con venta completa'],
      ['Salidas adicionales',covered.length ? sum(covered,'extraTrucks') : null,`Sobre ${covered.length} de ${visible.length} días/sucursal estimables`],
      ['Asignaciones adicionales',covered.length ? sum(covered,'extraPeople') : null,'No representa nuevas personas únicas'],
      ['Sobre máximo observado',projected.filter(r=>r.above===true).length,'Días/sucursal; referencia del período seleccionado']
    ];
    $('simulationMetrics').innerHTML = metrics.map(([label,value,note])=>`<article class="metric">${label}<strong>${palletFmt(value)}</strong><small>${note}</small></article>`).join('');
    $('simulationStatus').textContent = `Escenario +${fmt(growth)} % · ${covered.length} de ${visible.length} días/sucursal con base suficiente. Capacidad pendiente de confirmar. Los días sin base no se consideran cero.`;
    const integer = v => v === null ? '—' : fmt(v);
    const change = (before,after,extra) => `<div class="sim-pair"><span>${integer(before)}<small>Actual</small></span><span class="sim-arrow" aria-hidden="true">→</span><strong>${integer(after)}<small>Estimado</small></strong></div><span class="sim-extra ${extra>0?'has-extra':''}">${extra===null?'Sin base suficiente':extra>0?`+${integer(extra)} adicionales`:'Sin aumento'}</span>`;
    $('simulationViewBody').innerHTML = projected.map(p=>`<tr class="${p.above === true ? 'sim-peak' : ''}"><th scope="row"><strong>${esc(p.r.fecha.split('-').reverse().join('/'))}</strong><small>${esc(name(p.r.sucursal_id))}</small></th><td><div class="sim-pair"><span>${palletFmt(p.r.pallets?.venta)}<small>Actual</small></span><span class="sim-arrow" aria-hidden="true">→</span><strong>${palletFmt(p.sale)}<small>Proyectada</small></strong></div></td><td><strong class="sim-volume">${palletFmt(p.volume)}</strong><small>Incluye ${palletFmt(p.r.pallets?.cuenta_orden)} cta. y orden</small></td><td>${change(p.trucks,p.neededTrucks,p.extraTrucks)}</td><td>${change(p.people,p.neededPeople,p.extraPeople)}</td><td><span class="sim-badge ${p.above?'sim-alert':''}">${p.above===null?'Sin referencia':p.above?'Supera el máximo':'Dentro de lo observado'}</span><small>Volumen del período</small></td><td><span class="sim-badge">${p.neededTrucks===null||p.neededPeople===null?'Faltan datos':'Por confirmar'}</span><small>${p.neededTrucks===null||p.neededPeople===null?'No se puede estimar':'Validar capacidad disponible'}</small></td></tr>`).join('');
    $('simulationBody').innerHTML = projected.map(p=>`<tr><td>${esc(p.r.fecha.split('-').reverse().join('/'))}</td><td>${esc(name(p.r.sucursal_id))}</td>${[p.r.pallets?.venta,p.sale,p.r.pallets?.cuenta_orden,p.volume,p.trucks,p.neededTrucks,p.extraTrucks,p.people,p.neededPeople,p.extraPeople].map(v=>`<td>${palletFmt(v)}</td>`).join('')}<td>${p.above===null?'Sin referencia':p.above?'Supera máximo observado':'Dentro del volumen observado'}</td><td>${p.neededTrucks===null||p.neededPeople===null?'Sin base suficiente para estimar':'Capacidad pendiente de confirmar'}</td></tr>`).join('');
  }
  function renderReduction(projected) {
    const raw = $('removedTeams').value.trim(), adjustment = Number(raw), removed = -adjustment;
    if (raw && adjustment === 0) return;
    $('reductionPanel').hidden = false;
    if (!raw || !Number.isInteger(adjustment) || adjustment < -100 || adjustment > 100) {
      $('reductionStatus').textContent = 'Ingresá un ajuste entero entre −100 y +100 equipos. Negativo quita; positivo agrega.';
      return;
    }
    if ($('branch').value === 'TODAS') {
      $('reductionStatus').textContent = 'Seleccioná la sucursal en la que se ajustan los equipos. No se aplica el mismo ajuste a todas las sucursales.';
      return;
    }
    $('reductionStatus').textContent = `${name($('branch').value)} · ${Math.abs(adjustment)} camiones y ${Math.abs(adjustment)*3} personas ${adjustment>0?'más':'menos'} por día · Venta +${fmt(Number($('growth').value))} %. La exigencia incluye cuenta y orden. No confirma capacidad física ni tiempo disponible.`;
    const number = v => v === null ? '—' : palletFmt(v);
    $('reductionBody').innerHTML = projected.map(p=>{
      const turns = [p.r.s1,p.r.s2].filter(Boolean);
      const valid = turns.length>0 && turns.every(t=>Number.isFinite(t.camiones)&&Number.isFinite(t.personas)&&t.camiones>=Math.max(0,removed)&&t.personas>=Math.max(0,removed*3));
      const trucks = valid ? p.trucks-removed*turns.length : null;
      const people = valid ? p.people-removed*3*turns.length : null;
      const base = p.r.pallets?.venta != null && p.r.pallets?.cuenta_orden != null ? p.r.pallets.venta+p.r.pallets.cuenta_orden : null;
      const ratio = denominator => valid && base>0 && p.volume!==null && denominator>0 ? p.volume/denominator : null;
      const perTruck = ratio(trucks), perPerson = ratio(people);
      const truckIncrease = perTruck===null||p.trucks<=0 ? null : (perTruck/(base/p.trucks)-1)*100;
      const personIncrease = perPerson===null||p.people<=0 ? null : (perPerson/(base/p.people)-1)*100;
      const gap = trucks!==null&&p.neededTrucks!==null ? Math.max(0,p.neededTrucks-trucks) : null;
      const state = !valid ? (turns.length ? 'Ajuste incompatible con los recursos registrados' : 'Sin operación registrada') : p.volume>0&&(trucks===0||people===0) ? 'Sin recursos restantes para el volumen proyectado' : perTruck===null||perPerson===null||p.trucks<=0||p.people<=0 ? 'Sin base suficiente para estimar' : 'Exigencia estimada: validar capacidad y tiempos';
      const percentage = v => v===null ? '—' : `${v>0?'+':''}${palletFmt(v)} %`;
      return `<tr><th scope="row">${esc(p.r.fecha.split('-').reverse().join('/'))}<br>${esc(name(p.r.sucursal_id))}</th><td>${number(trucks)}</td><td>${number(people)}</td><td>${number(perTruck)}</td><td>${percentage(truckIncrease)}</td><td>${number(perPerson)}</td><td>${percentage(personIncrease)}</td><td>${number(gap)}</td><td>${state}${turns.length===1?' · Solo un turno registrado':''}</td></tr>`;
    }).join('');
  }
  function selectTab(simulator) {
    $('reportPanel').hidden = simulator; $('simulatorPanel').hidden = !simulator;
    for (const [id,selected] of [['reportTab',!simulator],['simulatorTab',simulator]]) {
      $(id).setAttribute('aria-selected',String(selected)); $(id).tabIndex = selected ? 0 : -1;
    }
    if (simulator) renderSimulation();
  }
  for (const [id,simulator] of [['reportTab',false],['simulatorTab',true]]) {
    $(id).addEventListener('click',()=>selectTab(simulator));
    $(id).addEventListener('keydown',event=>{
      if (['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
        event.preventDefault();
        const next = event.key==='Home' ? false : event.key==='End' ? true : !simulator;
        selectTab(next); $(next?'simulatorTab':'reportTab').focus();
      }
    });
  }
  $('growth').addEventListener('input',renderSimulation);
  $('removedTeams').addEventListener('input',renderSimulation);
  function productivity(rs) {
    const matched = rs.filter(r => r.pallets?.venta != null && (r.s1 || r.s2));
    const sales = matched.reduce((n,r)=>n+r.pallets.venta,0);
    const denominator = key => matched.reduce((n,r)=>n+(r.s1?.[key]||0)+(r.s2?.[key]||0),0);
    return {count:matched.length, values:['camiones','personas'].map(key=>denominator(key)>0 ? sales/denominator(key) : null)};
  }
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
  function renderCalendars(filtered, pallets) {
    const month = $('month').value, year = Number($('year').value);
    $('dailyCalendars').hidden = false;
    $('calendarGrid').innerHTML = '';
    $('calendarPeriod').textContent = `${period()} · ${name($('branch').value)}`;
    $('calendarNote').textContent = month === 'ALL'
      ? 'Seleccioná un mes para ver los calendarios diarios.'
      : '— Sin registro o dato incompleto · 0 Con registro en cero. Los valores suman las sucursales con datos. Clientes según fecha del comprobante; camiones y recargas cuentan salidas, no patentes únicas.';
    if (month === 'ALL') return;
    const days = new Date(year, Number(month), 0).getDate();
    const offset = (new Date(year, Number(month)-1, 1).getDay()+6)%7;
    const clients = clientRows.filter(r=>String(r.sucursal_id)===$('branch').value);
    const definitions = [
      ['Pallets por día', 'Venta + cuenta y orden', 'pallets', date=>{
        const rs=pallets.filter(r=>r.fecha===date), a=palletSum(rs,'venta'), b=palletSum(rs,'cuenta_orden');
        return a===null||b===null ? null : a+b;
      }],
      ['Clientes únicos por día', 'Sin duplicar clientes entre sucursales', 'clients', date=>clients.find(r=>r.fecha===date)?.clientes_unicos ?? null],
      ['Camiones por día', 'Reparto · primera salida', 'trucks', date=>{
        const rs=filtered.filter(r=>r.fecha===date&&r.nro_salida===1);
        return rs.length ? sum(rs,'camiones') : null;
      }],
      ['Recargas por día', 'Segunda salida', 'reloads', date=>{
        const rs=filtered.filter(r=>r.fecha===date&&r.nro_salida===2);
        return rs.length ? sum(rs,'camiones') : null;
      }],
      ['Personas · primera salida', 'Choferes + ayudantes de reparto · asignaciones del día', 'people', date=>{
        const rs=filtered.filter(r=>r.fecha===date&&r.nro_salida===1);
        return rs.length ? sum(rs,'personas') : null;
      }],
      ['Personas · recargas', 'Choferes + ayudantes de segunda salida · asignaciones del día', 'reload-people', date=>{
        const rs=filtered.filter(r=>r.fecha===date&&r.nro_salida===2);
        return rs.length ? sum(rs,'personas') : null;
      }],
      ['Pallets · cuenta y orden', 'Pallets documentados por día', 'pallets-cyo', date=>palletSum(pallets.filter(r=>r.fecha===date),'cuenta_orden')]
    ];
    $('calendarGrid').innerHTML = definitions.map(([title,note,kind,value])=>{
      let cells = Array.from({length:offset},()=>'<td class="calendar-empty"></td>');
      for(let day=1;day<=days;day++) {
        const date=`${year}-${month}-${String(day).padStart(2,'0')}`, n=value(date);
        cells.push(`<td class="${n===null?'calendar-missing':''}"><time datetime="${date}">${day}</time><strong>${n===null?'—':kind.startsWith('pallets')?palletFmt(n):fmt(n)}</strong></td>`);
      }
      while(cells.length%7) cells.push('<td class="calendar-empty"></td>');
      const weeks=Array.from({length:cells.length/7},(_,i)=>`<tr>${cells.slice(i*7,i*7+7).join('')}</tr>`).join('');
      return `<section class="panel calendar-card calendar-${kind}"><h3>${title}</h3><p class="muted">${note}</p><table class="month-calendar"><caption>${esc(title+' · '+period()+' · '+name($('branch').value))}</caption><thead><tr>${['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>`<th scope="col">${d}</th>`).join('')}</tr></thead><tbody>${weeks}</tbody></table></section>`;
    }).join('');
  }
  function render() {
    renderComparison();
    const branch = $('branch').value;
    const filtered = rows.filter(r => branch === 'TODAS' || String(r.sucursal_id) === branch);
    const pallets = palletRows.filter(r => branch === 'TODAS' || String(r.sucursal_id) === branch);
    renderCalendars(filtered, pallets);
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
    simulationReady = true;
    renderSimulation();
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
    const cross = productivity(visible);
    $('productivityMetrics').innerHTML = ['Pallets venta / salida','Pallets venta / asignación'].map((label,i)=>`<article class="metric">${label}<strong>${palletFmt(cross.values[i])}</strong><small>${cross.count} de ${visible.length} días/sucursal con venta y operación</small></article>`).join('');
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
    $('detail').innerHTML = visible.map(r => `<tr><td>${esc(r.fecha.split('-').reverse().join('/'))}</td><td>${esc(name(r.sucursal_id))}</td>${[1,2].map(t => ['camiones','choferes','ayudantes','personas'].map(k=>`<td class="${t===1?'reparto-cell':'recarga-cell'}">${r[`s${t}`] ? fmt(r[`s${t}`][k]) : '—'}</td>`).join('')).join('')}<td class="total-cell"><b>${r.s1||r.s2 ? fmt((r.s1?.camiones || 0)+(r.s2?.camiones || 0)) : '—'}</b></td>${palletCells(r).map((value,i)=>`<td class="${i===0||i===3?'venta-cell':i===1||i===4?'cyo-cell':'total-cell'}">${palletFmt(value)}</td>`).join('')}${productivity([r]).values.map(v=>`<td class="venta-cell">${palletFmt(v)}</td>`).join('')}</tr>`).join('');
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
    $('totals').innerHTML = `<tr><th colspan="2" scope="row">TOTAL DEL PERÍODO</th>${turnTotals}<td class="total-cell">${records.length ? fmt(sum(records,'camiones')) : '—'}</td>${values.map((v,i)=>`<td class="${i===0||i===3?'venta-cell':i===1||i===4?'cyo-cell':'total-cell'}">${palletFmt(v)}</td>`).join('')}${productivity(visible).values.map(v=>`<td class="venta-cell">${palletFmt(v)}</td>`).join('')}</tr>`;
  }
  function palletCells(r) {
    const v=r.pallets?.venta ?? null, c=r.pallets?.cuenta_orden ?? null;
    return [v,c,v===null||c===null ? null : v+c,r.acum_venta,r.acum_cuenta_orden];
  }
  function renderComparison() {
    $('comparison').hidden = false;
    const year = Number($('year').value);
    $('comparisonPeriod').textContent = `${year-1} / ${year} · ${$('month').value === 'ALL' ? 'Año completo' : 'Mes '+$('month').value}`;
    $('comparisonHead').innerHTML = `<tr><th>Sucursal</th><th>Indicador</th><th>${year-1}</th><th>${year}</th><th>Diferencia</th><th>Variación %</th></tr>`;
    $('comparisonBody').innerHTML = '';
    if (comparisonState !== 'ready') {
      $('comparisonStatus').textContent = comparisonState === 'error' ? 'No se pudo consultar el año anterior. Pulsá Consultar para reintentar; el detalle del año seleccionado sigue disponible.' : 'Consultando el mismo período del año anterior…';
      return;
    }
    const selected = $('branch').value;
    const ids = selected === 'TODAS' ? [...new Set([...rows,...palletRows,...previousRows,...previousPallets].map(r=>String(r.sucursal_id)))].sort() : [selected];
    if (selected === 'TODAS' && ids.length>1) ids.push('TODAS');
    const definitions = [
      ...[1,2].flatMap(t=>[['camiones','Camiones'],['choferes','Choferes'],['ayudantes','Ayudantes'],['personas','Dotación']].map(([key,label])=>({key,turn:t,label:`${t===1?'Reparto':'Recargas'} · ${label}`,cls:t===1?'reparto-cell':'recarga-cell'}))),
      {key:'camiones',label:'Salidas totales',cls:'total-cell'},
      {key:'venta',label:'Pallets venta',pallet:true,cls:'venta-cell'},
      {key:'cuenta_orden',label:'Pallets cta. y orden',pallet:true,cls:'cyo-cell'},
      {key:'total',label:'Pallets totales',pallet:true,cls:'total-cell'}
    ];
    const byBranch = (rs,id) => rs.filter(r=>id==='TODAS'||String(r.sucursal_id)===id);
    const metric = (def, rs, ps) => {
      if (def.pallet) {
        if (def.key!=='total') return palletSum(ps,def.key);
        const a=palletSum(ps,'venta'),b=palletSum(ps,'cuenta_orden');
        return a===null||b===null ? null : a+b;
      }
      const found=def.turn ? rs.filter(r=>r.nro_salida===def.turn) : rs;
      return found.length ? sum(found,def.key) : null;
    };
    $('comparisonStatus').textContent = ids.length ? 'Totales registrados por sucursal y cobertura de cada año. Una suba o baja no implica por sí sola una mejora.' : 'Sin registros en ambos años para este período.';
    $('comparisonBody').innerHTML = ids.map(id=>{
      const current=byBranch(rows,id), old=byBranch(previousRows,id), cp=byBranch(palletRows,id),op=byBranch(previousPallets,id);
      const coverage=rs=>{const ds=[...new Set(rs.map(r=>r.fecha))].sort();return ds.length ? `${ds.length} días (${ds[0]} a ${ds[ds.length-1]})` : 'sin registros';};
      const label=id==='TODAS' ? 'Total seleccionado' : name(id);
      const header=`<tr class="comparison-coverage"><th colspan="6">${esc(label)} · Operación ${year-1}: ${coverage(old)} / ${year}: ${coverage(current)}<br>Pallets ${year-1}: ${coverage(op)} / ${year}: ${coverage(cp)}</th></tr>`;
      return header+definitions.map(def=>{
        const before=metric(def,old,op),now=metric(def,current,cp),valid=before!==null&&now!==null;
        const format=def.pallet ? palletFmt : v=>v===null?'—':fmt(v);
        const delta=valid ? now-before : null;
        const pct=!valid ? '—' : before===0 ? 'S/base' : `${delta>0?'+':''}${palletFmt(delta/before*100)} %`;
        return `<tr><td>${esc(label)}</td><td class="${def.cls}">${def.label}</td><td>${format(before)}</td><td>${format(now)}</td><td>${delta===null?'—':(delta>0?'+':'')+format(delta)}</td><td class="${delta>0?'variation-up':delta<0?'variation-down':''}">${pct}</td></tr>`;
      }).join('');
    }).join('');
  }
  async function loadComparison(token, year, months) {
    try {
      const results=[];
      for(let i=0;i<months.length;i+=3) {
        const batch=await Promise.all(months.slice(i,i+3).map(mes=>json('/api/sync/operacion-camiones/mensual?'+new URLSearchParams({empresa_id:'1',sucursal_id:'TODAS',anio:String(year-1),mes,incluir_pallets:'1',comparativo:'1'}))));
        if(token!==requestId) return;
        results.push(...batch);
      }
      if(results.some(r=>!Array.isArray(r.filas))) throw new Error('Detalle inválido');
      previousRows=results.flatMap(r=>r.filas);previousPallets=results.flatMap(r=>r.pallets||[]);comparisonState='ready';
    } catch (_) {if(token!==requestId)return;comparisonState='error';}
    renderComparison();
  }
  async function load() {
    const token = ++requestId;
    $('dailyCalendars').hidden = true;
    simulationReady = false;
    renderSimulation();
    comparisonState='loading'; previousRows=[]; previousPallets=[];
    $('comparison').hidden=true;
    $('results').hidden = true; $('export').disabled = true; $('load').disabled = true;
    $('status').className = ''; $('status').textContent = 'Consultando reparto y recargas…';
    try {
      const anio = $('year').value;
      const months = $('month').value === 'ALL' ? Array.from({length:12},(_,i)=>String(i+1)) : [$('month').value];
      const results = [];
      // Limitar consultas concurrentes para no saturar el pool de conexiones.
      for (let i=0; i<months.length; i+=3) {
        const batch = await Promise.all(months.slice(i,i+3).map(mes=>json('/api/sync/operacion-camiones/mensual?' + new URLSearchParams({empresa_id:'1',sucursal_id:'TODAS',anio,mes,incluir_pallets:'1',incluir_clientes:$('month').value==='ALL'?'0':'1'}))));
        if (token !== requestId) return;
        results.push(...batch);
      }
      if (token !== requestId) return;
      if (results.some(data=>!Array.isArray(data.filas))) throw new Error('La fuente no devolvió un detalle válido.');
      clientRows = results.flatMap(data=>data.clientes || []);
      rows = results.flatMap(data=>data.filas); palletRows = results.flatMap(data=>data.pallets || []); render();
      void loadComparison(token,Number(anio),months);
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
  $('export').addEventListener('click', async () => {
    $('export').disabled = true;
    try {
      await window.exportDotacionExcel({period:period(), branch:name($('branch').value), filename:`dotacion-camiones-${$('year').value}-${$('month').value}-${$('branch').value}.xlsx`});
    } catch (error) {
      $('status').className = 'error';
      $('status').textContent = 'No se pudo generar el Excel. Reintentá. ' + error.message;
    } finally { $('export').disabled = !visible.length; }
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
