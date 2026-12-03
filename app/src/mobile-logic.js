// Lógica de las pantallas del celular sin React Native: check.js también la prueba con node.

// Un vino guardado sólo con la ficha de cata no tiene calificación de laboratorio ("Sin laboratorio")
export const hasQuality = w => Number.isFinite(w?.quality);

// Mis vinos en el orden elegido, sin cambiar la lista original.
// 'date': el guardado más reciente primero. 'quality': la calificación más alta primero y, si empatan, el más reciente;
// los vinos sin laboratorio van al final, también del más reciente al más antiguo.
export function sortWines(list, by) {
  const time = w => Date.parse(w.date) || 0;
  const newest = (a, b) => time(b) - time(a);
  const byQuality = (a, b) => hasQuality(b) - hasQuality(a) || (hasQuality(a) && hasQuality(b) ? b.quality - a.quality : 0) || newest(a, b);
  return [...list].sort(by === 'quality' ? byQuality : newest);
}

// "Tu mejor calificación": el vino de calidad más alta; en empate, el primero de la lista (el más reciente).
// Los vinos sin laboratorio y los de ejemplo no cuentan. null si no hay ninguno con calificación.
export const bestWine = list => list.reduce((m, w) => (!w.ejemplo && hasQuality(w) && w.quality > (m?.quality ?? -Infinity) ? w : m), null);

// Mis vinos guarda los `max` vinos sueltos más recientes (la lista va del más nuevo al más antiguo). Los que pertenecen a
// un lote son su historial y nunca se quitan solos; los de ejemplo tampoco cuentan ni desplazan a los tuyos.
export function limitWines(list, max) {
  let sueltos = 0;
  return list.filter(w => w.lote_id || w.ejemplo || ++sueltos <= max);
}

// Nombre del PDF al compartirlo: el título sin los caracteres que Windows, Android o iOS no aceptan en un nombre de
// archivo (\ / : * ? " < > |), conservando los acentos. Con `date` (el reporte) se agrega el día: "… 2026-11-25.pdf".
export function pdfFileName(title, date) {
  const clean = String(title).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Documento';
  if (!date) return `${clean}.pdf`;
  const two = n => String(n).padStart(2, '0');
  return `${clean} ${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}.pdf`;
}

// Nombre del vino que se está mejorando (encabezado de Mejorar). `base`: el ejemplo o el vino guardado que se cargó
// ({ kind: 'example' | 'wine', name }), o null si los valores se escribieron a mano; `edited`: se cambió algo después.
export function wineTitle(base, edited) {
  if (!base) return 'Tu análisis';
  const name = base.kind === 'example' ? `Ejemplo «${base.name}»` : base.name;
  return edited ? `${name} · con cambios` : name;
}

// Foto del análisis al abrir o guardar un vino. Mientras no cambie nada (laboratorio, tipo, variedad ni descriptores), el
// análisis ES ese vino guardado: la tarjeta de decisión puede registrar la decisión en él.
export const analysisSnapshot = ({ values, type, variedad, marcados }) => ({
  values: values.map(String), type: type ?? null, variedad, marcados: [...marcados].sort(),
});
const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
export const sameSnapshot = (a, b) => !!a && !!b && a.type === b.type && a.variedad === b.variedad
  && sameList(a.values, b.values) && sameList(a.marcados, b.marcados);

// Lo que subiría la calificación aplicando todas las recomendaciones ("Hasta +X pts")
export const potentialGain = recs => recs.reduce((s, k) => s + k.gain, 0);
