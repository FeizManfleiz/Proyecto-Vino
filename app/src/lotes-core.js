// Lotes, parcelas, fermentación y evolución: lógica pura, sin React Native (check-lotes.js la prueba con node).
// Son reglas explícitas y editables, no un modelo entrenado: avisan y explican; deciden la enóloga y Sergio.
const { porcentaje } = require('./sensorial-core');
const sensorial = require('./sensorial.json');

const DIA = 86400000;
const red = (v, d) => Math.round(v * 10 ** d) / 10 ** d; // sin ruido de coma flotante: 1.018 − 1.017 = 0.001
const dos = n => String(n).padStart(2, '0');
const lista = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] || '');
const cuenta = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const VARIEDADES = Object.fromEntries(Object.entries(sensorial.variedades).map(([id, v]) => [id, v.nombre])); // CS, MA, BO, SY
const ESTADOS = { fermentacion: 'En fermentación', crianza: 'En crianza', embotellado: 'Embotellado' };
const ORDEN_ESTADOS = ['fermentacion', 'crianza', 'embotellado'];
const RECIPIENTES = { TK: 'Tanque', B: 'Barrica' };

// ---------- Parcelas ----------
// Son las parcelas reales de Los Tres García en el Valle de Tulum, según la presentación de Sergio. Su definición es
// provisional: depende de la clasificación de los suelos. `contorno` está trazado a mano de esa imagen: es un esquema
// para ubicarlas, no un plano a escala.
const DEFINICION_PROVISIONAL = 'Definición provisional: depende de la clasificación de los suelos.';
const MAPA = { ancho: 650, alto: 754, giro: 12.5, leyenda: 'Esquema aproximado, no a escala' }; // giro: grados de las filas de parcelas
const parcela = (id, contorno) => ({ id, valle: 'Valle de Tulum', definicion: 'provisional', clase_suelo: null, contorno });
const PARCELAS = [
  parcela('P1', [[243, 251], [333, 261], [640, 333], [620, 422], [227, 345]]),
  parcela('P2', [[225, 353], [618, 430], [600, 512], [212, 423]]),
  parcela('P3', [[305, 470], [600, 520], [562, 744], [263, 675]]),
  parcela('P4', [[46, 203], [235, 237], [200, 425], [10, 392]]),
  parcela('P5', [[85, 10], [273, 54], [237, 228], [48, 194]]),
  parcela('P6', [[281, 57], [371, 77], [334, 253], [245, 243]]),
];

const segmentos = pts => pts.map(([x, y], i) => { const [a, b] = pts[(i + 1) % pts.length]; return Math.hypot(a - x, b - y); });
const perimetro = pts => segmentos(pts).reduce((s, v) => s + v, 0);
// Centro de área del contorno: dónde va el nombre
function centro(pts) {
  let a = 0; let cx = 0; let cy = 0;
  pts.forEach(([x, y], i) => {
    const [u, v] = pts[(i + 1) % pts.length];
    const k = x * v - u * y;
    a += k; cx += (x + u) * k; cy += (y + v) * k;
  });
  return [cx / (3 * a), cy / (3 * a)];
}
// Rectángulo girado que cubre la parcela: la zona que se toca. Todas siguen la misma inclinación del terreno.
function zona(pts, giro = MAPA.giro) {
  const r = (giro * Math.PI) / 180;
  const u = pts.map(([x, y]) => x * Math.cos(r) + y * Math.sin(r));
  const v = pts.map(([x, y]) => y * Math.cos(r) - x * Math.sin(r));
  const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
  const [mu, mv] = [(u0 + u1) / 2, (v0 + v1) / 2];
  return { cx: mu * Math.cos(r) - mv * Math.sin(r), cy: mu * Math.sin(r) + mv * Math.cos(r), w: u1 - u0, h: v1 - v0 };
}

// ---------- Fechas escritas a mano (no hay selector de fecha instalado) ----------
const isoDia = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
function fechaReal(y, m, d) {
  const f = new Date(y, m - 1, d);
  return f.getFullYear() === y && f.getMonth() === m - 1 && f.getDate() === d ? f : null;
}
// '2026-11-12' a medianoche local (new Date('2026-11-12') sería UTC y en México se vería el día anterior)
const deIsoDia = txt => { const [y, m, d] = txt.split('-').map(Number); return fechaReal(y, m, d); };
const escribirFecha = d => `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`;
// Mientras se escribe: sólo dígitos, con las diagonales puestas
function mascaraFecha(txt) {
  const n = String(txt).replace(/\D/g, '').slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/');
}
function leerFecha(txt) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(txt).trim());
  return m ? fechaReal(+m[3], +m[2], +m[1]) : null;
}

