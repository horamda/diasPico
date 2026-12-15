/* Presentación compartida: nunca infiere el conteo parcial restando completos. */
window.RechazosUI = (() => {
  const tipos = [['completos', 'Total / completo'], ['parciales', 'Parcial'], ['combinados', 'Combinado']];
  const labels = { bultos: 'Bultos', hl: 'HL', pedidos: 'Clientes/día', comprobantes: 'Comprobantes', importe: 'Importe neto' };
  const visibleTipos = data => (data?.inconsistentes?.comprobantes || data?.lineas_sin_comprobante)
    ? [...tipos, ['inconsistentes', 'En revisión']] : tipos;
  const number = (v, digits = 2) => v == null ? '—' : Number(v).toLocaleString('es-AR', { maximumFractionDigits: digits });
  const value = (v, key) => v == null ? '—' : (key === 'importe' ? '$ ' : '') + number(v, key === 'pedidos' ? 0 : key === 'hl' ? 3 : 2);
  const pct = v => v == null ? 'Sin base' : Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  function cards(data, key) {
    return visibleTipos(data).map(([type, label]) => `<div class="rec-card rec-${type}">
      <div class="rec-label">${label}</div><strong>${value(data?.[type]?.[key], key)}</strong>
      <span>${pct(data?.[type]?.['pct_' + key])}</span>
      ${type === 'completos' ? '<small>Criterio del Excel mensual</small>' : ''}
      </div>`);
  }
  function note(data) {
    return `<p class="rec-note">Sólo mercadería y motivos habilitados para logística; sin remitos ni comodatos.
      Cada comprobante se clasifica una sola vez, respetando empresa, sucursal, documento, letra, serie y número.
      Un cliente puede tener comprobantes diferentes el mismo día.
      ${data ? `<b>${number(data.clientes_en_ambos, 0)}</b> clientes/día tienen comprobantes completos y otros parciales.` : 'Desglose no disponible.'}
      Combinado incluye todos los rechazos computables, también los pendientes de revisión.
      Los porcentajes usan la base del período; no se suman porcentajes de clientes.
      ${data?.inconsistentes?.comprobantes || data?.lineas_sin_comprobante ? `<strong>ATENCIÓN: ${number(data.inconsistentes?.comprobantes || 0, 0)} comprobantes con marcas contradictorias y ${number(data.lineas_sin_comprobante || 0, 0)} líneas sin identificación. No se incluyen en completos ni parciales.</strong>` : ''}</p>`;
  }
  function render(data, keys = ['bultos', 'hl', 'comprobantes', 'pedidos', 'importe']) {
    return `<section class="rec-panel"><h3>Rechazos por tipo</h3>${note(data)}${keys.map(key =>
      `<div class="rec-metric"><h4>${labels[key]} <small>Base: ${value(data?.base?.[key], key)}</small></h4>
       <div class="rec-grid">${cards(data, key).join('')}</div></div>`).join('')}
       ${data?.rmcyo ? `<details><summary>Ver rechazos RMCYO por tipo</summary>${render(data.rmcyo, keys)}</details>` : ''}</section>`;
  }
  function cell(data, key) {
    if (!data) return '—';
    return visibleTipos(data).map(([type, label]) => `<div class="rec-cell"><b>${label}:</b> ${value(data[type]?.[key], key)} · ${pct(data[type]?.['pct_' + key])}</div>`).join('');
  }
  function countCell(data, key) {
    if (!data) return '—';
    return visibleTipos(data).map(([type, label]) => `<div class="rec-cell"><b>${label}:</b> ${value(data[type]?.[key], key)}</div>`).join('');
  }
  return { cards, note, render, cell, countCell };
})();
