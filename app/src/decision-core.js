// Tarjeta de decisión: junta el laboratorio (predict) y la cata (scoreCata) de un vino y sugiere qué hacer con él.
// Son reglas explícitas y editables (REGLAS), no un modelo entrenado: la tarjeta sugiere y explica, Sergio decide.
// Lo que Sergio registra (decision en Mis vinos) servirá después para reentrenar.
const { CALIDAD_MAX, improve, percentile } = require('./model-core');
const { porcentaje } = require('./sensorial-core');

// Al cambiar una regla, sube `version`: cada decisión guardada dice con qué reglas se recomendó.
const REGLAS = {
  version: 1,
  // Probabilidad de premium de la cata: las mismas bandas de sensorial.json ("Premium probable", "En el límite")
  cata: { alta: 0.6, media: 0.35 },
  // Gama del laboratorio (cortes calibrados en model.json) → nivel
  lab: { Premium: 'alto', Bueno: 'alto', 'Estándar': 'medio', Bajo: 'bajo' },
  // Alertas que mandan a "Revisar antes de decidir"
  volatilAlta: 0.7, // g/L: la misma regla de "notas avinagradas" del perfil de sabor (model-core)
  defectos: ['defecto'], // "Reducido / defecto" en la ficha de cata
  // Con las dos fuentes y sin alertas: matriz[nivel del laboratorio][nivel de la cata]
  matriz: {
    alto: { alto: 'reserva', medio: 'joven', bajo: 'mezcla' },
    medio: { alto: 'joven', medio: 'joven', bajo: 'granel' },
  },
  soloLab: { Premium: 'reserva', Bueno: 'joven', 'Estándar': 'joven' },
  soloCata: { alto: 'reserva', medio: 'joven', bajo: 'granel' },
  // Una cata con menos secciones marcadas, o con marcas que se contradicen, baja la confianza un nivel
  cataMinSecciones: 3,
  maxRazones: 3,
  maxAcciones: 2,
};

// `soloManual`: Sergio puede elegirlo al registrar, pero decidir() nunca lo recomienda.
const DESTINOS = {
  reserva: { id: 'reserva', nombre: 'Reserva', que: 'Guardarlo para crianza y venderlo en la línea alta.' },
  joven: { id: 'joven', nombre: 'Línea joven', que: 'Embotellarlo y venderlo joven, sin crianza larga.' },
  mezcla: { id: 'mezcla', nombre: 'Candidato a mezcla', que: 'Usarlo para mejorar un corte en lugar de venderlo solo.' },
  granel: { id: 'granel', nombre: 'Granel', que: 'Venderlo a granel: no justifica embotellarlo con la marca.' },
  revisar: { id: 'revisar', nombre: 'Revisar antes de decidir', que: 'Hay una señal de alerta: repetir el análisis o la cata antes de elegir destino.' },
  descarte: { id: 'descarte', nombre: 'Descarte', que: 'No se vende ni se usa en cortes.', soloManual: true },
};
const ORDEN_DESTINOS = ['reserva', 'joven', 'mezcla', 'granel', 'revisar', 'descarte'];

const RANGO = { bajo: 0, medio: 1, alto: 2 };
const CONFIANZA = ['baja', 'media', 'alta'];
const LUZ = { alto: 'A favor', medio: 'Regular', bajo: 'Alerta' };

const num = v => String(+v.toFixed(2));
const lista = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] || '');
const etiquetas = cs => lista(cs.slice(0, 2).map(c => c.etiqueta.toLowerCase()));

// Lo que la tarjeta necesita del laboratorio. x: valores en el orden de model.features; r: predict(model, x, ...).
function labResumen(model, x, r) {
  return {
    quality: r.quality, tier: r.tier.name, isRed: r.isRed,
    pct: percentile(model, r.quality, r.isRed), // % de vinos de referencia del mismo tipo por debajo
    volatil: x[model.features.indexOf('volatile acidity')],
    recs: improve(model, x, r.isRed),
  };
}