// ---------- Código de trazabilidad VAR-AA-Pnn-RRnn-AAMMDD ----------
// CS-26-P01-TK03-261112 = Cabernet Sauvignon, cosecha 2026, parcela 1, tanque 3, embotellado el 12 de noviembre de 2026.
// Antes de embotellar es provisional y lo dice él mismo: CS-26-P01-TK03-PROV. Se calcula de los datos del lote; al
// embotellar, esos datos ya no se editan.
const PROV = 'PROV';
const recipiente = l => `${l.recipiente_tipo}${dos(l.recipiente_num)}`;
const recipienteTexto = l => `${RECIPIENTES[l.recipiente_tipo]} ${l.recipiente_num}`;
const generarCodigo = l => [
  l.variedad, dos(l.cosecha % 100), `P${dos(+l.parcela_id.slice(1))}`, recipiente(l),
  l.estado === 'embotellado' && l.fecha_embotellado ? l.fecha_embotellado.slice(2).replace(/-/g, '') : PROV,
].join('-');

// El código mientras se llena el formulario (todo en texto): lo que falta sale como ··
const codigoParcial = ({ variedad, cosecha, parcela_id, recipiente_tipo, recipiente_num }) => [
  variedad ?? '··', /^\d{4}$/.test(cosecha) ? cosecha.slice(2) : '··', parcela_id ? `P${dos(+parcela_id.slice(1))}` : 'P··',
  `${recipiente_tipo}${+recipiente_num ? dos(+recipiente_num) : '··'}`, PROV,
].join('-');

// El código en partes, o { error } con lo que está mal
function leerCodigo(txt) {
  const p = String(txt).trim().toUpperCase().split('-');
  if (p.length !== 5) return { error: 'El código tiene 5 partes: variedad, año, parcela, recipiente y fecha de embotellado.' };
  const [va, aa, pn, rr, ff] = p;
  if (!VARIEDADES[va]) return { error: `Variedad desconocida: ${va || 'vacía'}. Usa ${lista(Object.keys(VARIEDADES))}.` };
  if (!/^\d{2}$/.test(aa)) return { error: 'La cosecha son los 2 últimos dígitos del año.' };
  const pm = /^P(\d{2})$/.exec(pn);
  const parcela_id = pm && `P${+pm[1]}`;
  if (!PARCELAS.some(x => x.id === parcela_id)) return { error: `Parcela desconocida: ${pn}. Van de P01 a P06.` };
  const rm = /^(TK|B)(\d{2})$/.exec(rr);
  if (!rm || +rm[2] === 0) return { error: 'El recipiente es TK (tanque) o B (barrica) con 2 dígitos, del 01 al 99.' };
  const cosecha = 2000 + +aa;
  const base = { variedad: va, cosecha, parcela_id, recipiente_tipo: rm[1], recipiente_num: +rm[2] };
  if (ff === PROV) return { ...base, provisional: true, fecha_embotellado: null };
  const fm = /^(\d{2})(\d{2})(\d{2})$/.exec(ff);
  const f = fm && fechaReal(2000 + +fm[1], +fm[2], +fm[3]);
  if (!f) return { error: 'La fecha de embotellado es AAMMDD, o PROV si todavía no se embotella.' };
  if (f.getFullYear() < cosecha) return { error: 'La fecha de embotellado es anterior a la cosecha.' };
  return { ...base, provisional: false, fecha_embotellado: isoDia(f) };
}
function validarCodigo(txt) {
  const { error } = leerCodigo(txt);
  return error ? { ok: false, error } : { ok: true, error: null };
}

