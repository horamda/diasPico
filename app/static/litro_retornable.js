(function(root){
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>Number(v||0).toLocaleString('es-AR',{maximumFractionDigits:4});
  function csv(datos,tipo,mes=''){
    const mensual=tipo==='mensual';
    const columnas=[mensual?'mes':'fecha','sucursal','sucursal_nombre','cajones_facturados','cajones_rechazados','cajones_netos'];
    if(mensual)columnas.push('dias_con_registro','promedio_diario_con_registro');
    const filas=datos[tipo].filter(r=>mensual||!mes||r.fecha.startsWith(mes));
    const celda=v=>{let s=typeof v==='number'?String(v).replace('.',','):String(v??'');if(typeof v==='string'&&/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    const f=datos.filtros;
    return '\uFEFF'+[
      ['LITRO RETORNABLE','Desde',f.desde,'Hasta',f.hasta,'Calibre',f.calibre,'Botellas por cajón',f.botellas_por_cajon],
      ['Criterio',datos.criterios.documentos],['Netos',datos.criterios.netos],columnas,
      ...filas.map(r=>columnas.map(c=>r[c]))
    ].map(r=>r.map(celda).join(';')).join('\r\n');
  }
  let datos=null,request=0,iniciado=false;
  const $=id=>document.getElementById(id);
  const tabla=(heads,rows)=>`<div class="lr-tabla"><table><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${heads.length}">No hay registros para esta selección.</td></tr>`}</tbody></table></div>`;
  const fila=(r,periodo,extra='')=>`<tr><td>${esc(periodo)}</td><td>${esc(r.sucursal_nombre)}</td><td>${num(r.cajones_facturados)}</td><td>${num(r.cajones_rechazados)}</td><td><b>${num(r.cajones_netos)}</b></td>${extra}</tr>`;
  function descargar(tipo){
    if(!datos)return;
    const mes=tipo==='diario'?$('lrMes').value:'';
    const url=URL.createObjectURL(new Blob([csv(datos,tipo,mes)],{type:'text/csv;charset=utf-8'}));
    const a=Object.assign(document.createElement('a'),{href:url,download:`litro_retornable_${tipo}_${mes||datos.filtros.desde||'sin_datos'}.csv`});
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function diario(){
    const mes=$('lrMes').value;
    $('lrDiario').innerHTML=tabla(['Fecha','Sucursal','Facturados','Rechazados','Netos'],datos.diario.filter(r=>!mes||r.fecha.startsWith(mes)).map(r=>fila(r,r.fecha)));
  }
  function render(){
    const d=datos, f=d.filtros, t=d.totales;
    const meses=[...new Set(d.mensual.map(r=>r.mes))].sort();
    $('lrResultado').innerHTML=`<p><b>${esc(f.desde||'Sin datos')} al ${esc(f.hasta||'Sin datos')}</b> · ${esc(f.calibres_ml.join(', '))} ml retornable · cajones equivalentes de 12 botellas.</p>
      <div class="lr-kpis">${[['Facturados',t.cajones_facturados],['Rechazados',t.cajones_rechazados],['Netos',t.cajones_netos]].map(([label,v])=>`<div>${label}<strong>${num(v)}</strong></div>`).join('')}</div>
      <p>Netos = facturados menos rechazos registrados. Las fechas sin registros no se completan con ceros; los meses pueden estar incompletos.</p>
      <div class="lr-cabecera"><h3>Por mes y sucursal</h3><button type="button" class="btn" id="lrCsvMes">Exportar mensual CSV</button></div>
      ${tabla(['Mes','Sucursal','Facturados','Rechazados','Netos','Días con registros','Promedio / día con registros'],d.mensual.map(r=>fila(r,r.mes,`<td>${r.dias_con_registro}</td><td>${num(r.promedio_diario_con_registro)}</td>`)))}
      <div class="lr-cabecera"><h3>Detalle diario</h3><label>Mes <select id="lrMes"><option value="">Todos los meses</option>${meses.map(m=>`<option value="${esc(m)}" ${m===meses.at(-1)?'selected':''}>${esc(m)}</option>`).join('')}</select></label><button type="button" class="btn" id="lrCsvDia">Exportar diario CSV</button></div><div id="lrDiario"></div>
      <details><summary>Artículos incluidos (${d.articulos.length}) y criterio de cálculo</summary><ul>${Object.values(d.criterios).map(v=>`<li>${esc(v)}</li>`).join('')}</ul>
      ${tabla(['Código','Artículo','Calibre ml','Botellas / bulto','Cajones netos'],d.articulos.map(a=>`<tr><td>${esc(a.id_articulo)}</td><td>${esc(a.descripcion)}</td><td>${a.calibre_ml}</td><td>${num(a.unidades_por_bulto)}</td><td>${num(a.cajones_netos)}</td></tr>`))}
      <p>Cobertura general de ventas cargadas: ${d.cobertura.map(c=>`${esc(c.sucursal_nombre)}: ${esc(c.desde)} al ${esc(c.hasta)}`).join(' · ')}. No certifica que la carga esté completa.</p></details>`;
    $('lrMes').onchange=diario;$('lrCsvMes').onclick=()=>descargar('mensual');$('lrCsvDia').onclick=()=>descargar('diario');diario();
  }
  function iniciar(){
    if(iniciado)return;
    iniciado=true;
    $('lrFiltros').onsubmit=e=>{e.preventDefault();cargar();};
    $('lrHistorial').onclick=()=>{$('lrDesde').value='';$('lrHasta').value='';cargar();};
    $('lrFiltros').onchange=()=>{request++;datos=null;$('lrResultado').innerHTML='';$('lrEstado').textContent='Filtros modificados. Pulsá Consultar para actualizar.';};
  }
  async function cargar(){
    iniciar();
    const actual=++request;
    const desde=$('lrDesde').value,hasta=$('lrHasta').value;
    datos=null;$('lrResultado').innerHTML='';
    if(Boolean(desde)!==Boolean(hasta)||(desde&&desde>hasta)){$('lrEstado').textContent='Completá ambas fechas y verificá el orden del período.';return;}
    const params=new URLSearchParams({sucursal:$('lrSucursal').value,calibre:$('lrCalibre').value});
    if(desde){params.set('desde',desde);params.set('hasta',hasta);}
    $('lrEstado').textContent='Consultando ventas…';
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),65000);
    try{
      const response=await fetch('/api/articulos/litro-retornable?'+params,{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      const d=await response.json();if(actual!==request)return;
      if(!response.ok)throw new Error(d.error||'No se pudo consultar el reporte.');
      datos=d;const suc=params.get('sucursal');
      $('lrSucursal').innerHTML='<option value="TODAS">Todas las sucursales</option>'+d.sucursales.map(s=>`<option value="${esc(s.id)}">${esc(s.nombre)}</option>`).join('');
      $('lrSucursal').value=suc;
      $('lrDesde').value=d.filtros.desde||'';$('lrHasta').value=d.filtros.hasta||'';
      $('lrEstado').textContent=d.diario.length?`Actualizado · ${d.diario.length} combinaciones de fecha y sucursal.`:'No hay ventas de estos artículos para los filtros elegidos.';
      render();
    }catch(e){if(actual===request)$('lrEstado').textContent=e.name==='AbortError'?'La consulta demoró demasiado. Probá un período más corto.':e.message;}
    finally{clearTimeout(timer);}
  }
  const api={cargar,csv};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.LitroRetornable=api;
})(typeof globalThis!=='undefined'?globalThis:this);