// lab: labResumen() o null · cata: scoreCata() o null. null si no hay ninguna fuente.
function decidir({ lab = null, cata = null } = {}, reglas = REGLAS) {
  if (!lab && !cata) return null;
  const nl = lab ? reglas.lab[lab.tier] : null;
  const nc = cata ? (cata.prob >= reglas.cata.alta ? 'alto' : cata.prob >= reglas.cata.media ? 'medio' : 'bajo') : null;
  const tipo = lab?.isRed === 0 ? 'blancos' : 'tintos';

  // Alertas, en orden de gravedad
  const defecto = cata?.contribuciones.find(c => reglas.defectos.includes(c.id));
  const volatil = lab && lab.volatil >= reglas.volatilAlta;
  const alertas = [];
  if (defecto) alertas.push('La cata marca un posible defecto: conviene catarlo otra vez antes de decidir.');
  if (volatil) alertas.push(`La acidez volátil está alta (${num(lab.volatil)} g/L): riesgo de sabor avinagrado.`);
  if (nl === 'bajo') {
    alertas.push(nc === 'alto'
      ? 'La cata es buena, pero la química sale baja: conviene repetir el análisis antes de decidir.'
      : 'La química sale por debajo del promedio: conviene repetir el análisis antes de decidir.');
  }

  const id = alertas.length ? 'revisar'
    : lab && cata ? reglas.matriz[nl][nc]
      : lab ? reglas.soloLab[lab.tier]
        : reglas.soloCata[nc];

  // Acuerdo entre fuentes y confianza
  let acuerdo;
  let conf;
  if (lab && cata) {
    const d = Math.abs(RANGO[nl] - RANGO[nc]);
    acuerdo = ['coinciden', 'coinciden a medias', 'se contradicen'][d];
    conf = 2 - d;
  } else {
    acuerdo = 'una fuente';
    conf = 0;
  }
  const secciones = cata ? new Set(cata.contribuciones.map(c => c.seccion)).size : 0;
  const cataDebil = cata && (secciones < reglas.cataMinSecciones || cata.avisos.length > 0);
  if (cataDebil) conf = Math.max(0, conf - 1);
  const acuerdoTexto = {
    coinciden: 'Laboratorio y cata coinciden.',
    'coinciden a medias': 'Laboratorio y cata coinciden a medias.',
    'se contradicen': 'Laboratorio y cata no coinciden.',
    'una fuente': `Sólo hay ${lab ? 'análisis de laboratorio' : 'ficha de cata'}.`,
  }[acuerdo];

  // Razones: primero la causa del destino, luego lo que dice cada fuente
  const razones = [...alertas];
  if (!alertas.length && nl === 'alto' && nc === 'bajo') {
    razones.push('La química es buena, pero la cata no lo confirma: rinde más dentro de un corte.');
  }
  if (lab) {
    razones.push(lab.pct >= 50
      ? `La química está en el ${Math.max(1, 100 - lab.pct)} % superior de los ${tipo} de referencia.`
      : `La química supera sólo al ${lab.pct} % de los ${tipo} de referencia.`);
  }
  if (cata) {
    const p = `La cata da ${porcentaje(cata.prob)} % de probabilidad de premium`;
    razones.push(nc !== 'bajo' && cata.aFavor.length ? `${p}: ${etiquetas(cata.aFavor)}.`
      : cata.enContra.length ? `${p}; pesan en contra ${etiquetas(cata.enContra)}.`
        : `${p}.`);
  }

  const acciones = (lab?.recs ?? []).slice(0, reglas.maxAcciones).map(k => ({
    feature: k.feature, direction: k.direction, current: k.current, target: k.target, gain: k.gain, paso: k.steps[0],
  }));

  const falta = [];
  if (!lab) falta.push('El análisis de laboratorio: sin él no hay confirmación química ni acciones de proceso.');
  if (!cata) falta.push('La ficha de cata: sin ella no se sabe si el vino tiene potencial premium.');
  if (cata?.faltan.length) falta.push(`En la cata, sin marcar: ${lista(cata.faltan)}.`);
  if (cata?.avisos.length) falta.push('La cata tiene marcas que se contradicen.');

  return {
    destino: DESTINOS[id],
    confianza: CONFIANZA[conf],
    acuerdo,
    acuerdoTexto,
    fuentes: {
      lab: lab && {
        nivel: nl, valor: lab.quality, texto: `${lab.quality.toFixed(1)}/${CALIDAD_MAX} · ${lab.tier}`,
        luz: volatil ? LUZ.bajo : LUZ[nl],
      },
      cata: cata && {
        nivel: nc, valor: cata.prob, texto: `${porcentaje(cata.prob)} % premium · ${cata.nivel}`,
        luz: defecto ? LUZ.bajo : LUZ[nc],
      },
    },
    razones: razones.slice(0, reglas.maxRazones),
    acciones,
    falta,
    reglas: reglas.version,
  };
}

// Lo que se guarda con el vino en Mis vinos al registrar la decisión de Sergio
function registroDecision(d, elegido, nota = '', fecha = new Date()) {
  if (!DESTINOS[elegido]) throw new Error(`Destino desconocido: ${elegido}`);
  return {
    recomendado: d.destino.id, elegido, nota: nota.trim(), fecha: fecha.toISOString(),
    confianza: d.confianza, reglas: d.reglas,
  };
}

module.exports = { REGLAS, DESTINOS, ORDEN_DESTINOS, labResumen, decidir, registroDecision };
