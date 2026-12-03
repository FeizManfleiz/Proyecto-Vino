// Autoverificación de lotes, parcelas, fermentación y evolución: node check-lotes.js
const assert = require('assert');
const fs = require('fs');
const model = require('./src/model.json');
const sensorial = require('./src/sensorial.json');
const { predict } = require('./src/model-core');
const { scoreCata } = require('./src/sensorial-core');
const { decidir, labResumen, DESTINOS } = require('./src/decision-core');
const K = require('./src/lotes-core');
const { lotesEjemplo } = require('./src/lotes-ejemplo');

// ---------- Código de trazabilidad ----------
const base = { id: 'a', variedad: 'CS', cosecha: 2026, parcela_id: 'P1', recipiente_tipo: 'TK', recipiente_num: 3, estado: 'embotellado', fecha_embotellado: '2026-11-12' };
assert.strictEqual(K.generarCodigo(base), 'CS-26-P01-TK03-261112', 'el ejemplo del Plan v2');
assert.strictEqual(K.generarCodigo({ ...base, estado: 'crianza', fecha_embotellado: null }), 'CS-26-P01-TK03-PROV');
assert.strictEqual(K.generarCodigo({ ...base, estado: 'crianza' }), 'CS-26-P01-TK03-PROV', 'sin embotellar sigue provisional aunque tenga fecha');
const vacio = { variedad: null, parcela_id: null, recipiente_tipo: 'TK', recipiente_num: '', cosecha: '' };
assert.strictEqual(K.codigoParcial(vacio), '··-··-P··-TK··-PROV', 'formulario vacío');
assert.strictEqual(K.codigoParcial({ ...vacio, variedad: 'MA', cosecha: '202', recipiente_num: '0' }), 'MA-··-P··-TK··-PROV', 'año a medias y tanque 0: todavía faltan');
assert.strictEqual(K.codigoParcial({ variedad: 'CS', parcela_id: 'P1', recipiente_tipo: 'TK', recipiente_num: '3', cosecha: '2026' }), 'CS-26-P01-TK03-PROV', 'lleno: igual que generarCodigo');
assert.deepStrictEqual(K.leerCodigo('cs-26-p01-tk03-261112 '), {
  variedad: 'CS', cosecha: 2026, parcela_id: 'P1', recipiente_tipo: 'TK', recipiente_num: 3, provisional: false, fecha_embotellado: '2026-11-12',
});
assert.ok(K.leerCodigo('MA-25-P06-B12-PROV').provisional);
for (const variedad of Object.keys(K.VARIEDADES)) {
  for (const p of K.PARCELAS) {
    for (const [t, n] of [['TK', 1], ['B', 99]]) {
      const l = { ...base, variedad, parcela_id: p.id, recipiente_tipo: t, recipiente_num: n };
      const { provisional, ...leido } = K.leerCodigo(K.generarCodigo(l));
      assert.strictEqual(provisional, false);
      assert.deepStrictEqual({ ...l, ...leido }, l, `ida y vuelta: ${K.generarCodigo(l)}`);
    }
  }
}
for (const malo of ['', 'CS-26-P01-TK03', 'CS-26-P01-TK03-261112-X', 'XX-26-P01-TK03-PROV', 'CS-2026-P01-TK03-PROV', 'CS-26-P07-TK03-PROV', 'CS-26-P00-TK03-PROV',
  'CS-26-P1-TK03-PROV', 'CS-26-P01-TK00-PROV', 'CS-26-P01-T03-PROV', 'CS-26-P01-B3-PROV', 'CS-26-P01-TK03-261301', 'CS-26-P01-TK03-260230', 'CS-26-P01-TK03-251112', 'CS-26-P01-TK03-prueba']) {
  const v = K.validarCodigo(malo);
  assert.ok(!v.ok && v.error, `debe rechazar "${malo}"`);
}
assert.deepStrictEqual(K.validarCodigo('SY-26-P05-B07-PROV'), { ok: true, error: null });