// Qué impide crear o cambiar un lote, o null. `otros`: los demás lotes, para no repetir el código.
function errorLote(l, otros = [], hoy = new Date()) {
  if (!VARIEDADES[l.variedad]) return 'Elige la variedad.';
  if (!PARCELAS.some(p => p.id === l.parcela_id)) return 'Elige la parcela.';
  if (!Number.isInteger(l.cosecha) || l.cosecha < 2000 || l.cosecha > hoy.getFullYear()) return `La cosecha debe ser un año entre 2000 y ${hoy.getFullYear()}.`;
  if (!RECIPIENTES[l.recipiente_tipo]) return 'Elige tanque o barrica.';
  if (!Number.isInteger(l.recipiente_num) || l.recipiente_num < 1 || l.recipiente_num > 99) return `El número de ${RECIPIENTES[l.recipiente_tipo].toLowerCase()} va del 1 al 99.`;
  const codigo = generarCodigo(l);
  if (otros.some(o => o.id !== l.id && generarCodigo(o) === codigo)) return `Ya existe el lote ${codigo}. Cambia el recipiente o abre ese lote.`;
  return null;
}
// La fecha de embotellado escrita a mano: { fecha: 'AAAA-MM-DD' } o { error }
function leerEmbotellado(txt, l, hoy = new Date()) {
  const f = leerFecha(txt);
  if (!f) return { error: 'Escribe la fecha como DD/MM/AAAA.' };
  if (f > hoy) return { error: 'La fecha de embotellado no puede ser futura.' };
  if (f.getFullYear() < l.cosecha) return { error: `La fecha de embotellado es anterior a la cosecha ${l.cosecha}.` };
  return { fecha: isoDia(f) };
}

// ---------- Fermentación ----------
// Al cambiar un umbral, sube `version`. `fuente` dice de dónde sale cada uno y cuáles faltan por confirmar con la enóloga.
const REGLAS_FERMENTACION = {
  version: 1,
  azucarSeco: { valor: 4, unidad: 'g/L', fuente: 'Vino seco: hasta 4 g/L (0.4 %) de azúcar. OIV y norma Mercosur adoptada en Argentina.' },
  densidadSeca: {
    valor: 0.995, unidad: 'g/mL',
    fuente: 'Densidad de un tinto con 4 g/L de azúcar y unos 13 % vol: regresión con los 1 599 tintos de wine.csv (error típico ±0.0015). Se confirma con un análisis de azúcar.',
  },
  diasVigilar: { valor: 7, unidad: 'días', fuente: 'Plan v2 (Sergio): lo normal es terminar en 7 a 10 días. Por confirmar con la enóloga.' },
  diasLenta: { valor: 10, unidad: 'días', fuente: 'Plan v2 (Sergio): más de 10 días sin terminar es lenta. Por confirmar con la enóloga.' },
  bajaMinima: { valor: 0.001, unidad: 'g/mL', fuente: 'Propuesta: una marca del densímetro. AWRI llama detenida a la que deja de consumir azúcar de forma continua. Por confirmar con la enóloga.' },
  horasDetenida: { valor: 48, unidad: 'h', fuente: 'Propuesta, con una lectura al día como mínimo. Por confirmar con la enóloga.' },
  diasArranque: { valor: 3, unidad: 'días', fuente: 'Propuesta: antes de arrancar la densidad todavía no baja. Por confirmar con la enóloga.' },
};
const RANGO_DENSIDAD = [0.98, 1.2];
const RANGO_TEMPERATURA = [0, 45];
const dens = v => v.toFixed(3);

// Densidad escrita a mano: 1.050, 1,050 o 1050 (el densímetro marca en g/L). null si no es una densidad de mosto o vino.
function leerDensidad(txt) {
  const t = String(txt).trim().replace(',', '.');
  const n = t === '' ? NaN : Number(t);
  const d = red(n >= 100 ? n / 1000 : n, 4);
  return d >= RANGO_DENSIDAD[0] && d <= RANGO_DENSIDAD[1] ? d : null;
}
function leerTemperatura(txt) {
  const t = String(txt).trim().replace(',', '.');
  const n = t === '' ? NaN : Number(t);
  return n >= RANGO_TEMPERATURA[0] && n <= RANGO_TEMPERATURA[1] ? red(n, 1) : null;
}
// Una lectura escrita a mano: { lectura: { fecha, densidad, temperatura } } o { error, campo }. La de hoy lleva la hora;
// la de otro día, mediodía. La temperatura es opcional.
function leerLectura({ fecha, densidad, temperatura }, lecturas = [], ahora = new Date()) {
  const f = leerFecha(fecha);
  if (!f) return { campo: 'fecha', error: 'Escribe la fecha como DD/MM/AAAA.' };
  if (f > ahora) return { campo: 'fecha', error: 'La fecha no puede ser futura.' };
  const d = leerDensidad(densidad);
  if (d == null) return { campo: 'densidad', error: 'La densidad va de 0.980 a 1.200. También puedes escribirla como 1050.' };
  const vacia = String(temperatura ?? '').trim() === '';
  const t = vacia ? null : leerTemperatura(temperatura);
  if (!vacia && t == null) return { campo: 'temperatura', error: `La temperatura va de ${RANGO_TEMPERATURA[0]} a ${RANGO_TEMPERATURA[1]} °C.` };
  const hoy = isoDia(f) === isoDia(ahora);
  const cuando = hoy ? ahora : new Date(f.getFullYear(), f.getMonth(), f.getDate(), 12);
  if (lecturas.some(l => Date.parse(l.fecha) === cuando.getTime())) return { campo: 'fecha', error: 'Ya hay una lectura de ese día. Bórrala primero si está mal.' };
  return { lectura: { fecha: cuando.toISOString(), densidad: d, temperatura: t } };
}

