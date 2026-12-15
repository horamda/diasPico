/* Presentación compartida: nunca infiere el conteo parcial restando completos. */
window.RechazosUI = (() => {
  const tipos = [['completos', 'Total / completo'], ['parciales', 'Parcial'], ['combinados', 'Combinado']];
  const labels = { bultos: 'Bultos', hl: 'HL', pedidos: 'Clientes/día', importe: 'Importe neto' };
  const number = (v, digits = 2) => v == null ? '—' : Number(v).toLocaleString('es-AR', { maximumFractionDigits: digits });
  const value = (v, key) => v == null ? '—' : (key === 'importe' ? '$ ' : '') + number(v, key === 'pedidos' ? 0 : key === 'hl' ? 3 : 2);
  const pct = v => v == null ? 'Sin base' : Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  function cards(data, key) {
    return tipos.map(([type, label]) => `<div class="rec-card rec-${type}">
      <div class="rec-label">${label}</div><strong>${value(data?.[type]?.[key], key)}</strong>
      <span>${pct(data?.[type]?.['pct_' + key])}</span>
      ${type === 'completos' ? '<small>Criterio del Excel mensual</small>' : ''}
      </div>`);
  }
  function note(data) {
    return `<p class="rec-note">Sólo motivos habilitados para logística. Total/completo y parcial se clasifican por línea.
      Combinado incluye ambos tipos, sin duplicar clientes/día.
      ${data ? `<b>${number(data.clientes_en_ambos, 0)}</b> clientes/día aparecen en ambos grupos.` : 'Desglose no disponible.'}
      Los porcentajes usan la base del período; no se suman los porcentajes de clientes.</p>`;
  }
  function render(data, keys = ['bultos', 'hl', 'pedidos', 'importe']) {
    return `<section class="rec-panel"><h3>Rechazos por tipo</h3>${note(data)}${keys.map(key =>
      `<div class="rec-metric"><h4>${labels[key]} <small>Base: ${value(data?.base?.[key], key)}</small></h4>
       <div class="rec-grid">${cards(data, key).join('')}</div></div>`).join('')}
       ${data?.rmcyo ? `<details><summary>Ver rechazos RMCYO por tipo</summary>${render(data.rmcyo, keys)}</details>` : ''}</section>`;
  }
  function cell(data, key) {
    if (!data) return '—';
    return tipos.map(([type, label]) => `<div class="rec-cell"><b>${label}:</b> ${value(data[type]?.[key], key)} · ${pct(data[type]?.['pct_' + key])}</div>`).join('');
  }
  function countCell(data, key) {
    if (!data) return '—';
    return tipos.map(([type, label]) => `<div class="rec-cell"><b>${label}:</b> ${value(data[type]?.[key], key)}</div>`).join('');
  }
  return { cards, note, render, cell, countCell };
})();