const hoy = new Date(2026, 11, 2, 18);
const nuevo = { ...base, id: undefined, estado: 'fermentacion', fecha_embotellado: null };
assert.strictEqual(K.errorLote(nuevo, [], hoy), null);
assert.match(K.errorLote(nuevo, [{ ...nuevo, id: 'b' }], hoy), /Ya existe el lote CS-26-P01-TK03-PROV/);
assert.strictEqual(K.errorLote({ ...nuevo, id: 'b' }, [{ ...nuevo, id: 'b' }], hoy), null, 'no choca consigo mismo');
assert.strictEqual(K.errorLote(nuevo, [{ ...base, id: 'b' }], hoy), null, 'el tanque se reusa cuando el anterior ya se embotelló');
for (const cambio of [{ variedad: null }, { parcela_id: 'P9' }, { cosecha: 2027 }, { cosecha: NaN }, { recipiente_tipo: null }, { recipiente_num: 0 }, { recipiente_num: 100 }, { recipiente_num: 1.5 }]) {
  assert.ok(K.errorLote({ ...nuevo, ...cambio }, [], hoy), JSON.stringify(cambio));
}

// ---------- Fechas escritas a mano ----------
assert.strictEqual(K.mascaraFecha('0312'), '03/12');
assert.strictEqual(K.mascaraFecha('03122026'), '03/12/2026');
assert.strictEqual(K.mascaraFecha('03/12/20269'), '03/12/2026');
assert.strictEqual(K.leerFecha('31/02/2026'), null);
assert.strictEqual(K.escribirFecha(K.leerFecha('03/12/2026')), '03/12/2026');
assert.strictEqual(K.escribirFecha(K.deIsoDia('2026-11-12')), '12/11/2026', 'sin correrse un día por la zona horaria');
assert.deepStrictEqual(K.leerEmbotellado('02/12/2026', base, hoy), { fecha: '2026-12-02' });
assert.ok(K.leerEmbotellado('03/12/2026', base, hoy).error, 'futura');
assert.ok(K.leerEmbotellado('03/12/2025', base, hoy).error, 'anterior a la cosecha');

// ---------- Lecturas escritas a mano ----------
for (const [txt, v] of [['1.050', 1.05], ['1,050', 1.05], ['1050', 1.05], [' 994 ', 0.994], ['0.994', 0.994]]) assert.strictEqual(K.leerDensidad(txt), v, txt);
for (const txt of ['', 'abc', '10.50', '105', '2', '1.5', '0.5', '-1']) assert.strictEqual(K.leerDensidad(txt), null, `densidad "${txt}"`);
assert.strictEqual(K.leerTemperatura('24,5'), 24.5);
for (const txt of ['', '-3', '60', 'x']) assert.strictEqual(K.leerTemperatura(txt), null, `temperatura "${txt}"`);
const leida = K.leerLectura({ fecha: '01/12/2026', densidad: '1050', temperatura: '' }, [], hoy);
assert.deepStrictEqual([leida.lectura.densidad, leida.lectura.temperatura], [1.05, null], 'la temperatura es opcional');
assert.strictEqual(K.leerLectura({ fecha: '02/12/2026', densidad: '1050', temperatura: '22' }, [], hoy).lectura.fecha, hoy.toISOString(), 'la de hoy lleva la hora');
assert.strictEqual(K.leerLectura({ fecha: '03/12/2026', densidad: '1050', temperatura: '22' }, [], hoy).campo, 'fecha');
assert.strictEqual(K.leerLectura({ fecha: '01/12/2026', densidad: '10', temperatura: '22' }, [], hoy).campo, 'densidad');
assert.strictEqual(K.leerLectura({ fecha: '01/12/2026', densidad: '1050', temperatura: '99' }, [], hoy).campo, 'temperatura');
assert.strictEqual(K.leerLectura({ fecha: '01/12/2026', densidad: '1040', temperatura: '' }, [leida.lectura], hoy).campo, 'fecha', 'no dos lecturas del mismo mediodía');

