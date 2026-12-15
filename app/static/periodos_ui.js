/* Etiquetas del período de la respuesta cargada, independientes de los filtros editados. */
window.PeriodosUI = (() => {
  const month = value => {
    const m = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
    return m ? new Date(+m[1], +m[2] - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }) : 'Sin período informado';
  };
  const day = value => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : 'Sin fecha';
  };
  const range = (from, to) => `${day(from)} al ${day(to)}`;
  const months = rows => {
    const values = [...new Set((rows || []).map(r => typeof r === 'string' ? r : r.mes).filter(Boolean))].sort();
    return values.length ? `${month(values[0])} a ${month(values.at(-1))} · ${values.length} meses mostrados` : 'Sin meses con datos';
  };
  function branch(value) {
    const options = document.getElementById('selSucursal')?.options || [];
    const option = Array.from(options).find(o => o.value === String(value));
    return option?.textContent || ({ '1': 'Casa Central', '2': 'Dolores', TODAS: 'Todas las sucursales' }[value]) || String(value || 'Sucursal no informada');
  }
  function set(ids, period, sucursal, note = '') {
    for (const id of Array.isArray(ids) ? ids : [ids]) {
      const target = document.getElementById(id);
      if (!target) continue;
      let label = document.getElementById('periodo-' + id);
      if (!label) {
        label = document.createElement('p');
        label.id = 'periodo-' + id;
        label.className = 'datos-periodo';
        const anchor = target.tagName === 'CANVAS' ? target.parentElement : target;
        anchor.before(label);
      }
      label.textContent = `Período: ${period || 'No informado'} · ${branch(sucursal)}${note ? ' · ' + note : ''}`;
      label.hidden = false;
    }
  }
  function clear(id) {
    const label = document.getElementById('periodo-' + id);
    if (label) label.hidden = true;
  }
  return { month, day, range, months, set, clear };
})();
