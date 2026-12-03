// Autoverificación rápida: node check.js
const assert = require('assert');
const model = require('./src/model.json');
const { CALIDAD_MAX, predict } = require('./src/model-core');

const red = predict(model, [7.4, 0.7, 0, 1.9, 0.076, 11, 34, 0.9978, 3.51, 0.56, 9.4]);
const white = predict(model, [7, 0.27, 0.36, 20.7, 0.045, 45, 170, 1.001, 3, 0.45, 8.8]);
assert.strictEqual(red.isRed, 1);
assert.strictEqual(white.isRed, 0);
assert.ok(red.quality > 4 && red.quality < 6.5, `tinto real calidad 5, predijo ${red.quality}`);
assert.strictEqual(white.flavor.dulzor, 'Semidulce'); // 20.7 g/L
assert.strictEqual(red.flavor.dulzor, 'Seco');
// La escala: 8 es lo más alto que llega un tinto en wine.csv, y la calidad nunca se sale de ella
assert.strictEqual(CALIDAD_MAX, model.dist.red.findLastIndex(n => n > 0), 'el tope es la calificación más alta de un tinto');
[1e6, -1e6].forEach(v => ['red', 'white'].forEach((_, r) => {
  const { quality } = predict(model, Array(11).fill(v), r);
  assert.ok(quality >= 0 && quality <= CALIDAD_MAX, `fuera de 0–${CALIDAD_MAX}: ${quality}`);
}));
assert.strictEqual(predict(model, [5, 0.1, 0.3, 2, 0.03, 30, 60, 0.99, 3.3, 1.5, 25], 1).quality, CALIDAD_MAX, 'un valor exagerado se queda en el tope');
const { improve } = require('./src/model-core');
const recs = improve(model, [7.4, 0.7, 0, 1.9, 0.076, 11, 34, 0.9978, 3.51, 0.56, 9.4], 1);
assert.ok(recs.length > 0 && recs.every(r => r.gain > 0), 'un tinto de calidad 5 debe tener recomendaciones que suban la calidad');
assert.ok(recs.some(r => r.feature === 'volatile acidity' && r.direction === 'Bajar'), 'acidez volátil 0.7 es alta: debe recomendar bajarla');
assert.ok(!recs.some(r => r.feature === 'density' || r.feature === 'residual sugar'));
console.log('recs', recs.map(r => `${r.direction} ${r.feature} +${r.gain.toFixed(2)}`).join(' | '));
const { percentile } = require('./src/model-core');
assert.strictEqual(percentile(model, 0, 1), 0);
assert.ok(percentile(model, CALIDAD_MAX, 1) >= 98 && percentile(model, CALIDAD_MAX, 0) >= 96, 'en el tope, casi todos quedan abajo');
assert.ok(percentile(model, 6.2, 1) > percentile(model, 5.2, 1));
assert.ok(model.cuts[0] > model.cuts[1] && model.cuts[1] > model.cuts[2], 'cortes de gama ordenados');

// Rangos del celular: mínimo y máximo de wine.csv, y ningún ejemplo debe salir marcado
const { GUIA, PRESETS, RANGES, rangeIssue, fieldIssue } = require('./src/wine-data.js');
assert.ok(GUIA.valor > 0 && GUIA.valor <= CALIDAD_MAX, 'la guía cabe en la escala');
assert.ok(!Object.keys(PRESETS).some(k => k.includes(GUIA.nombre)), 'la guía no es un ejemplo: ahí el modelo le daría otro número');
const [head, ...csv] = require('fs').readFileSync(`${__dirname}/wine.csv`, 'utf8').trim().split(/\r?\n/);
const cols = head.split(',');
const rows = csv.map(l => l.split(',')).map(v => model.features.map(f => +v[cols.indexOf(f)])).filter(x => x.every(Number.isFinite));
model.features.forEach((f, j) => {
  const col = rows.map(x => x[j]);
  assert.deepStrictEqual(RANGES[f], [Math.min(...col), Math.max(...col)], `RANGES['${f}'] debe ser el mín–máx de wine.csv`);
});
Object.entries(PRESETS).forEach(([name, xs]) => xs.forEach((v, i) => assert.strictEqual(rangeIssue(model.features[i], v), null, `${name}: ${model.features[i]} = ${v} sale fuera de rango`)));
assert.ok(rangeIssue('pH', 35) && rangeIssue('alcohol', 0), 'pH 35 y alcohol 0 deben marcarse');
assert.strictEqual(fieldIssue('pH', '3,51'), null, 'la coma decimal es válida');
assert.ok(fieldIssue('pH', ' ').bad && fieldIssue('pH', 'abc').bad && fieldIssue('pH', '-1').bad, 'vacío, texto y negativo impiden calcular');
assert.strictEqual(fieldIssue('pH', '35').bad, false, 'fuera de rango sólo avisa');