// ---------- Fermentación ----------
const H = 3600000;
const t0 = Date.parse('2026-03-18T12:00:00Z');
const curva = pares => pares.map(([horas, densidad, temperatura = 25]) => ({ fecha: new Date(t0 + horas * H).toISOString(), densidad, temperatura }));
const diaria = ds => curva(ds.map((d, i) => [i * 24, d]));
const F = K.fermentacion;
const R = K.REGLAS_FERMENTACION;
assert.ok(Object.entries(R).every(([k, v]) => k === 'version' || (Number.isFinite(v.valor) && v.unidad && v.fuente)), 'cada umbral dice de dónde sale');

assert.deepStrictEqual([F([]).estado, F([]).progreso, F(undefined).estado], [null, null, null]);
assert.strictEqual(F(diaria([1.09])).etiqueta, 'Faltan lecturas');
const enCurso = F(diaria([1.095, 1.085, 1.065, 1.045]));
assert.deepStrictEqual([enCurso.estado, enCurso.terminada, enCurso.alerta, +enCurso.progreso.toFixed(6)], ['normal', false, false, 0.5]);
assert.match(enCurso.texto, /lleva 3 días y 50 %/);
const normal = F(diaria([1.095, 1.08, 1.06, 1.04, 1.02, 1.005, 0.998, 0.995]));
assert.deepStrictEqual([normal.estado, normal.terminada, normal.progreso, normal.dias, normal.desde], ['normal', true, 1, 7, null]);
assert.strictEqual(F([...diaria([1.095, 1.06, 1.02, 0.994])].reverse()).progreso, 1, 'lecturas desordenadas');
assert.strictEqual(F(diaria([1.095, 1.05, 1.02, 0.994, 0.993, 0.993, 0.993])).dias, 3, 'las lecturas después de terminar no alargan la fermentación');

// Lenta: el día 10 exacto todavía no; después sí, aunque siga bajando. Del 7 al 10 sólo avisa.
const baja = (n, d = 0.006) => diaria(Array.from({ length: n + 1 }, (_, i) => 1.095 - i * d));
assert.deepStrictEqual([F(baja(6)).vigilar, F(baja(7)).vigilar, F(baja(10)).vigilar, F(baja(10)).estado], [false, true, true, 'normal']);
const lenta = F(baja(11));
assert.deepStrictEqual([lenta.estado, lenta.alerta, lenta.vigilar, lenta.puntos[lenta.desde].dia], ['lenta', true, false, 11]);
const fueLenta = F(baja(17));
assert.deepStrictEqual([fueLenta.estado, fueLenta.terminada, fueLenta.alerta, fueLenta.puntos[fueLenta.desde].dia], ['lenta', true, false, 11], 'terminó pero tardó: no es una alerta de hoy');

