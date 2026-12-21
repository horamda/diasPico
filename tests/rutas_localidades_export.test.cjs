const {test} = require('node:test');
const assert = require('node:assert/strict');
const {filtrar,resumir,csvLocalidades} = require('../app/rutas/static/rutas/vista.js');

test('exporta el resumen filtrado y los días elegidos sin duplicar clientes en el total', () => {
  const clientes = [
    {id:1,suc:'A',loc:'Centro',d:'LUJU',lat:0,lng:0},
    {id:2,suc:'A',loc:'Centro',d:'',lat:null,lng:null},
    {id:3,suc:'B',loc:'Centro',d:'LU',lat:0,lng:0},
  ];
  const filas = resumir(filtrar(clientes,{suc:'A'}),{vehiculos:[]}).por_localidad;
  const csv = csvLocalidades(filas,['LU','JU']);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"Lunes";"Jueves"/);
  assert.match(csv, /"A";"Centro";"2";"1";"1";"1";"1"/);
  assert.match(csv, /"TOTAL";"";"2";"1";"1";"1";"1"$/);
  assert.ok(!csv.includes('"B"'));
  assert.ok(!csv.includes('Martes'));
});

test('conserva acentos y delimitadores y neutraliza fórmulas en nombres', () => {
  const csv = csvLocalidades([{suc:'=1+1',loc:'Mar; "Ajó"\nCosta',clientes:1,sin_geo:0,sin_dias:0}],[]);
  assert.match(csv, /"'=1\+1"/);
  assert.ok(csv.includes('"Mar; ""Ajó""\nCosta"'));
  assert.match(csvLocalidades([],[]), /"TOTAL";"";"0";"0";"0"$/);
});