// lecturas: [{ fecha, densidad, temperatura }] en cualquier orden.
// estado: 'normal' | 'lenta' | 'detenida', o null si faltan lecturas. `terminada`: ya llegó a seco. `alerta`: pide actuar
// hoy (lenta o detenida sin terminar). `desde`: índice en `puntos` donde empieza el problema.
function fermentacion(lecturas, reglas = REGLAS_FERMENTACION) {
  const R = Object.fromEntries(Object.entries(reglas).map(([k, v]) => [k, v.valor ?? v]));
  const ls = (lecturas ?? []).filter(l => Number.isFinite(l.densidad) && Number.isFinite(Date.parse(l.fecha)))
    .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  const t0 = ls.length ? Date.parse(ls[0].fecha) : 0;
  const puntos = ls.map(l => ({
    id: l.id, fecha: l.fecha, dia: (Date.parse(l.fecha) - t0) / DIA, densidad: l.densidad,
    temperatura: Number.isFinite(l.temperatura) ? l.temperatura : null,
  }));
  if (puntos.length < 2) {
    return {
      puntos, estado: null, terminada: false, vigilar: false, alerta: false, progreso: null, dias: 0, desde: null,
      etiqueta: 'Faltan lecturas',
      texto: puntos.length ? 'Sólo hay una lectura: con la segunda se ve si la densidad baja.' : 'Todavía no hay lecturas de densidad y temperatura.',
    };
  }
  const primera = puntos[0];
  const ultima = puntos[puntos.length - 1];
  const fin = puntos.findIndex(p => p.densidad <= R.densidadSeca);
  const terminada = fin >= 0;
  const dias = terminada ? puntos[fin].dia : ultima.dia;
  const total = primera.densidad - R.densidadSeca;
  const progreso = terminada || total <= 0 ? 1 : Math.min(1, Math.max(0, (primera.densidad - ultima.densidad) / total));

  // Meseta al final: desde qué lectura la densidad ya no baja más de una marca
  let meseta = puntos.length - 1;
  while (meseta > 0 && red(puntos[meseta - 1].densidad - ultima.densidad, 4) <= R.bajaMinima) meseta -= 1;
  const detenida = !terminada && ultima.dia >= R.diasArranque && red(ultima.dia - puntos[meseta].dia, 4) * 24 >= R.horasDetenida;
  const lenta = !detenida && dias > R.diasLenta;
  const estado = detenida ? 'detenida' : lenta ? 'lenta' : 'normal';
  const vigilar = !terminada && estado === 'normal' && dias >= R.diasVigilar;
  const desde = detenida ? meseta : lenta ? puntos.findIndex(p => p.dia > R.diasLenta) : null;

  const rango = `${R.diasVigilar} a ${R.diasLenta} días`;
  const avance = `${Math.round(progreso * 100)} %`;
  const duro = cuenta(Math.max(1, Math.round(dias)), 'día', 'días');
  const etiqueta = detenida ? 'Detenida' : lenta ? (terminada ? 'Fue lenta' : 'Lenta') : terminada ? 'Terminada' : vigilar ? 'Vigilar' : 'Va normal';
  const texto = detenida
    ? (meseta === 0
      ? `No ha arrancado: en ${duro} la densidad sigue en ${dens(ultima.densidad)}. Conviene revisarla hoy.`
      : `Detenida desde el día ${Math.floor(puntos[meseta].dia)}: la densidad ya no baja de ${dens(ultima.densidad)}. Conviene revisarla hoy y confirmarlo con un análisis de azúcar.`)
    : lenta
      ? (terminada ? `Terminó, pero tardó ${duro}; lo normal es de ${rango}.` : `Lenta: lleva ${duro} y todavía no termina; lo normal es de ${rango}.`)
      : terminada ? `Terminó en ${duro}, sin alertas.`
        : vigilar ? `Lleva ${duro} y ${avance} del camino. Lo normal es terminar en ${rango}: conviene vigilarla.`
          : `Va normal: lleva ${duro} y ${avance} del camino.`;
  return { puntos, estado, terminada, vigilar, alerta: !terminada && estado !== 'normal', progreso, dias, desde, etiqueta, texto };
}

