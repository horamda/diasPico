'use strict';
(() => {
  const palette = {reparto:['EAF0FD','285BB3'],recarga:['FFF0DD','995700'],venta:['E5F4EC','197248'],cyo:['F1EAF9','71419B'],total:['E8EDF3','26364B']};
  function cellValue(text) {
    text = text.trim();
    if (/^[+−-]?\d[\d.]*,?\d*\s*%?$/.test(text)) {
      const percent = text.endsWith('%');
      const number = Number(text.replace(/\./g,'').replace(',','.').replace('−','-').replace('%','').trim());
      return {value:percent ? number/100 : number, format:percent ? '0.0%;[Red]-0.0%' : text.includes(',') ? '#,##0.0' : '#,##0'};
    }
    return {value:text};
  }
  function table(sheet, element, start) {
    const occupied = new Set();
    let row = start;
    for (const tr of element.rows) {
      let col = 1;
      for (const td of tr.cells) {
        while (occupied.has(`${row}:${col}`)) col++;
        const rs = td.rowSpan || 1, cs = td.colSpan || 1;
        if (rs > 1 || cs > 1) sheet.mergeCells(row,col,row+rs-1,col+cs-1);
        for (let r=row;r<row+rs;r++) for(let c=col;c<col+cs;c++) occupied.add(`${r}:${c}`);
        const cell = sheet.getCell(row,col), parsed = cellValue(td.innerText);
        cell.value = parsed.value;
        cell.numFmt = parsed.format || 'General';
        const group = Object.keys(palette).find(key=>td.className.includes(key));
        const colors = palette[group] || (td.tagName==='TH' ? ['E8EDF3','26364B'] : [row%2 ? 'FFFFFF':'F5F7FA','26364B']);
        cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:colors[0]}};
        cell.font = {name:'Calibri',size:11,color:{argb:colors[1]},bold:td.tagName==='TH'||tr.parentElement.tagName==='TFOOT'};
        cell.alignment = {vertical:'middle',horizontal:typeof parsed.value==='number'?'right':'left',wrapText:true};
        cell.border = {bottom:{style:'hair',color:{argb:'CBD5E1'}}};
        col += cs;
      }
      sheet.getRow(row).height = tr.className.includes('coverage') ? 55 : 32;
      row++;
    }
    return row;
  }
  function chartSnapshot(svg) {
    const clone = svg.cloneNode(true);
    [svg,...svg.querySelectorAll('*')].forEach((source,i)=>{
      const target = [clone,...clone.querySelectorAll('*')][i], style = getComputedStyle(source);
      for (const prop of ['fill','stroke','font-family','font-size','stroke-dasharray']) target.style.setProperty(prop,style.getPropertyValue(prop));
    });
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
    clone.setAttribute('width',svg.viewBox.baseVal.width);
    clone.setAttribute('height',svg.viewBox.baseVal.height);
    return {xml:new XMLSerializer().serializeToString(clone), background:getComputedStyle(document.body).backgroundColor};
  }
  async function chartImage(snapshot) {
    const url = URL.createObjectURL(new Blob([snapshot.xml],{type:'image/svg+xml;charset=utf-8'}));
    try {
      const img = new Image();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('No se pudo exportar un gráfico.'));img.src=url;});
      const canvas = document.createElement('canvas'); canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d');ctx.fillStyle=snapshot.background;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0);
      return canvas.toDataURL('image/png');
    } finally {URL.revokeObjectURL(url);}
  }
  window.exportDotacionExcel = async ({period,branch,filename}) => {
    if (!window.ExcelJS) throw new Error('La biblioteca de Excel no está disponible.');
    const book = new window.ExcelJS.Workbook();
    book.creator = 'Operación logística';
    function sheet(title, columns=8) {
      const ws=book.addWorksheet(title,{views:[{state:'frozen',ySplit:4}],pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0}});
      for(let i=1;i<=columns;i++) ws.getColumn(i).width=i===2?26:18;
      ws.mergeCells(1,1,1,columns);ws.getCell('A1').value='Dotación y camiones · '+title;
      ws.getCell('A1').font={name:'Calibri',size:18,bold:true,color:{argb:'FFFFFF'}};
      ws.getCell('A1').fill={type:'pattern',pattern:'solid',fgColor:{argb:'26364B'}};ws.getRow(1).height=36;
      ws.mergeCells(2,1,2,columns);ws.getCell('A2').value=`${period} · ${branch}`;
      return ws;
    }
    const summary=sheet('Resumen'); let r=4;
    for(const metric of document.querySelectorAll('#metrics .metric, #palletMetrics .metric, #productivityMetrics .metric')) {
      summary.mergeCells(r,1,r,4);summary.getCell(r,1).value=metric.firstChild.textContent.trim();
      const parsed=cellValue(metric.querySelector('strong').textContent);summary.getCell(r,5).value=parsed.value;summary.getCell(r,5).numFmt=parsed.format||'General';
      summary.mergeCells(r+1,1,r+1,8);summary.getCell(r+1,1).value=metric.querySelector('small').textContent;r+=3;
    }
    for(const note of document.querySelectorAll('#coverage, #palletStatus, #results > .muted, #results > .panel .muted, #reportPanel aside.notes p, #reportPanel > p.muted:last-child')) {
      summary.mergeCells(r,1,r,8);summary.getCell(r,1).value=note.textContent;summary.getCell(r,1).alignment={wrapText:true,vertical:'middle'};summary.getRow(r++).height=48;
    }
    for(const branchCard of document.querySelectorAll('#branches .branch')) {
      summary.mergeCells(r,1,r,8);summary.getCell(r,1).value=branchCard.innerText;summary.getCell(r,1).alignment={wrapText:true};summary.getRow(r++).height=140;
    }
    const detail=sheet('Detalle diario',18);
    table(detail,document.querySelector('#detail').closest('table'),4);
    detail.views=[{state:'frozen',ySplit:5,xSplit:2}];
    const comparison=sheet('Comparativo',6);
    comparison.mergeCells('A3:F3');comparison.getCell('A3').value=document.getElementById('comparisonStatus').textContent;
    let end=table(comparison,document.querySelector('#comparisonBody').closest('table'),4);
    comparison.mergeCells(end+1,1,end+1,6);comparison.getCell(end+1,1).value=document.querySelector('#comparison > p:last-child').textContent;comparison.getCell(end+1,1).alignment={wrapText:true};comparison.getRow(end+1).height=95;
    const simulationTable = document.getElementById('simulationTable');
    if (simulationTable?.rows) {
      const simulation = sheet('Simulador',14);
      simulation.mergeCells('A3:N3');simulation.getCell('A3').value=document.getElementById('simulationStatus').textContent;
      simulation.getCell('A3').alignment={wrapText:true};simulation.getRow(3).height=40;
      let line = table(simulation,simulationTable,4)+2;
      for (const note of document.querySelectorAll('#simulatorPanel .muted, #simulatorPanel aside p')) {
        simulation.mergeCells(line,1,line,14);simulation.getCell(line,1).value=note.textContent;
        simulation.getCell(line,1).alignment={wrapText:true};simulation.getRow(line++).height=45;
      }
      simulation.getColumn(13).width=34;simulation.getColumn(14).width=42;
    }
    const reductionTable = document.getElementById('reductionTable');
    if (reductionTable?.rows && !document.getElementById('reductionPanel').hidden) {
      const reduction = sheet('Ajuste de equipos',9);
      reduction.mergeCells('A3:I3');reduction.getCell('A3').value=document.getElementById('reductionStatus').textContent;
      reduction.getCell('A3').alignment={wrapText:true};reduction.getRow(3).height=48;
      let line=table(reduction,reductionTable,4)+2;
      for (const note of document.querySelectorAll('#reductionPanel > p.muted')) {
        reduction.mergeCells(line,1,line,9);reduction.getCell(line,1).value=note.textContent;
        reduction.getCell(line,1).alignment={wrapText:true};reduction.getRow(line++).height=70;
      }
      reduction.getColumn(1).width=28;reduction.getColumn(9).width=50;
    }
    // Capture the displayed report before asynchronous image conversion or filter changes.
    const charts=[...document.querySelectorAll('.chart svg')].map(svg=>({title:svg.closest('section').querySelector('h2').textContent,legend:svg.parentElement.querySelector('.legend').textContent,snapshot:chartSnapshot(svg)}));
    const graphs=sheet('Gráficos',12);let anchor=4;
    for(const chart of charts) {
      graphs.getCell(anchor,1).value=chart.title;graphs.getCell(anchor+1,1).value=chart.legend;
      const imageId=book.addImage({base64:await chartImage(chart.snapshot),extension:'png'});
      graphs.addImage(imageId,{tl:{col:0,row:anchor+2},ext:{width:1000,height:360}});anchor+=23;
    }
    const buffer=await book.xlsx.writeBuffer();
    const url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
})();
