const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const elements = new Map();
function get(id) {
  if (!elements.has(id)) elements.set(id, {value:id === 'branch' ? 'TODAS' : '', handlers:{}, addEventListener(event, fn){this.handlers[event]=fn;}});
  return elements.get(id);
}
const requests = [];
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/static/dotacion-camiones.js'),'utf8'), {
  document:{getElementById:get}, Intl, Date, URLSearchParams, setTimeout,
  fetch(url){return new Promise(resolve=>requests.push({url,resolve}));}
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
  respond(18,{filas:[row('1',1,4,8,'2025-01-01'),row('1',2,2,4,'2025-01-01')],pallets:[
    {fecha:'2025-01-01',sucursal_id:'1',venta:10.5,cuenta_orden:2,faltantes_venta:0,faltantes_cuenta_orden:0},
    {fecha:'2025-01-02',sucursal_id:'1',venta:3,cuenta_orden:1,faltantes_venta:0,faltantes_cuenta_orden:0},
    {fecha:'2025-01-01',sucursal_id:'2',venta:20,cuenta_orden:5,faltantes_venta:0,faltantes_cuenta_orden:0}
  ]}); await tick();
  assert.match(get('palletMetrics').innerHTML,/Pallets venta<strong>33,5/); // No duplica por salida
  assert.match(get('detail').innerHTML,/02\/01\/2025/); // Dia sin dotacion
  assert.match(get('detail').innerHTML,/<td class="venta-cell">13,5<\/td><td class="cyo-cell">3,0<\/td>/); // Acumulado CC separado de Dolores
  assert.match(get('totals').innerHTML,/<td class="venta-cell">33,5<\/td><td class="cyo-cell">8,0<\/td><td class="total-cell">41,5<\/td><td class="venta-cell">33,5<\/td><td class="cyo-cell">8,0<\/td>/);
  get('branch').value='2'; get('branch').handlers.change();
  assert.match(get('palletMetrics').innerHTML,/Pallets venta<strong>20/);
  assert.doesNotMatch(get('detail').innerHTML,/Casa Central/);
  assert.match(get('totals').innerHTML,/<td class="venta-cell">20,0<\/td><td class="cyo-cell">5,0<\/td>/);
  get('month').value='02'; get('month').handlers.change();
  respond(19,{filas:[],pallets:[{fecha:'2025-02-01',sucursal_id:'2',venta:null,cuenta_orden:2,faltantes_venta:1,faltantes_cuenta_orden:0}]}); await tick();
  assert.match(get('palletStatus').textContent,/1 líneas/);
  assert.match(get('palletMetrics').innerHTML,/Pallets venta<strong>—/);
  assert.match(get('palletMetrics').innerHTML,/Pallets cta. y orden<strong>2/);
  assert.match(get('totals').innerHTML,/<td class="venta-cell">—<\/td><td class="cyo-cell">2,0<\/td>/);
  assert.equal(get('results').hidden,false);
  console.log('OK: recargas, promedios, sucursales, datos ausentes, concurrencia y errores.');
})().catch(error=>{console.error(error);process.exitCode=1;});