// La curva con palabras, para lectores de pantalla
function textoCurva(f) {
  if (f.puntos.length < 2) return f.texto;
  const [a, z] = [f.puntos[0], f.puntos[f.puntos.length - 1]];
  const ts = f.puntos.map(p => p.temperatura).filter(t => t != null);
  const temp = ts.length ? ` Temperatura entre ${Math.min(...ts)} y ${Math.max(...ts)} °C.` : '';
  return `Densidad de ${dens(a.densidad)} a ${dens(z.densidad)} en ${cuenta(Math.max(1, Math.round(z.dia)), 'día', 'días')}, ${cuenta(f.puntos.length, 'lectura', 'lecturas')}.${temp} ${f.texto}`;
}

// ---------- Evolución de calidad (laboratorio) y % premium (cata) ----------
const REGLAS_EVOLUCION = {
  version: 1,
  calidad: { valor: 0.3, unidad: 'pts', fuente: 'La mitad del error medio del modelo de calidad (±0.55): moverse menos no dice nada.' },
  premium: { valor: 5, unidad: 'puntos de %', fuente: 'Propuesta, por confirmar con las catas reales de la bodega.' },
};
const TENDENCIAS = { sube: 'Sube', baja: 'Baja', estable: 'Estable' };
const signo = (v, umbral) => (v >= umbral ? 'sube' : v <= -umbral ? 'baja' : 'estable');
const porFecha = (a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0);

// Una serie [{ id, fecha, v }] ya en orden: último valor y tendencia de la primera medición a la última.
// `gira`: la última medición va al revés que la tendencia ('sube' o 'baja'); null si no.
function serieDe(puntos, umbral, d) {
  const n = puntos.length;
  if (n < 2) return { puntos, ultimo: n ? puntos[0].v : null, tendencia: null, cambio: null, gira: null };
  const ultimo = puntos[n - 1].v;
  const cambio = red(ultimo - puntos[0].v, d);
  const tendencia = signo(cambio, umbral);
  const paso = signo(red(ultimo - puntos[n - 2].v, d), umbral);
  return { puntos, ultimo, tendencia, cambio, gira: n > 2 && paso !== 'estable' && paso !== tendencia ? paso : null };
}
// vinos: los de Mis vinos que pertenecen al lote (con quality y/o cata)
function evolucion(vinos, reglas = REGLAS_EVOLUCION) {
  const vs = [...vinos].sort(porFecha);
  const calidad = serieDe(vs.filter(w => Number.isFinite(w.quality)).map(w => ({ id: w.id, fecha: w.date, v: red(w.quality, 1) })), reglas.calidad.valor, 1);
  const premium = serieDe(vs.filter(w => Number.isFinite(w.cata?.prob)).map(w => ({ id: w.id, fecha: w.date, v: porcentaje(w.cata.prob) })), reglas.premium.valor, 0);
  return { calidad, premium, texto: [textoSerie('Calidad', calidad, v => v.toFixed(1)), textoSerie('Probabilidad de premium', premium, v => `${v} %`)].join(' ') };
}
const VERBO = { sube: 'sube', baja: 'baja', estable: 'se mantiene estable' };
function textoSerie(nombre, s, f) {
  if (s.ultimo == null) return `${nombre}: sin datos.`;
  if (!s.tendencia) return `${nombre}: ${f(s.ultimo)}, una sola medición.`;
  return `${nombre}: ${VERBO[s.tendencia]}, de ${f(s.puntos[0].v)} a ${f(s.ultimo)} en ${s.puntos.length} mediciones.${s.gira ? ` La última ${s.gira === 'baja' ? 'bajó' : 'subió'}.` : ''}`;
}

