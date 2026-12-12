const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ExcelJS = require('../app/static/vendor/exceljs.min.js');
let output, reductionEnabled=false;
const cell = (text, cls='', tag='TD', span=1) => ({innerText:text,className:cls,tagName:tag,colSpan:span,rowSpan:1});
const row = (cells, parent='TBODY') => ({cells,parentElement:{tagName:parent},className:''});
const detail = {rows:[row([cell('Fecha','','TH'),cell('Venta','venta-cell','TH')],'THEAD'),row([cell('01/12/2026'),cell('1.234,5','venta-cell')]),row([cell('TOTAL','','TH'),cell('1.234,5','venta-cell')],'TFOOT')]};
const comparison = {rows:[row([cell('Sucursal','','TH'),cell('Variación','','TH')],'THEAD'),row([cell('Dolores'),cell('+50,0 %')])]};
const document = {
  querySelectorAll(){return [];},
  querySelector(q){if(q==='#detail') return {closest:()=>detail};if(q==='#comparisonBody')return {closest:()=>comparison};return {textContent:'Sin registros: —'};},
  getElementById(id){if(id==='reductionTable') return reductionEnabled ? comparison : null;return id==='simulationTable' ? detail : {textContent:'Escenario +10 % · Capacidad pendiente de confirmar'};},
  createElement(){return {click(){}};}
};
const window={ExcelJS};
vm.runInNewContext(fs.readFileSync(require.resolve('../app/static/dotacion-excel.js'),'utf8'),{window,document,Blob,URL:{createObjectURL(blob){output=blob;return 'blob:test';},revokeObjectURL(){}},setTimeout(fn){fn();}});
(async()=>{
  await window.exportDotacionExcel({period:'2026-12',branch:'Dolores',filename:'test.xlsx'});
  const book=new ExcelJS.Workbook();await book.xlsx.load(await output.arrayBuffer());
  assert.deepEqual(book.worksheets.map(s=>s.name),['Resumen','Detalle diario','Comparativo','Simulador','Gráficos']);
  assert.match(book.getWorksheet('Simulador').getCell('A3').value,/Escenario \+10 %/);
  assert.equal(book.getWorksheet('Simulador').getCell('B5').value,1234.5);
  const sheet=book.getWorksheet('Detalle diario');
  assert.equal(sheet.getCell('B5').value,1234.5);
  assert.equal(sheet.getCell('B5').numFmt,'#,##0.0');
  assert.equal(sheet.getCell('B5').fill.fgColor.argb,'E5F4EC');
  assert.equal(sheet.getCell('B6').font.bold,true);
  assert.equal(sheet.getCell('A2').value,'2026-12 · Dolores');
  assert.equal(book.getWorksheet('Comparativo').getCell('B5').value,0.5);
  reductionEnabled=true;
  await window.exportDotacionExcel({period:'2026-12',branch:'Dolores',filename:'test.xlsx'});
  const reduced=new ExcelJS.Workbook();await reduced.xlsx.load(await output.arrayBuffer());
  assert.equal(reduced.getWorksheet('Ajuste de equipos').getCell('B5').value,0.5);
  console.log('OK: Excel válido, valores numéricos, filtros, colores y totales.');
})().catch(e=>{console.error(e);process.exitCode=1;});
