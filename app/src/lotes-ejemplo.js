// "Cargar lotes de ejemplo": 3 lotes con curvas de fermentación simuladas (normal, lenta y detenida) y sus análisis y catas.
// Lo único real es el nombre de las parcelas. Todo lleva ejemplo: true (las lecturas, por su lote), así la app lo marca como
// "Ejemplo" en todas partes y lo borra junto. Las calificaciones salen de los modelos de la app, no están escritas a mano.
const model = require('./model.json');
const { predict } = require('./model-core');
const sensorial = require('./sensorial.json');
const { scoreCata } = require('./sensorial-core');

const DIA = 86400000;
const CURVA_EJEMPLO = 'Ejemplo: curva simulada, no es de la bodega.';
// Ids fijos: cargarlos dos veces no los duplica
const IDS = { normal: 'ejemplo-cs', lenta: 'ejemplo-ma', detenida: 'ejemplo-sy' };

// [densidad, °C] de cada día, desde el encubado
const CURVAS = {
  normal: [[1.096, 22], [1.088, 24.5], [1.071, 26.5], [1.05, 27.5], [1.031, 27], [1.016, 26], [1.005, 25], [0.998, 24], [0.994, 23.5]],
  lenta: [[1.094, 21], [1.09, 21.5], [1.082, 22.5], [1.071, 23], [1.06, 23], [1.05, 22.5], [1.041, 22], [1.033, 21.5], [1.026, 21], [1.02, 20.5],
    [1.014, 20.5], [1.009, 20], [1.004, 20], [0.999, 19.5], [0.995, 19.5]],
  // El tanque llega a 34 °C y la densidad se queda en 1.018
  detenida: [[1.098, 22], [1.092, 25], [1.078, 28], [1.06, 31], [1.043, 33], [1.03, 34], [1.022, 33], [1.019, 30], [1.018, 26], [1.018, 24], [1.018, 23]],
};

// Análisis en el orden de model.features, con lo marcado en la ficha de cata
const VINOS = {
  normal: [
    ['Cabernet P1 · fin de fermentación', [2026, 4, 10], [7.4, 0.58, 0.24, 3.8, 0.084, 8, 52, 0.9964, 3.58, 0.5, 12],
      ['color_profundo', 'frutos_negros', 'taninos_firmes', 'final_largo']],
    ['Cabernet P1 · 3 meses de crianza', [2026, 6, 12], [7.3, 0.58, 0.25, 3, 0.081, 14, 50, 0.9958, 3.54, 0.58, 12.2],
      ['color_profundo', 'frutos_negros', 'roble', 'taninos_firmes', 'final_largo', 'equilibrado']],
    ['Cabernet P1 · 5 meses de crianza', [2026, 9, 4], [7.2, 0.59, 0.26, 2.5, 0.078, 18, 50, 0.9953, 3.5, 0.66, 12.4],
      ['color_profundo', 'frutos_negros', 'cuerpo_completo', 'redondo', 'final_largo', 'equilibrado']],
    ['Cabernet P1 · 8 meses de crianza', [2026, 11, 13], [7.2, 0.59, 0.26, 2.3, 0.076, 21, 50, 0.995, 3.48, 0.74, 12.6],
      ['color_profundo', 'frutos_negros', 'especias', 'roble', 'cuerpo_completo', 'acidez_fresca', 'taninos_finos', 'final_largo', 'equilibrado']],
  ],
  lenta: [
    ['Malbec P4 · fin de fermentación', [2026, 5, 8], [6.8, 0.6, 0.14, 3.9, 0.092, 10, 58, 0.997, 3.66, 0.58, 11.9],
      ['color_profundo', 'frutos_negros', 'acidez_fresca', 'cuerpo_completo', 'taninos_firmes', 'final_largo']],
    ['Malbec P4 · 5 meses de crianza', [2026, 10, 16], [6.7, 0.68, 0.12, 3.8, 0.094, 6, 54, 0.9972, 3.7, 0.5, 11.7],
      ['color_profundo', 'frutos_negros', 'cuerpo_completo', 'taninos_firmes', 'final_largo']],
  ],
  detenida: [],
};

const dia = ([y, m, d], hora = 10) => new Date(y, m - 1, d, hora);

// { lotes, lecturas, vinos } con la misma forma que se guarda. Las dos primeras curvas son de la vendimia 2026; la detenida
// termina hoy (`hoy`) para que su alerta esté activa en la demostración.
function lotesEjemplo(hoy = new Date()) {
  const lote = (id, extra) => ({ id, cosecha: 2026, recipiente_tipo: 'TK', fecha_embotellado: null, ejemplo: true, ...extra });
  const inicioDetenida = new Date(hoy.getTime() - (CURVAS.detenida.length - 1) * DIA);
  const lotes = [
    lote(IDS.normal, { variedad: 'CS', parcela_id: 'P1', recipiente_num: 3, estado: 'crianza', creado: dia([2026, 3, 18]).toISOString() }),
    lote(IDS.lenta, { variedad: 'MA', parcela_id: 'P4', recipiente_num: 5, estado: 'crianza', creado: dia([2026, 3, 30]).toISOString() }),
    lote(IDS.detenida, { variedad: 'SY', parcela_id: 'P5', recipiente_num: 7, estado: 'fermentacion', creado: inicioDetenida.toISOString() }),
  ];
  const lecturas = Object.entries(CURVAS).flatMap(([k, curva]) => {
    const l = lotes.find(x => x.id === IDS[k]);
    return curva.map(([densidad, temperatura], i) => ({
      id: `${l.id}-l${i}`, lote_id: l.id, fecha: new Date(Date.parse(l.creado) + i * DIA).toISOString(), densidad, temperatura,
    }));
  });
  const vinos = Object.entries(VINOS).flatMap(([k, vs]) => {
    const l = lotes.find(x => x.id === IDS[k]);
    return vs.map(([name, fecha, values, marcados], i) => {
      const r = predict(model, values, 1);
      const c = scoreCata(sensorial, marcados, l.variedad);
      const date = dia(fecha).toISOString();
      return {
        id: `${l.id}-v${i}`, date, lote_id: l.id, ejemplo: true, name, vintage: String(l.cosecha),
        values, quality: r.quality, tier: r.tier.name, isRed: 1,
        cata: {
          variedad: l.variedad, marcados, prob: c.prob, puntos: c.puntos, margenPuntos: c.margenPuntos, nivel: c.nivel,
          modelo: sensorial.version, fecha: date,
        },
      };
    });
  });
  return { lotes, lecturas, vinos: vinos.reverse() }; // el más reciente primero, como Mis vinos
}

module.exports = { lotesEjemplo, CURVA_EJEMPLO, IDS };