// ---------- Resúmenes ----------
const vinosDe = (lote, vinos) => vinos.filter(w => w.lote_id === lote.id).sort(porFecha);
const lecturasDe = (lote, lecturas) => lecturas.filter(l => l.lote_id === lote.id);

// Lo que muestran la tarjeta de un lote y su detalle. `ultimo`: el análisis más reciente (el de su tarjeta de decisión).
// `decision`: la última que se registró en cualquiera de sus vinos.
function resumenLote(lote, { lecturas, vinos }) {
  const suyos = vinosDe(lote, vinos);
  const ev = evolucion(suyos);
  const decisiones = suyos.filter(w => w.decision).sort((a, b) => Date.parse(a.decision.fecha) - Date.parse(b.decision.fecha));
  return {
    lote, codigo: generarCodigo(lote), provisional: lote.estado !== 'embotellado', vinos: suyos,
    ultimo: suyos[suyos.length - 1] ?? null, evolucion: ev, calidad: ev.calidad.ultimo, premium: ev.premium.ultimo,
    fermentacion: fermentacion(lecturasDe(lote, lecturas)), decision: decisiones[decisiones.length - 1]?.decision ?? null,
  };
}

// Para la decisión de inversión por parcela. Los ejemplos no se mezclan con los datos reales: si hay algún lote real,
// sólo cuentan los reales; si no, cuentan los de ejemplo y `ejemplo` es true. `destinoDe(vino)`: id del destino que
// recomienda la tarjeta de decisión, o null. `premium`: promedio de la última cata de cada lote; `conCata`: de cuántos.
function resumenParcela(p, { lotes, lecturas, vinos, destinoDe }) {
  const todos = lotes.filter(l => l.parcela_id === p.id);
  const reales = todos.filter(l => !l.ejemplo);
  const ejemplo = todos.length > 0 && reales.length === 0;
  const rs = (ejemplo ? todos : reales).map(l => resumenLote(l, { lecturas, vinos }));
  const conCata = rs.filter(r => r.premium != null);
  const contar = ids => ids.filter(Boolean).reduce((m, id) => ({ ...m, [id]: (m[id] ?? 0) + 1 }), {});
  return {
    parcela: p, ejemplo, lotes: rs, n: rs.length, otrosEjemplos: ejemplo ? 0 : todos.length - reales.length,
    premium: conCata.length ? Math.round(conCata.reduce((s, r) => s + r.premium, 0) / conCata.length) : null, conCata: conCata.length,
    destinos: contar(rs.map(r => (r.ultimo ? destinoDe(r.ultimo) : null))),
    decisiones: contar(rs.map(r => r.decision?.elegido)), decididos: rs.filter(r => r.decision).length,
    alertas: rs.filter(r => r.lote.estado === 'fermentacion' && r.fermentacion.alerta).length,
  };
}

// Los lotes más recientes primero; entre los de la misma fecha, por código
const ordenarLotes = lotes => [...lotes].sort((a, b) => (Date.parse(b.creado) || 0) - (Date.parse(a.creado) || 0) || generarCodigo(a).localeCompare(generarCodigo(b)));

// Aviso (no bloquea) si lo que se va a guardar no parece de ese lote
function avisoLote(lote, { variedad, isRed }) {
  if (!lote) return null;
  if (variedad && variedad !== lote.variedad) return `La cata es de ${VARIEDADES[variedad]} y el lote es de ${VARIEDADES[lote.variedad]}. Revisa que sea el lote correcto.`;
  if (isRed === 0) return `El análisis parece de un vino blanco y el lote es de ${VARIEDADES[lote.variedad]}, que es tinta.`;
  return null;
}

module.exports = {
  VARIEDADES, ESTADOS, ORDEN_ESTADOS, RECIPIENTES, PARCELAS, MAPA, DEFINICION_PROVISIONAL, perimetro, centro, zona,
  escribirFecha, mascaraFecha, leerFecha, deIsoDia, isoDia,
  generarCodigo, codigoParcial, leerCodigo, validarCodigo, recipienteTexto, errorLote, leerEmbotellado,
  REGLAS_FERMENTACION, leerDensidad, leerTemperatura, leerLectura, fermentacion, textoCurva,
  REGLAS_EVOLUCION, TENDENCIAS, evolucion, resumenLote, resumenParcela, ordenarLotes, avisoLote,
};
