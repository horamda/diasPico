const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync('app/static/rechazos_ui.js', 'utf8'), context);
const ui = context.window.RechazosUI;
const data = {
  base: { pedidos: 3309, hl: 5945.362, bultos: 63285.05, importe: 962677866.99 },
  completos: { pedidos: 63, pct_pedidos: 1.9, hl: 29.168, pct_hl: .49 },
  parciales: { pedidos: 190, pct_pedidos: 5.74, hl: 30.677, pct_hl: .52 },
  combinados: { pedidos: 253, pct_pedidos: 7.65, hl: 59.845, pct_hl: 1.01 },
  clientes_en_ambos: 0,
};
const cards = ui.cards(data, 'pedidos');
assert.equal(cards.length, 3);
assert.match(cards[0], /Total \/ completo/);
assert.match(cards[0], /<strong>63<\/strong>/);
assert.match(cards[0], /1,90%/);
assert.match(cards[1], /<strong>190<\/strong>/);
assert.match(cards[2], /<strong>253<\/strong>/);
assert.match(ui.render(null), /Desglose no disponible/);
assert.match(ui.render(null), /Sin base/);
assert.doesNotMatch(ui.render(null), /NaN|undefined|>0</);
assert.match(ui.note({ ...data, clientes_en_ambos: 1 }), /<b>1<\/b>/);
assert.doesNotMatch(ui.countCell(data, 'pedidos'), /%/);
const review = { ...data, inconsistentes: { comprobantes: 1, bultos: 4 }, lineas_sin_comprobante: 0 };
assert.equal(ui.cards(review, 'bultos').length, 4);
assert.match(ui.cards(review, 'bultos')[3], /En revisión/);
assert.match(ui.note(review), /marcas contradictorias/);
assert.match(ui.render(data), /Comprobantes/);
assert.doesNotMatch(ui.note(data), /se clasifican por línea/);

const app = fs.readFileSync('app/static/app.js', 'utf8');
const container = { innerHTML: '', style: {}, getContext: () => ({}) };
Object.assign(context, {
  RechazosUI: ui, document: { getElementById: () => container },
  esc: String, fmtN: String, fmtM: String, kpiGoalBadge: () => '',
});
vm.runInContext(app.slice(app.indexOf('function kpiMetricCard('), app.indexOf('function _renderTablaDiasProyeccion(')), context);
context.renderKpiGrid({ rechazos_desglose: data });
assert.match(container.innerHTML, /<strong>63<\/strong>/);
assert.match(container.innerHTML, /Total \/ completo/);
assert.match(container.innerHTML, /Parcial/);
assert.match(container.innerHTML, /Combinado/);

const charts = [];
Object.assign(context, {
  diasData: [{ fecha: '2026-11-01', rechazos_desglose: data }],
  rechazoPctCharts: {}, destroyRechazoPctCharts: () => {}, fmtPct1: String,
  Chart: function (_, config) { charts.push(config); },
});
context.window.Chart = context.Chart;
vm.runInContext(app.slice(app.indexOf('function renderRechazoPctCharts('), app.indexOf('async function selectDay(')), context);
context.renderRechazoPctCharts();
assert.equal(charts.length, 3);
assert.deepEqual(Array.from(charts[0].data.datasets, x => x.data[0]), [1.9, 5.74, 7.65]);
assert.ok(charts.every(c => c.data.datasets.length === 3));
console.log('Rejection cards, missing data, overlap note and three chart series: OK');