// Detenida: 48 h sin bajar más de una marca (0.001) por encima de 0.995
const meseta = h => F(curva([[0, 1.095], [24, 1.07], [48, 1.045], [72, 1.02], [72 + h, 1.02]]));
assert.deepStrictEqual([meseta(47).estado, meseta(48).estado], ['normal', 'detenida']);
const unaMarca = F(diaria([1.095, 1.07, 1.045, 1.018, 1.018, 1.017]));
assert.deepStrictEqual([unaMarca.estado, unaMarca.desde, unaMarca.alerta], ['detenida', 3, true], '1.018 − 1.017 cuenta como una marca, sin ruido de coma flotante');
assert.strictEqual(F(diaria([1.095, 1.07, 1.045, 1.02, 1.0185, 1.017])).estado, 'normal', 'baja poco, pero sigue bajando');
assert.strictEqual(F(diaria([1.095, 1.06, 1.02, 0.994, 0.994, 0.994])).estado, 'normal', 'una meseta en seco es que ya terminó');
assert.strictEqual(F([...baja(11), ...curva([[288, 1.029], [336, 1.029]])]).estado, 'detenida', 'detenida pesa más que lenta');
// Arranque: 2 días sin bajar no es alarma; 3, sí
assert.strictEqual(F(diaria([1.095, 1.095, 1.095])).estado, 'normal');
const noArranca = F(diaria([1.095, 1.095, 1.095, 1.095]));
assert.deepStrictEqual([noArranca.estado, noArranca.desde], ['detenida', 0]);
assert.match(noArranca.texto, /No ha arrancado/);
// Datos dañados: se ignoran, y nunca sale NaN
const raro = F([...diaria([1.095, 1.05]), { fecha: 'x', densidad: 1 }, { fecha: new Date(t0).toISOString(), densidad: null }]);
assert.strictEqual(raro.puntos.length, 2);
assert.ok([enCurso, normal, lenta, fueLenta, unaMarca, noArranca, raro].every(f => !/NaN|undefined|null/.test(f.texto + K.textoCurva(f))));
assert.strictEqual(F(diaria([0.994, 0.993])).progreso, 1, 'un vino que ya llegó seco');
assert.match(K.textoCurva(F(curva([[0, 1.09, null], [24, 1.08, null]]))), /2 lecturas\. Va normal/, 'sin temperatura no se menciona');

// La densidad de 0.995 sale de wine.csv: tintos con 4 g/L de azúcar y 13 % vol
const filas = fs.readFileSync(require.resolve('./wine.csv'), 'utf8').trim().split(/\r?\n/).map(l => l.split(','));
const col = n => filas[0].indexOf(n);
const tintos = filas.slice(1).filter(f => f[0] === 'red').map(f => [+f[col('residual sugar')], +f[col('alcohol')], +f[col('density')]]);
assert.strictEqual(tintos.length, 1599);
const X = tintos.map(([a, b]) => [1, a, b]);
const M = [0, 1, 2].map(i => [...[0, 1, 2].map(j => X.reduce((s, x) => s + x[i] * x[j], 0)), X.reduce((s, x, k) => s + x[i] * tintos[k][2], 0)]);
for (let i = 0; i < 3; i++) {
  const p = M[i][i];
  M[i] = M[i].map(v => v / p);
  for (let k = 0; k < 3; k++) {
    const f = M[k][i];
    if (k !== i) M[k] = M[k].map((v, j) => v - f * M[i][j]);
  }
}
const densidadA = (azucar, alcohol) => M[0][3] + M[1][3] * azucar + M[2][3] * alcohol;
assert.strictEqual(densidadA(R.azucarSeco.valor, 13).toFixed(3), R.densidadSeca.valor.toFixed(3), 'densidadSeca debe salir de wine.csv');

// ---------- Evolución ----------
const vino = (dia, quality, prob, extra = {}) => ({ id: `v${dia}`, date: new Date(t0 + dia * 24 * H).toISOString(), lote_id: 'a', quality, ...(prob != null && { cata: { prob } }), ...extra });
const E = K.evolucion;
assert.deepStrictEqual([E([]).calidad.ultimo, E([]).calidad.tendencia], [null, null]);
assert.deepStrictEqual([E([vino(1, 6)]).calidad.ultimo, E([vino(1, 6)]).calidad.tendencia], [6, null], 'con una medición no hay tendencia');
const sube = E([vino(9, 6.5, 0.8), vino(1, 5.9, 0.4), vino(5, 6.1, 0.6)]);
assert.deepStrictEqual([sube.calidad.tendencia, sube.calidad.cambio, sube.premium.tendencia, sube.premium.ultimo], ['sube', 0.6, 'sube', 80], 'ordena por fecha');
assert.deepStrictEqual([E([vino(1, 6), vino(2, 6.2)]).calidad.tendencia, E([vino(1, 6), vino(2, 6.3)]).calidad.tendencia, E([vino(1, 6.3), vino(2, 6)]).calidad.tendencia], ['estable', 'sube', 'baja']);
assert.deepStrictEqual([E([vino(1, null, 0.5), vino(2, null, 0.54)]).premium.tendencia, E([vino(1, null, 0.5), vino(2, null, 0.45)]).premium.tendencia], ['estable', 'baja']);
const gira = E([vino(1, 5), vino(2, 7), vino(3, 6)]).calidad;
assert.deepStrictEqual([gira.tendencia, gira.gira], ['sube', 'baja'], 'subió en total, pero la última bajó');
const separadas = E([vino(1, 6, null), vino(2, null, 0.7)]);
assert.deepStrictEqual([separadas.calidad.puntos.length, separadas.premium.puntos.length], [1, 1], 'sin laboratorio o sin cata, cada serie va por su lado');

