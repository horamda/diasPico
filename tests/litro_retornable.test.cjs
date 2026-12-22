const {test}=require('node:test');
const assert=require('node:assert/strict');
const {csv}=require('../app/static/litro_retornable.js');

test('CSV conserva filtros, fracciones, sucursales y selección de mes',()=>{
  const datos={filtros:{desde:'2026-01-01',hasta:'2026-12-21',calibre:'litro',botellas_por_cajon:12},
    criterios:{documentos:'FCVTA y PRVTA',netos:'Facturados menos rechazados'},
    diario:[{fecha:'2026-11-01',sucursal:'1',sucursal_nombre:'Casa Central',cajones_facturados:10,cajones_rechazados:1,cajones_netos:9},
      {fecha:'2026-12-01',sucursal:'2',sucursal_nombre:'=Dolores; "Sur"',cajones_facturados:1.5,cajones_rechazados:0,cajones_netos:1.5}],
    mensual:[]};
  const s=csv(datos,'diario','2026-12');
  assert.ok(s.startsWith('\uFEFF'));
  assert.ok(!s.includes('2026-11-01'));
  assert.ok(s.includes('"1,5"'));
  assert.ok(s.includes('"\'=Dolores; ""Sur"""'));
  assert.ok(s.includes('"Botellas por cajón";"12"'));
});

test('consulta, muestra resumen y descarta una respuesta si cambian los filtros',async()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const elementos=new Map();
  const el=id=>{if(!elementos.has(id))elementos.set(id,{value:'',innerHTML:'',textContent:''});return elementos.get(id);};
  el('lrSucursal').value='TODAS';el('lrCalibre').value='litro';
  const respuesta={filtros:{desde:'2026-12-01',hasta:'2026-12-21',calibres_ml:[1000]},
    totales:{cajones_facturados:10,cajones_rechazados:1,cajones_netos:9},
    mensual:[],diario:[],articulos:[],criterios:{cajon:'12 botellas'},cobertura:[],sucursales:[{id:'1',nombre:'Casa Central'}]};
  let resolver,url;
  const context=vm.createContext({module:{exports:{}},document:{getElementById:el},URLSearchParams,AbortController,setTimeout,clearTimeout,
    fetch:u=>{url=u;return new Promise(resolve=>{resolver=()=>resolve({ok:true,json:async()=>respuesta});});}});
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../app/static/litro_retornable.js'),'utf8'),context);
  const api=context.module.exports;
  const carga=api.cargar();resolver();await carga;
  assert.match(url,/sucursal=TODAS/);assert.match(el('lrResultado').innerHTML,/Por mes y sucursal/);
  assert.match(el('lrResultado').innerHTML,/Netos/);assert.equal(el('lrDesde').value,'2026-12-01');
  const pendiente=api.cargar();el('lrSucursal').value='1';el('lrFiltros').onchange();resolver();await pendiente;
  assert.equal(el('lrResultado').innerHTML,'');assert.match(el('lrEstado').textContent,/Filtros modificados/);
});
