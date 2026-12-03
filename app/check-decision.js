// Autoverificación de la tarjeta de decisión: node check-decision.js
const assert = require('assert');
const model = require('./src/model.json');
const sensorial = require('./src/sensorial.json');
const { predict } = require('./src/model-core');
const { scoreCata } = require('./src/sensorial-core');
const { PRESETS } = require('./src/wine-data.js');
const { REGLAS, DESTINOS, ORDEN_DESTINOS, labResumen, decidir, registroDecision } = require('./src/decision-core');

// Las reglas hablan igual que la ficha y el modelo: mismas bandas de cata y mismas gamas
assert.deepStrictEqual([REGLAS.cata.alta, REGLAS.cata.media], sensorial.bandas.slice(0, 2).map(b => b.desde),
  'los umbrales de cata de REGLAS deben coincidir con las bandas de sensorial.json');
assert.deepStrictEqual(Object.keys(REGLAS.lab).sort(), ['Bajo', 'Bueno', 'Estándar', 'Premium']);
Object.values(PRESETS).forEach(x => assert.ok(REGLAS.lab[predict(model, x).tier.name], 'cada gama de predict() tiene nivel'));
assert.deepStrictEqual([...ORDEN_DESTINOS].sort(), Object.keys(DESTINOS).sort());
Object.values(DESTINOS).forEach(d => assert.ok(d.nombre && d.que, `destino incompleto: ${d.id}`));

// Laboratorio de prueba por gama (lo real se prueba al final con los ejemplos)
const recsReales = labResumen(model, PRESETS.Tinto, predict(model, PRESETS.Tinto)).recs;
const lab = (tier, extra = {}) => ({
  quality: { Premium: 7, Bueno: 6, 'Estándar': 5.3, Bajo: 4.5 }[tier], tier, isRed: 1,
  pct: { Premium: 90, Bueno: 70, 'Estándar': 45, Bajo: 15 }[tier], volatil: 0.4, recs: recsReales, ...extra,
});
const cata = ids => scoreCata(sensorial, ids, 'CS');
const C = {
  alta: cata(['color_profundo', 'frutos_negros', 'mineral', 'sedoso', 'taninos_finos', 'final_largo', 'equilibrado', 'complejo', 'elegante', 'guarda']),
  media: cata(['frutos_negros', 'roble', 'cuerpo_completo', 'taninos_finos', 'final_largo']),
  baja: cata(['color_ligero', 'herbaceo', 'acida', 'cuerpo_ligero', 'asperos', 'final_corto', 'simple']),
};
assert.ok(C.alta.prob >= 0.6 && C.media.prob >= 0.35 && C.media.prob < 0.6 && C.baja.prob < 0.35, 'catas de prueba en su banda');

// Matriz con las dos fuentes: [gama, cata, destino, confianza, acuerdo]
const casos = [
  ['Premium', 'alta', 'reserva', 'alta', 'coinciden'],
  ['Premium', 'media', 'joven', 'media', 'coinciden a medias'],
  ['Premium', 'baja', 'mezcla', 'baja', 'se contradicen'],
  ['Bueno', 'alta', 'reserva', 'alta', 'coinciden'],
  ['Bueno', 'media', 'joven', 'media', 'coinciden a medias'],
  ['Bueno', 'baja', 'mezcla', 'baja', 'se contradicen'],
  ['Estándar', 'alta', 'joven', 'media', 'coinciden a medias'],
  ['Estándar', 'media', 'joven', 'alta', 'coinciden'],
  ['Estándar', 'baja', 'granel', 'media', 'coinciden a medias'],
  ['Bajo', 'alta', 'revisar', 'baja', 'se contradicen'],
  ['Bajo', 'media', 'revisar', 'media', 'coinciden a medias'],
  ['Bajo', 'baja', 'revisar', 'alta', 'coinciden'],
];
for (const [g, c, destino, confianza, acuerdo] of casos) {
  const d = decidir({ lab: lab(g), cata: C[c] });
  assert.deepStrictEqual([d.destino.id, d.confianza, d.acuerdo], [destino, confianza, acuerdo], `${g} + cata ${c}`);
}