// ---------- Resumen por parcela ----------
const [P1, P2] = K.PARCELAS;
const L = (id, extra = {}) => ({ ...nuevo, id, creado: new Date(t0).toISOString(), ...extra });
const destinoDe = w => w.destino ?? null;
const vacia = K.resumenParcela(P2, { lotes: [L('a')], lecturas: [], vinos: [], destinoDe });
assert.deepStrictEqual([vacia.n, vacia.premium, vacia.destinos, vacia.decididos, vacia.ejemplo], [0, null, {}, 0, false]);
const dec = (elegido, fecha) => ({ decision: { elegido, fecha } });
const datos = {
  lotes: [L('a'), L('b', { recipiente_num: 4 }), L('e', { recipiente_num: 5, ejemplo: true })],
  lecturas: diaria([1.095, 1.07, 1.045, 1.02, 1.02, 1.02]).map(l => ({ ...l, lote_id: 'b' })),
  vinos: [
    vino(1, 6, 0.1, { destino: 'granel', ...dec('granel', '2026-04-01') }),
    vino(5, 6.5, 0.8, { destino: 'reserva', ...dec('reserva', '2026-05-01') }),
    { ...vino(3, 6, 0.6, { destino: 'joven' }), lote_id: 'b' },
    { ...vino(3, 9, 0.99, { destino: 'reserva' }), lote_id: 'e' },
    { ...vino(4, 9, 0.99), lote_id: undefined },
  ],
  destinoDe,
};
const r1 = K.resumenParcela(P1, datos);
assert.deepStrictEqual([r1.n, r1.premium, r1.conCata, r1.alertas, r1.ejemplo, r1.otrosEjemplos], [2, 70, 2, 1, false, 1], 'promedia la última cata de cada lote real; el de ejemplo no cuenta');
assert.deepStrictEqual([r1.destinos, r1.decisiones, r1.decididos], [{ reserva: 1, joven: 1 }, { reserva: 1 }, 1]);
const soloEjemplo = K.resumenParcela(P1, { ...datos, lotes: [datos.lotes[2]] });
assert.deepStrictEqual([soloEjemplo.n, soloEjemplo.premium, soloEjemplo.ejemplo], [1, 99, true]);

