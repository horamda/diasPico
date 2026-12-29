const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');

test('preview separates unknown clients, inactivity and CSV errors; filters and searches', async()=>{
  const elements={};
  const element=id=>elements[id]??=( {value:'',textContent:'',innerHTML:'',files:[{name:'bees.csv',size:100}]} );
  const rows=[
    {fila:2,cliente:'740',nombre:'BALNEARIO',actuales:'',dias:'MISA',estado:'inactivo',detalle:'Solo DOM'},
    {fila:3,cliente:'999',nombre:'',actuales:'',dias:'LU',estado:'no_encontrado',detalle:'No existe en Rutas'},
  ];
  let status='';
  const context={document:{getElementById:element},FormData:class {append(){}},window:{RUTAS_IMPORT:{},ImportUI:{esc:String,status:(el,msg)=>status=msg,toast(){},timer:()=>()=> '1 s',request:async()=>({resumen:{total:2,cambios:0,inactivo:1,no_encontrado:1},rows,token:null}),guardando(){}}}};
  vm.runInNewContext(fs.readFileSync('app/rutas/static/rutas/importar_dias.js','utf8'),context);
  await element('importForm').onsubmit({preventDefault(){}});
  assert.match(status,/1 inactivos excluidos/);
  assert.match(status,/1 no encontrados en Rutas/);
  assert.match(status,/0 errores del CSV/);
  assert.equal(element('confirmImport').disabled,true);
  element('importFilter').value='no_encontrado';
  element('importFilter').onchange();
  assert.match(element('importRows').innerHTML,/999/);
  assert.doesNotMatch(element('importRows').innerHTML,/BALNEARIO/);
  element('importFilter').value='todos';
  element('importSearch').value='solo dom';
  element('importSearch').oninput();
  assert.match(element('importRows').innerHTML,/BALNEARIO/);
  assert.doesNotMatch(element('importRows').innerHTML,/999/);
});