// El nombre de un ejemplo no contradice su resultado: "Tinto premium" es un tinto real de calidad 8 y sale Premium
const premium = predict(model, PRESETS['Tinto premium']);
assert.deepStrictEqual([premium.isRed, premium.tier.name], [1, 'Premium'], `"Tinto premium" sale ${premium.tier.name} (${premium.quality})`);
const suya = csv.map(l => l.split(',')).find(v => model.features.every((f, j) => +v[cols.indexOf(f)] === PRESETS['Tinto premium'][j]));
assert.deepStrictEqual([suya?.[cols.indexOf('type')], +suya?.[cols.indexOf('quality')]], ['red', 8], '"Tinto premium" debe estar en wine.csv con calidad 8');

// Velo de las fotos del celular: opacidades válidas, sin cortes duros y fundido al color liso
const { VEIL, veilLayers } = require('./src/photo-veil.js');
Object.entries(VEIL).forEach(([name, veil]) => [false, true].forEach(clipped => [false, true].forEach(narrow => {
  const layers = veilLayers(veil, { clipped, narrow });
  layers.forEach(({ stops }) => stops.forEach(([p, a], i) => {
    assert.ok(a >= 0 && a <= 1 && p >= 0 && p <= 1, `${name}: parada fuera de 0–1`);
    if (i) assert.ok(p >= stops[i - 1][0], `${name}: paradas desordenadas`);
    // sin quiebres: entre paradas vecinas la opacidad cambia poco (la curva es suave)
    if (i) assert.ok(Math.abs(a - stops[i - 1][1]) <= 0.15, `${name}: salto de opacidad ${stops[i - 1][1]} → ${a}`);
  }));
  const v = layers[0].stops;
  if (!clipped) assert.strictEqual(v[v.length - 1][1], 1, `${name}: la foto debe terminar en el color liso`);
  if (narrow) {
    const edge = layers[1].stops;
    assert.ok(edge[0][1] === 1 && edge[1][1] > 0.97, `${name}: el borde izquierdo de una foto angosta debe nacer suave del color`);
  }
  // Veil (components.js) dibuja con SVG sólo estas formas: lineal hacia abajo o a la derecha, o radial
  layers.forEach(l => assert.ok(l.type === 'radial' || (l.type === 'linear' && ['to bottom', 'to right'].includes(l.dir)), `${name}: capa ${l.type} ${l.dir}`));
})));

// Mis vinos del celular: por fecha el más reciente primero; por calificación la más alta y, si empatan, el más reciente
const { sortWines } = require('./src/mobile-logic.js');
const ws = [
  { id: 'a', quality: 6, date: '2026-01-02T10:00:00.000Z' },
  { id: 'b', quality: 7.5, date: '2026-01-01T10:00:00.000Z' },
  { id: 'c', quality: 6, date: '2026-01-03T10:00:00.000Z' },
];
assert.deepStrictEqual(sortWines(ws, 'date').map(w => w.id), ['c', 'a', 'b']);
assert.deepStrictEqual(sortWines(ws, 'quality').map(w => w.id), ['b', 'c', 'a'], 'empate de calificación: el más reciente primero');
assert.deepStrictEqual(ws.map(w => w.id), ['a', 'b', 'c'], 'sortWines no cambia la lista original');
assert.deepStrictEqual(sortWines([], 'quality'), []);

// Vinos "Sin laboratorio" (sólo ficha de cata, quality null): al final por calificación, en su lugar por fecha,
// y nunca son "tu mejor calificación"
const { bestWine } = require('./src/mobile-logic.js');
const conCata = [...ws,
  { id: 'd', quality: null, date: '2026-01-04T10:00:00.000Z', cata: { prob: 0.9 } },
  { id: 'e', quality: null, date: '2026-01-05T10:00:00.000Z', cata: { prob: 0.2 } },
];
assert.deepStrictEqual(sortWines(conCata, 'quality').map(w => w.id), ['b', 'c', 'a', 'e', 'd'], 'sin laboratorio al final, del más reciente al más antiguo');
assert.deepStrictEqual(sortWines(conCata, 'date').map(w => w.id), ['e', 'd', 'c', 'a', 'b']);
assert.strictEqual(bestWine(conCata).id, 'b', 'un vino sin calidad no es el mejor aunque su cata sea alta');
assert.strictEqual(bestWine(ws).id, 'b');
assert.strictEqual(bestWine([ws[0], ws[2]]).id, 'a', 'empate: el primero de la lista');
assert.strictEqual(bestWine(conCata.slice(3)), null, 'sólo vinos sin laboratorio: no hay mejor calificación');
assert.strictEqual(bestWine([]), null);
assert.strictEqual(bestWine([{ id: 'ej', quality: 9, ejemplo: true }, ...ws]).id, 'b', 'un vino de ejemplo no es tu mejor calificación');

