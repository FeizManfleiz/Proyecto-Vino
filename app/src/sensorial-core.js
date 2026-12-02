// Ficha de cata → probabilidad de vino premium (≥ 90 puntos de crítico).
// El modelo vive en sensorial.json (lo genera scripts/sensorial_export.py); aquí solo se evalúa, sin servidor.

// Pares que no pueden marcarse juntos: la ficha avisa en vez de calcular a ciegas.
const CONTRADICCIONES = [
  ['final_largo', 'final_corto'],
  ['cuerpo_completo', 'cuerpo_ligero'],
  ['color_profundo', 'color_ligero'],
  ['taninos_finos', 'asperos'],
  ['sedoso', 'asperos'],
  ['complejo', 'simple'],
  ['elegante', 'simple'],
];

// Porcentaje para mostrar: nunca 0 % ni 100 %; el modelo no da certezas (en Argentina, la banda alta acierta ~90 %).
const porcentaje = prob => Math.min(99, Math.max(1, Math.round(prob * 100)));

const descriptores = model => model.secciones.flatMap(s => s.descriptores.map(d => ({ ...d, seccion: s.id, seccionTitulo: s.titulo })));

// marcados: arreglo o Set de ids; variedad: 'CS' | 'MA' | 'BO' | 'SY'.
function scoreCata(model, marcados, variedad) {
  const todos = descriptores(model);
  const porId = new Map(todos.map(d => [d.id, d]));
  const sel = [...new Set(marcados)];
  const desconocidos = sel.filter(id => !porId.has(id));
  if (desconocidos.length) throw new Error(`Descriptores desconocidos: ${desconocidos.join(', ')}`);
  const v = model.variedades[variedad];
  if (!v) throw new Error(`Variedad desconocida: ${variedad}`);

  const elegidos = sel.map(id => porId.get(id));
  const z = model.intercepto + v.peso + elegidos.reduce((s, d) => s + d.peso, 0);
  const prob = 1 / (1 + Math.exp(-z));
  const base = 1 / (1 + Math.exp(-(model.intercepto + v.peso)));
  const crudo = model.puntos_base + v.puntos + elegidos.reduce((s, d) => s + d.puntos, 0);
  const puntos = Math.round(Math.min(100, Math.max(80, crudo)));

  const contribuciones = elegidos
    .map(d => ({ id: d.id, etiqueta: d.etiqueta, seccion: d.seccion, peso: d.peso, efecto: d.peso >= 0 ? 'sube' : 'baja' }))
    .sort((a, b) => Math.abs(b.peso) - Math.abs(a.peso));
  const set = new Set(sel);
  const avisos = CONTRADICCIONES
    .filter(([a, b]) => set.has(a) && set.has(b))
    .map(([a, b]) => `Marcaste "${porId.get(a).etiqueta}" y "${porId.get(b).etiqueta}" a la vez; revisa cuál describe mejor el vino.`);
  const faltan = model.secciones.filter(s => !s.descriptores.some(d => set.has(d.id))).map(s => s.titulo);

  return {
    prob,
    base,
    puntos,
    margenPuntos: Math.round(model.metricas.mae_puntos_argentina),
    nivel: model.bandas.find(b => prob >= b.desde).nivel,
    contribuciones,
    aFavor: contribuciones.filter(c => c.peso > 0).slice(0, 3),
    enContra: contribuciones.filter(c => c.peso < 0).slice(0, 3),
    avisos,
    faltan,
  };
}

// Frase corta para la tarjeta de decisión y el PDF.
function resumenCata(r) {
  const lista = xs => xs.map(c => c.etiqueta.toLowerCase()).join(', ');
  const partes = [`${r.nivel}: ${porcentaje(r.prob)} % de probabilidad de premium (≈ ${r.puntos} ± ${r.margenPuntos} pts).`];
  if (r.aFavor.length) partes.push(`A favor: ${lista(r.aFavor)}.`);
  if (r.enContra.length) partes.push(`En contra: ${lista(r.enContra)}.`);
  if (r.faltan.length) partes.push(`Falta llenar: ${r.faltan.join(', ')}.`);
  return partes.join(' ');
}

module.exports = { scoreCata, resumenCata, porcentaje, descriptores, CONTRADICCIONES };