// ---------- Mapa ----------
assert.deepStrictEqual(K.PARCELAS.map(p => p.id), ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
K.PARCELAS.forEach(p => {
  assert.ok(p.definicion === 'provisional' && p.clase_suelo === null);
  assert.ok(p.contorno.every(([x, y]) => x >= 0 && x <= K.MAPA.ancho && y >= 0 && y <= K.MAPA.alto), `${p.id} dentro del mapa`);
});
// La posición relativa de la imagen de Sergio
const c = Object.fromEntries(K.PARCELAS.map(p => [p.id, K.centro(p.contorno)]));
assert.ok(c.P5[0] < c.P6[0] && c.P5[1] < c.P4[1] && c.P6[1] < c.P1[1] && c.P1[1] < c.P2[1] && c.P2[1] < c.P3[1] && c.P4[0] < c.P2[0]);
assert.ok(K.zona(K.PARCELAS[5].contorno).w < K.zona(K.PARCELAS[4].contorno).w / 1.8, 'P6 es la angosta');
// Las zonas que se tocan cubren su parcela, y el centro de cada parcela cae sólo en la suya
const dentro = ([x, y], z) => {
  const g = (K.MAPA.giro * Math.PI) / 180;
  const [dx, dy] = [x - z.cx, y - z.cy];
  return Math.abs(dx * Math.cos(g) + dy * Math.sin(g)) <= z.w / 2 && Math.abs(dy * Math.cos(g) - dx * Math.sin(g)) <= z.h / 2;
};
K.PARCELAS.forEach(p => {
  assert.deepStrictEqual(K.PARCELAS.filter(q => dentro(c[p.id], K.zona(q.contorno))).map(q => q.id), [p.id]);
  const z = K.zona(p.contorno);
  p.contorno.forEach(([x, y]) => assert.ok(dentro([x + (z.cx - x) * 0.01, y + (z.cy - y) * 0.01], z), `la zona cubre todo ${p.id}`));
});

// ---------- Lotes de ejemplo, con los modelos reales ----------
const ej = lotesEjemplo(hoy);
const total = ej.lotes.map(l => K.resumenLote(l, ej));
assert.deepStrictEqual(total.map(r => r.codigo), ['CS-26-P01-TK03-PROV', 'MA-26-P04-TK05-PROV', 'SY-26-P05-TK07-PROV']);
assert.deepStrictEqual(total.map(r => [r.fermentacion.estado, r.fermentacion.terminada, r.fermentacion.alerta]), [['normal', true, false], ['lenta', true, false], ['detenida', false, true]]);
assert.deepStrictEqual(total.map(r => r.evolucion.calidad.tendencia), ['sube', 'estable', null]);
assert.deepStrictEqual(total.map(r => r.evolucion.calidad.puntos.map(p => p.v)), [[5.9, 6, 6.1, 6.2], [5.8, 5.6], []], 'los números de la demo');
assert.deepStrictEqual(total.map(r => r.vinos.length), [4, 2, 0]);
const tarjeta = w => decidir({ lab: labResumen(model, w.values, predict(model, w.values, w.isRed)), cata: scoreCata(sensorial, w.cata.marcados, w.cata.variedad) });
assert.deepStrictEqual([tarjeta(total[0].ultimo).destino.id, tarjeta(total[0].ultimo).confianza], ['reserva', 'alta']);
assert.strictEqual(tarjeta(total[1].ultimo).destino.id, 'joven');
// P1 contra P4, la comparación de la demo
const deParcela = id => K.resumenParcela(K.PARCELAS.find(p => p.id === id), { ...ej, destinoDe: w => tarjeta(w).destino.id });
assert.deepStrictEqual(['P1', 'P4'].map(id => [deParcela(id).premium, deParcela(id).destinos]), [[72, { reserva: 1 }], [39, { joven: 1 }]]);
ej.vinos.forEach(w => assert.ok(DESTINOS[tarjeta(w).destino.id] && w.ejemplo && w.lote_id && Date.parse(w.date) < hoy));
assert.ok(ej.lotes.every(l => l.ejemplo && !K.errorLote(l, ej.lotes, hoy)));
assert.ok(ej.lecturas.every(l => Date.parse(l.fecha) <= hoy), 'ninguna lectura en el futuro');
const ids = [...ej.lotes, ...ej.lecturas, ...ej.vinos].map(x => x.id);
assert.strictEqual(new Set(ids).size, ids.length, 'ids únicos');

// ---------- Avisos ----------
assert.strictEqual(K.avisoLote(null, { variedad: 'MA' }), null);
assert.strictEqual(K.avisoLote(base, { variedad: 'CS', isRed: 1 }), null);
assert.match(K.avisoLote(base, { variedad: 'MA', isRed: 1 }), /cata es de Malbec y el lote es de Cabernet/);
assert.match(K.avisoLote(base, { isRed: 0 }), /blanco/);

console.log('OK lotes: código de trazabilidad, fermentación, evolución, parcelas y ejemplos verificados');