// Mis vinos guarda los 50 vinos sueltos más recientes; los de un lote y los de ejemplo ni se quitan ni desplazan
const { limitWines } = require('./src/mobile-logic.js');
const sueltos = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}` }));
const deLote = Array.from({ length: 60 }, (_, i) => ({ id: `l${i}`, lote_id: 'x' }));
assert.deepStrictEqual(limitWines(sueltos, 50).map(w => w.id), sueltos.slice(0, 50).map(w => w.id), 'sin lotes, igual que antes');
assert.strictEqual(limitWines([...deLote, ...sueltos], 50).length, 110);
assert.strictEqual(limitWines([...sueltos.slice(0, 50), { id: 'e', ejemplo: true }, ...deLote], 50).length, 111);

// Nombre del PDF al compartir: sin caracteres prohibidos, con acentos, y la fecha sólo si se pide
const { pdfFileName } = require('./src/mobile-logic.js');
assert.strictEqual(pdfFileName('Guía: cómo mejorar tu vino'), 'Guía cómo mejorar tu vino.pdf');
assert.strictEqual(pdfFileName('Reporte de predicción', new Date(2026, 10, 5)), 'Reporte de predicción 2026-11-05.pdf');
assert.strictEqual(pdfFileName('a/b\\c*d?"e"<f>|g'), 'a b c d e f g.pdf');
assert.strictEqual(pdfFileName(' : '), 'Documento.pdf');

// Pestaña Mejorar: el nombre del vino que se está mejorando y lo que se ganaría aplicando todo
const { wineTitle, potentialGain } = require('./src/mobile-logic.js');
assert.strictEqual(wineTitle(null, false), 'Tu análisis', 'valores escritos a mano');
assert.strictEqual(wineTitle(null, true), 'Tu análisis');
assert.strictEqual(wineTitle({ kind: 'example', name: 'Tinto' }, false), 'Ejemplo «Tinto»');
assert.strictEqual(wineTitle({ kind: 'example', name: 'Tinto' }, true), 'Ejemplo «Tinto» · con cambios');
assert.strictEqual(wineTitle({ kind: 'wine', name: 'Merlot · 2021' }, false), 'Merlot · 2021');
assert.strictEqual(wineTitle({ kind: 'wine', name: 'Merlot · 2021' }, true), 'Merlot · 2021 · con cambios');
assert.strictEqual(potentialGain([]), 0);
assert.strictEqual(potentialGain([{ gain: 0.5 }, { gain: 0.25 }]), 0.75);
assert.ok(Math.abs(potentialGain(recs) - recs.reduce((s, k) => s + k.gain, 0)) < 1e-12, 'la misma suma que mostraba la tarjeta de mejoras');

// Tarjeta de decisión: el análisis sigue siendo el vino abierto o guardado sólo mientras no cambie nada
const { analysisSnapshot, sameSnapshot } = require('./src/mobile-logic.js');
const foto = { values: ['7.4', '0.7'], type: undefined, variedad: 'MA', marcados: new Set(['sedoso', 'final_largo']) };
const abierto = analysisSnapshot(foto);
assert.ok(sameSnapshot(abierto, analysisSnapshot({ ...foto, marcados: new Set(['final_largo', 'sedoso']) })), 'el orden de marcado no importa');
assert.ok(sameSnapshot(abierto, analysisSnapshot({ ...foto, values: [7.4, 0.7] })), 'números o texto: lo mismo');
assert.ok(!sameSnapshot(abierto, analysisSnapshot({ ...foto, values: ['7.4', '0.71'] })), 'otro valor de laboratorio');
assert.ok(!sameSnapshot(abierto, analysisSnapshot({ ...foto, type: 1 })), 'otro tipo de vino');
assert.ok(!sameSnapshot(abierto, analysisSnapshot({ ...foto, variedad: 'CS' })), 'otra variedad');
assert.ok(!sameSnapshot(abierto, analysisSnapshot({ ...foto, marcados: new Set(['sedoso']) })), 'un descriptor menos');
assert.ok(!sameSnapshot(null, abierto) && !sameSnapshot(abierto, null), 'sin vino abierto');

console.log('OK', red.quality.toFixed(2), white.quality.toFixed(2), 'Tinto premium', premium.quality.toFixed(2), '· rangos', rows.length, 'vinos');
