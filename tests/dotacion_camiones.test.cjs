const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const elements = new Map();
function get(id) {
  if (!elements.has(id)) elements.set(id, {value:id === 'branch' ? 'TODAS' : id === 'growth' ? '10' : '', handlers:{}, setAttribute(k,v){this[k]=v;}, focus(){}, addEventListener(event, fn){this.handlers[event]=fn;}});
  return elements.get(id);
}
const requests = [];
const comparisonRequests = [];
let comparisonData = {filas:[],pallets:[]};
let comparisonFailure = false;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/static/dotacion-camiones.js'),'utf8'), {
  document:{getElementById:get}, Intl, Date, URLSearchParams, setTimeout,
  fetch(url){
    if(url.includes('comparativo=1')) {
      comparisonRequests.push(url);
      return Promise.resolve({ok:!comparisonFailure,status:503,json:async()=>comparisonData});
    }
    return new Promise(resolve=>requests.push({url,resolve}));
  }
});
const respond = (i,data) => requests[i].resolve({ok:true,json:async()=>data});
const tick = () => new Promise(resolve=>setImmediate(resolve));
const row = (sucursal_id,nro_salida,camiones,personas,fecha='2026-11-02') => ({sucursal_id,nro_salida,camiones,personas,fecha,choferes:camiones,ayudantes:personas-camiones});
(async()=>{
  respond(0,{anio_mas_reciente:2026,mes_mas_reciente:11}); await tick();
  respond(1,{filas:[row('1',1,5,12),row('1',2,2,4),row('2',1,3,7),row('1',1,1,2,'2026-11-03')]}); await tick();
  assert.match(get('metrics').innerHTML,/Recargas · salidas<strong>2/);
  assert.match(get('metrics').innerHTML,/Salidas totales<strong>11/);
  assert.match(get('branches').innerHTML,/Dotación \/ día <b>7<\/b>/); // CC reparto: (12+2)/2
  assert.match(get('detail').innerHTML, /<td class="recarga-cell">—<\/td>/); // Recarga ausente, no cero
  get('branch').value='2'; get('branch').handlers.change();
  assert.doesNotMatch(get('detail').innerHTML,/Casa Central/);
  assert.match(get('metrics').innerHTML,/Salidas totales<strong>3/);
  get('month').value='10'; get('month').handlers.change();
  get('month').value='09'; get('month').handlers.change();
  respond(3,{filas:[]}); await tick();
  respond(2,{filas:[row('2',2,99,99)]}); await tick();
  assert.equal(get('results').hidden,true); // Respuesta anterior no reemplaza el mes actual
  assert.equal(get('export').disabled,true);
  get('filters').handlers.submit({preventDefault(){}});
  requests[4].resolve({ok:false,status:503}); await tick();
  assert.match(get('status').textContent,/HTTP 503/);
  assert.equal(get('results').hidden,true);
  assert.match(get('year').innerHTML,/value="2025"/);
  get('year').value='2025'; get('year').handlers.change();
  assert.match(requests[5].url,/anio=2025/);
  respond(5,{filas:[row('2',1,4,8,'2025-09-01'),row('2',2,2,3,'2025-09-01')]}); await tick();
  assert.match(get('detail').innerHTML,/01\/09\/2025/);
  assert.match(get('peopleChart').innerHTML,/Recargas: 3/);
  assert.match(get('chart').innerHTML,/sin registro/);
  get('month').value='ALL'; get('month').handlers.change();
  for(let batch=0;batch<4;batch++) {
    for(let j=0;j<3;j++) {
      const index=6+batch*3+j;
      assert.match(requests[index].url,/anio=2025/);
      respond(index,{filas:batch===0&&j===0 ? [row('2',2,7,14,'2025-01-03')] : []});
    }
    await tick();
  }
  assert.match(get('metrics').innerHTML,/Salidas totales<strong>7/);
  assert.match(get('chart').innerHTML,/Salidas por mes/);
  assert.match(get('status').textContent,/2025/);
  get('branch').value='TODAS';
  get('month').value='01'; get('month').handlers.change();
  assert.match(requests[18].url,/incluir_pallets=1/);
  respond(18,{clientes:[{fecha:'2025-01-01',sucursal_id:'TODAS',clientes_unicos:7},{fecha:'2025-01-01',sucursal_id:'1',clientes_unicos:5},{fecha:'2025-01-01',sucursal_id:'2',clientes_unicos:4}],filas:[row('1',1,4,8,'2025-01-01'),row('1',2,2,4,'2025-01-01')],pallets:[
    {fecha:'2025-01-01',sucursal_id:'1',venta:10.5,cuenta_orden:2,faltantes_venta:0,faltantes_cuenta_orden:0},
    {fecha:'2025-01-02',sucursal_id:'1',venta:3,cuenta_orden:1,faltantes_venta:0,faltantes_cuenta_orden:0},
    {fecha:'2025-01-01',sucursal_id:'2',venta:20,cuenta_orden:5,faltantes_venta:0,faltantes_cuenta_orden:0}
  ]}); await tick();
  const calendars = get('calendarGrid').innerHTML.split('<section').slice(1);
  assert.equal(calendars.length,7);
  assert.match(calendars[0],/datetime="2025-01-01">1<\/time><strong>37,5/);
  assert.match(calendars[1],/datetime="2025-01-01">1<\/time><strong>7/); // Total deduplicado, no 5 + 4
  assert.match(calendars[2],/datetime="2025-01-01">1<\/time><strong>4/);
  assert.match(calendars[3],/datetime="2025-01-01">1<\/time><strong>2/);
  assert.match(calendars[4],/datetime="2025-01-01">1<\/time><strong>8/);
  assert.match(calendars[5],/datetime="2025-01-01">1<\/time><strong>4/);
  assert.match(calendars[6],/datetime="2025-01-01">1<\/time><strong>7,0/);
  assert.match(calendars[4],/datetime="2025-01-02">2<\/time><strong>—/);
  assert.match(calendars[6],/datetime="2025-01-02">2<\/time><strong>1,0/);
  assert.match(calendars[0],/calendar-empty"><\/td><td class="calendar-empty"><\/td><td class=""><time datetime="2025-01-01"/); // Miércoles
  assert.match(calendars[0],/datetime="2025-01-31"/);
  assert.match(get('palletMetrics').innerHTML,/Pallets venta<strong>33,5/); // No duplica por salida
  assert.match(get('productivityMetrics').innerHTML,/salida<strong>1,8/); // 10.5 / 6: excluye ventas sin operación
  assert.match(get('productivityMetrics').innerHTML,/asignación<strong>0,9/); // 10.5 / 12
  assert.match(get('productivityMetrics').innerHTML,/1 de 3 días/);
  get('simulatorTab').handlers.click();
  assert.equal(get('reportPanel').hidden,true);
  assert.equal(get('simulatorTab')['aria-selected'],'true');
  assert.match(get('simulationStatus').textContent,/1 de 3 días/);
  assert.match(get('simulationBody').innerHTML,/<td>11,6<\/td><td>2,0<\/td><td>13,6<\/td><td>6,0<\/td><td>7,0<\/td><td>1,0<\/td><td>12,0<\/td><td>14,0<\/td><td>2,0<\/td>/);
  assert.match(get('simulationBody').innerHTML,/Sin base suficiente/);
  get('growth').value='0';get('growth').handlers.input();
  assert.match(get('simulationMetrics').innerHTML,/Salidas adicionales<strong>0,0/);
  get('removedTeams').value='-1';get('removedTeams').handlers.input();
  assert.match(get('reductionStatus').textContent,/Seleccioná la sucursal/);
  assert.equal(get('reductionBody').innerHTML,'');
  get('branch').value='1';get('branch').handlers.change();
  assert.match(get('reductionStatus').textContent,/1 camiones y 3 personas menos/);
  // 6 salidas - 2 participaciones = 4; 12 asignaciones - 6 = 6.
  assert.match(get('reductionBody').innerHTML,/<td>4,0<\/td><td>6,0<\/td><td>3,1<\/td><td>\+50,0 %<\/td><td>2,1<\/td><td>\+100,0 %/);
  assert.match(get('reductionBody').innerHTML,/Sin operación registrada/);
  get('removedTeams').value='-3';get('removedTeams').handlers.input();
  assert.match(get('reductionBody').innerHTML,/Ajuste incompatible/);
  assert.doesNotMatch(get('reductionBody').innerHTML,/Infinity|NaN/);
  get('removedTeams').value='1';get('removedTeams').handlers.input();
  assert.match(get('reductionStatus').textContent,/1 camiones y 3 personas más/);
  assert.match(get('reductionBody').innerHTML,/<td>8,0<\/td><td>18,0<\/td><td>1,6<\/td><td>-25,0 %<\/td><td>0,7<\/td><td>-33,3 %/);
  get('removedTeams').value='1.5';get('removedTeams').handlers.input();
  assert.match(get('reductionStatus').textContent,/ajuste entero/);
  assert.equal(get('reductionBody').innerHTML,'');
  get('removedTeams').value='0';get('removedTeams').handlers.input();
  assert.equal(get('reductionPanel').hidden,true);
  get('branch').value='TODAS';get('branch').handlers.change();
  get('growth').value='';get('growth').handlers.input();
  assert.match(get('simulationStatus').textContent,/entre 0 y 200/);
  assert.equal(get('simulationBody').innerHTML,'');
  get('growth').value='10';get('growth').handlers.input();
  get('reportTab').handlers.click();
  assert.equal(get('simulatorPanel').hidden,true);
  assert.match(get('detail').innerHTML,/02\/01\/2025/); // Dia sin dotacion
  assert.match(get('detail').innerHTML,/<td class="venta-cell">13,5<\/td><td class="cyo-cell">3,0<\/td>/); // Acumulado CC separado de Dolores
  assert.match(get('totals').innerHTML,/<td class="venta-cell">33,5<\/td><td class="cyo-cell">8,0<\/td><td class="total-cell">41,5<\/td><td class="venta-cell">33,5<\/td><td class="cyo-cell">8,0<\/td>/);
  get('branch').value='2'; get('branch').handlers.change();
  assert.match(get('palletMetrics').innerHTML,/Pallets venta<strong>20/);
  assert.match(get('calendarGrid').innerHTML,/datetime="2025-01-01">1<\/time><strong>4/);
  assert.match(get('productivityMetrics').innerHTML,/salida<strong>—/);
  assert.match(get('simulationStatus').textContent,/0 de 1 días/);
  assert.doesNotMatch(get('detail').innerHTML,/Casa Central/);
  assert.match(get('totals').innerHTML,/<td class="venta-cell">20,0<\/td><td class="cyo-cell">5,0<\/td>/);
  get('month').value='02'; get('month').handlers.change();
  assert.equal(get('simulationBody').innerHTML,'');
  respond(19,{filas:[],pallets:[{fecha:'2025-02-01',sucursal_id:'2',venta:null,cuenta_orden:2,faltantes_venta:1,faltantes_cuenta_orden:0}]}); await tick();
  assert.match(get('palletStatus').textContent,/1 líneas/);
  assert.match(get('palletMetrics').innerHTML,/Pallets venta<strong>—/);
  assert.match(get('palletMetrics').innerHTML,/Pallets cta. y orden<strong>2/);
  assert.match(get('totals').innerHTML,/<td class="venta-cell">—<\/td><td class="cyo-cell">2,0<\/td>/);
  assert.equal(get('results').hidden,false);
  assert.match(get('calendarGrid').innerHTML,/datetime="2025-02-28"/);
  assert.doesNotMatch(get('calendarGrid').innerHTML,/2025-02-29/);
  comparisonData={filas:[row('2',1,2,6,'2025-12-01')],pallets:[{fecha:'2025-12-01',sucursal_id:'2',venta:10,cuenta_orden:0}]};
  get('year').value='2026';get('month').value='12';get('month').handlers.change();
  respond(20,{filas:[row('2',1,3,9,'2026-12-01')],pallets:[{fecha:'2026-12-01',sucursal_id:'2',venta:15,cuenta_orden:2}]});await tick();
  assert.match(comparisonRequests.at(-1),/anio=2025&mes=12/);
  assert.match(get('comparisonHead').innerHTML,/<th>2025<\/th><th>2026<\/th>/);
  assert.match(get('comparisonBody').innerHTML,/Pallets venta<\/td><td>10,0<\/td><td>15,0<\/td><td>\+5,0<\/td><td class="variation-up">\+50,0 %/);
  assert.match(get('comparisonBody').innerHTML,/S\/base/);
  assert.match(get('comparisonBody').innerHTML,/Recargas · Camiones<\/td><td>—<\/td><td>—<\/td>/);
  comparisonFailure=true;
  get('filters').handlers.submit({preventDefault(){}});
  respond(21,{filas:[row('2',1,3,9,'2026-12-01')],pallets:[]});await tick();
  assert.match(get('comparisonStatus').textContent,/No se pudo consultar/);
  assert.equal(get('results').hidden,false);
  console.log('OK: reporte, pallets, totalizadores y comparativo interanual.');
  get('filters').handlers.submit({preventDefault(){}});
  respond(22,{filas:[row('2',1,3,9,'2026-12-01')],pallets:[{fecha:'2026-12-01',sucursal_id:'2',venta:0,cuenta_orden:0}]});await tick();
  assert.match(get('simulationStatus').textContent,/0 de 1 días/);
  assert.match(get('simulationBody').innerHTML,/Sin base suficiente/);
  get('growth').value='201';get('growth').handlers.input();
  assert.equal(get('simulationBody').innerHTML,'');
})().catch(error=>{console.error(error);process.exitCode=1;});