// Contradicciones: química buena y cata mala → mezcla; al revés → revisar. Cada una dice por qué, primero.
assert.match(decidir({ lab: lab('Premium'), cata: C.baja }).razones[0], /química es buena, pero la cata no/);
assert.match(decidir({ lab: lab('Bajo'), cata: C.alta }).razones[0], /cata es buena, pero la química sale baja/);

// Alertas: mandan a Revisar aunque todo lo demás sea bueno, y la fuente se pinta como Alerta
const avinagrado = decidir({ lab: lab('Premium', { volatil: 0.8 }), cata: C.alta });
assert.strictEqual(avinagrado.destino.id, 'revisar');
assert.match(avinagrado.razones[0], /acidez volátil está alta \(0\.8 g\/L\)/);
assert.strictEqual(avinagrado.fuentes.lab.luz, 'Alerta');
const reducido = decidir({ lab: lab('Premium'), cata: cata([...C.alta.contribuciones.map(c => c.id), 'defecto']) });
assert.strictEqual(reducido.destino.id, 'revisar');
assert.match(reducido.razones[0], /posible defecto/);
assert.strictEqual(reducido.fuentes.cata.luz, 'Alerta');

// Una sola fuente: confianza baja y siempre dice qué falta
const soloLab = decidir({ lab: lab('Premium') });
assert.deepStrictEqual([soloLab.destino.id, soloLab.confianza, soloLab.acuerdo], ['reserva', 'baja', 'una fuente']);
assert.ok(soloLab.falta.some(f => f.startsWith('La ficha de cata')) && soloLab.fuentes.cata === null);
assert.strictEqual(decidir({ lab: lab('Bueno') }).destino.id, 'joven');
assert.strictEqual(decidir({ lab: lab('Estándar') }).destino.id, 'joven');
assert.strictEqual(decidir({ lab: lab('Bajo') }).destino.id, 'revisar');
const soloCata = decidir({ cata: C.alta });
assert.deepStrictEqual([soloCata.destino.id, soloCata.confianza], ['reserva', 'baja']);
assert.ok(soloCata.falta.some(f => f.startsWith('El análisis de laboratorio')));
assert.deepStrictEqual(soloCata.acciones, [], 'sin laboratorio no hay acciones');
assert.strictEqual(decidir({ cata: C.media }).destino.id, 'joven');
assert.strictEqual(decidir({ cata: C.baja }).destino.id, 'granel');
assert.strictEqual(decidir({}), null);
assert.strictEqual(decidir({ lab: null, cata: null }), null);

// Una cata con pocas secciones o con marcas contradictorias baja la confianza un nivel y lo dice
const corta = decidir({ lab: lab('Premium'), cata: cata(['guarda', 'complejo']) });
assert.deepStrictEqual([corta.destino.id, corta.confianza], ['reserva', 'media']);
assert.ok(corta.falta.some(f => f.startsWith('En la cata, sin marcar:')));
const contradictoria = decidir({ lab: lab('Premium'), cata: cata([...C.alta.contribuciones.map(c => c.id), 'final_corto']) });
assert.strictEqual(contradictoria.confianza, 'media');
assert.ok(contradictoria.falta.includes('La cata tiene marcas que se contradicen.'));
const completa = decidir({ lab: lab('Premium'), cata: cata(['color_profundo', 'mineral', 'intenso', 'sedoso', 'final_largo', 'guarda']) });
assert.deepStrictEqual(completa.falta, [], 'con las dos fuentes completas no falta nada');

