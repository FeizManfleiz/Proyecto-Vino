// Autoverificación de la ficha de cata: node check-sensorial.js
const assert = require('assert');
const model = require('./src/sensorial.json');
const { scoreCata, resumenCata, porcentaje, descriptores, CONTRADICCIONES } = require('./src/sensorial-core');

// El JSON está completo y sin ids repetidos
const ds = descriptores(model);
assert.strictEqual(new Set(ds.map(d => d.id)).size, ds.length, 'ids de descriptores repetidos');
ds.forEach(d => assert.ok(d.etiqueta && d.ayuda && Number.isFinite(d.peso) && Number.isFinite(d.puntos), `descriptor incompleto: ${d.id}`));
assert.deepStrictEqual(Object.keys(model.variedades).sort(), ['BO', 'CS', 'MA', 'SY']);
CONTRADICCIONES.flat().forEach(id => assert.ok(ds.some(d => d.id === id), `contradicción con id inexistente: ${id}`));
assert.ok(model.metricas.auc_argentina > 0.85, 'el modelo debe separar premium en Argentina');

// Ficha vacía = tasa base de la variedad
const vacia = scoreCata(model, [], 'CS');
assert.ok(Math.abs(vacia.prob - vacia.base) < 1e-12);
assert.strictEqual(vacia.faltan.length, model.secciones.length);

// Un Cabernet de gran cata debe salir premium; uno plano, no
const gran = scoreCata(model, ['color_profundo', 'frutos_negros', 'mineral', 'sedoso', 'taninos_finos', 'final_largo', 'equilibrado', 'complejo', 'elegante', 'guarda'], 'CS');
const plano = scoreCata(model, ['color_ligero', 'herbaceo', 'acida', 'cuerpo_ligero', 'asperos', 'final_corto', 'simple'], 'CS');
assert.strictEqual(gran.nivel, 'Premium probable', `gran cata: ${gran.prob}`);
assert.ok(gran.prob > 0.9 && gran.puntos >= 90, `gran cata: ${gran.prob} ${gran.puntos}`);
assert.strictEqual(plano.nivel, 'No premium');
assert.ok(plano.prob < 0.05 && plano.puntos < 88, `cata plana: ${plano.prob} ${plano.puntos}`);
assert.deepStrictEqual(gran.faltan, ['Boca'], 'la gran cata no marcó nada de Boca');
assert.ok(gran.aFavor.every(c => c.peso > 0) && plano.enContra.every(c => c.peso < 0));
assert.ok(gran.contribuciones.every((c, i, a) => i === 0 || Math.abs(a[i - 1].peso) >= Math.abs(c.peso)), 'contribuciones ordenadas por impacto');

// Lo que Sergio pidió: "sedoso" sube la probabilidad; "ásperos" la baja
const conSedoso = scoreCata(model, ['frutos_negros', 'sedoso'], 'MA');
const sinSedoso = scoreCata(model, ['frutos_negros'], 'MA');
const asperos = scoreCata(model, ['frutos_negros', 'asperos'], 'MA');
assert.ok(conSedoso.prob > sinSedoso.prob && asperos.prob < sinSedoso.prob);

// Misma cata, distinta variedad: el modelo trae el ajuste por variedad
const syrah = scoreCata(model, ['pimienta', 'final_largo'], 'SY');
const bonarda = scoreCata(model, ['pimienta', 'final_largo'], 'BO');
assert.ok(syrah.prob !== bonarda.prob);

// Contradicciones y entradas inválidas
assert.strictEqual(scoreCata(model, ['final_largo', 'final_corto'], 'CS').avisos.length, 1);
assert.strictEqual(scoreCata(model, ['final_largo', 'final_largo'], 'CS').prob, scoreCata(model, ['final_largo'], 'CS').prob, 'un id repetido cuenta una vez');
assert.throws(() => scoreCata(model, ['sabroso'], 'CS'), /desconocidos/);
assert.throws(() => scoreCata(model, [], 'Merlot'), /Variedad/);

assert.strictEqual(porcentaje(gran.prob), 99);
assert.strictEqual(porcentaje(plano.prob), 1);

console.log('gran cata →', resumenCata(gran));
console.log('cata plana →', resumenCata(plano));
console.log('ficha de cata OK');
