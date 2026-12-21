const {test}=require('node:test');
const assert=require('node:assert/strict');
const vista=require('../app/rutas/static/rutas/vista.js');
const revision=require('../app/rutas/static/rutas/revision.js');
const efectividad=require('../app/rutas/static/rutas/efectividad.js');

test('normaliza espacios y acentos; localidades adicionales quedan al final',()=>{
  const entrada=['ZARATE',' nueva atlantis ','MAR DE AJÓ','GENERAL   LAVALLE','DOLORES'];
  assert.deepEqual(entrada.sort(vista.compararLocalidades),['GENERAL   LAVALLE','MAR DE AJÓ',' nueva atlantis ','DOLORES','ZARATE']);
});

test('el orden 12 a 0 prevalece sobre el nombre de la sucursal',()=>{
  const filas=[{suc:'A',loc:'NUEVA ATLANTIS'},{suc:'Z',loc:'GENERAL LAVALLE'},
    {suc:'A',loc:'DOLORES'},{suc:'B',loc:'MAR DE AJO'}];
  assert.deepEqual(filas.sort(vista.compararFilasLocalidad).map(r=>r.loc),
    ['GENERAL LAVALLE','MAR DE AJO','NUEVA ATLANTIS','DOLORES']);
});

test('resumen, revisión, efectividad y CSV mantienen el orden completo solicitado',()=>{
  const esperado=['GENERAL LAVALLE','SAN CLEMENTE DEL TUYU','LAS TONINAS','SANTA TERESITA',
    'MAR DEL TUYU','COSTA DEL ESTE','AGUAS VERDES','LA LUCILA DEL MAR','COSTA AZUL',
    'SAN BERNARDO DEL TUYU','PARAJE PAVON','MAR DE AJO','NUEVA ATLANTIS'];
  const clientes=[...esperado].reverse().map((loc,i)=>({id:i+1,n:'Cliente',loc,suc:'CASA CENTRAL',d:'MA',vis:'LU',an:false,lat:-36.7,lng:-56.7}));
  const resumen=vista.resumir(clientes,{vehiculos:[]});
  assert.deepEqual(resumen.por_localidad.map(r=>r.loc),esperado);
  assert.deepEqual(resumen.carga.MA.sin_camion.map(r=>r.loc),esperado);
  const rev=revision.analizar(clientes,{dias:21,clientes:{}},{suc:'TODAS'});
  assert.deepEqual(rev.localidades.map(r=>r.loc),esperado);
  const efe=efectividad.analizar(clientes,{desde:'2026-09-07',hasta:'2026-09-27',clientes:{}},{suc:'TODAS'});
  assert.deepEqual(efe.localidades.map(r=>r.loc),esperado);
  const csv=vista.csvLocalidades([...resumen.por_localidad].reverse());
  assert.deepEqual(csv.split('\r\n').slice(1,-1).map(l=>l.split(';')[1].replaceAll('"','')),esperado);
});