// En todas las combinaciones: nunca recomienda Descarte, ≤ 3 razones sin jerga, ≤ 2 acciones de improve() por ganancia
const JERGA = /AUC|percentil|BLIC|WSET|\bpH\b|SO₂|logit|dataset/i;
const labs = [null, ...['Premium', 'Bueno', 'Estándar', 'Bajo'].map(g => lab(g)), lab('Bueno', { volatil: 0.9 })];
const catas = [null, ...Object.values(C), cata(['defecto']), cata(['final_largo', 'final_corto'])];
let n = 0;
for (const l of labs) {
  for (const c of catas) {
    const d = decidir({ lab: l, cata: c });
    if (!l && !c) continue;
    n++;
    assert.ok(d.destino && !d.destino.soloManual, 'decidir() nunca recomienda Descarte');
    assert.ok(d.razones.length >= 1 && d.razones.length <= 3, `razones: ${d.razones.length}`);
    d.razones.forEach(t => assert.ok(!JERGA.test(t), `jerga en una razón: ${t}`));
    assert.ok(d.acciones.length <= 2);
    assert.ok(d.acciones.every((k, i, a) => i === 0 || a[i - 1].gain >= k.gain), 'acciones por ganancia');
    if (l) assert.deepStrictEqual(d.acciones.map(k => k.feature), l.recs.slice(0, 2).map(k => k.feature));
    assert.ok(['alta', 'media', 'baja'].includes(d.confianza));
    if (!l || !c) assert.strictEqual(d.confianza, 'baja', 'con una sola fuente la confianza es baja');
  }
}
assert.strictEqual(DESTINOS.descarte.soloManual, true);

// Lo que se guarda al registrar, con la confianza y la versión de las reglas
const reg = registroDecision(decidir({ lab: lab('Premium'), cata: C.alta }), 'descarte', '  Mucho riesgo este año  ', new Date('2026-12-02T15:00:00Z'));
assert.deepStrictEqual(reg, {
  recomendado: 'reserva', elegido: 'descarte', nota: 'Mucho riesgo este año', fecha: '2026-12-02T15:00:00.000Z',
  confianza: 'alta', reglas: REGLAS.version,
});
assert.throws(() => registroDecision(soloLab, 'vender'), /Destino desconocido/);

// Con los ejemplos reales: el Tinto tiene acidez volátil 0.7 (alta) → Revisar; el Blanco, Estándar → Línea joven
const real = name => decidir({ lab: labResumen(model, PRESETS[name], predict(model, PRESETS[name])) });
const tinto = real('Tinto');
assert.strictEqual(tinto.destino.id, 'revisar');
assert.strictEqual(tinto.acciones.length, 2);
assert.strictEqual(real('Blanco').destino.id, 'joven');
assert.match(real('Blanco').razones.join(' '), /blancos de referencia/);

// La demo completa, con los números que se ven: Tinto en Revisar → bajar la volátil → todas las recomendaciones → cata → Reserva
const paso = (cambios, c) => {
  const x = PRESETS.Tinto.map((v, j) => cambios[model.features[j]] ?? v);
  const r = predict(model, x, 1);
  const d = decidir({ lab: labResumen(model, x, r), cata: c });
  return [r.quality.toFixed(1), r.tier.name, d.destino.id, d.confianza, d.acuerdo];
};
const metas = Object.fromEntries(recsReales.map(k => [k.feature, k.target]));
assert.deepStrictEqual(recsReales.map(k => k.feature), ['alcohol', 'volatile acidity', 'fixed acidity', 'sulphates']);
assert.deepStrictEqual(paso({}).slice(0, 4), ['5.0', 'Bajo', 'revisar', 'baja']);
assert.deepStrictEqual(paso({ 'volatile acidity': 0.413 }).slice(0, 4), ['5.4', 'Estándar', 'joven', 'baja']);
assert.deepStrictEqual(paso(metas).slice(0, 4), ['6.1', 'Bueno', 'joven', 'baja']);
assert.deepStrictEqual(paso(metas, C.alta), ['6.1', 'Bueno', 'reserva', 'alta', 'coinciden']);

console.log(`Tinto de ejemplo → ${tinto.destino.nombre} (confianza ${tinto.confianza}): ${tinto.razones.join(' ')}`);
console.log(`Premium + gran cata → ${decidir({ lab: lab('Premium'), cata: C.alta }).razones.join(' ')}`);
console.log(`tarjeta de decisión OK (${casos.length} celdas de la matriz, ${n} combinaciones)`);
