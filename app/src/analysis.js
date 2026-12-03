// Lógica del análisis, compartida por el dashboard web (Predictor.js) y las pestañas Analizar y Mejorar del celular.
// Incluye la ficha de cata: el laboratorio y la cata del mismo vino viven juntos, y la tarjeta de decisión lee los dos.
import { createContext, useContext, useMemo, useState } from 'react';
import { decidir, labResumen } from './decision-core';
import { avisoLote, generarCodigo } from './lotes-core';
import { analysisSnapshot, sameSnapshot } from './mobile-logic';
import model from './model.json';
import { CALIDAD_MAX, improve, percentile, predict } from './model-core';
import sensorial from './sensorial.json';
import { descriptores, porcentaje, scoreCata } from './sensorial-core';
import { PRESETS } from './wine-data';
import { wineLabel } from './wines';

const DESCRIPTOR_IDS = new Set(descriptores(sensorial).map(d => d.id));
const VARIEDAD_INICIAL = 'CS';

// La cata de un vino guardado tal como se carga: ids que una versión nueva del modelo ya no tenga se ignoran en vez de
// romper, y una variedad desconocida vuelve a la inicial
const variedadDe = c => (sensorial.variedades[c?.variedad] ? c.variedad : VARIEDAD_INICIAL);
const marcadosDe = c => (c?.marcados ?? []).filter(id => DESCRIPTOR_IDS.has(id));

const parse = values => values.map(v => Number(String(v).replace(',', '.')));
const badFields = (values, x) => x.map((v, i) => !Number.isFinite(v) || v < 0 || String(values[i]).trim() === '');

export function useAnalysis() {
  const [values, setValues] = useState(() => PRESETS.Tinto.map(String));
  const [preset, setPreset] = useState('Tinto');
  const [type, setTypeState] = useState(undefined);
  const [sim, setSim] = useState(() => new Set()); // recomendaciones activadas en el simulador
  // Qué vino es (lo muestra Mejorar en el celular; la web no lo lee): el ejemplo o el vino guardado que se cargó,
  // y si después se cambió algo
  const [base, setBase] = useState({ kind: 'example', name: 'Tinto' });
  const [edited, setEdited] = useState(false);

  // Todo se calcula en vivo mientras se escribe
  const live = useMemo(() => {
    const x = parse(values);
    const bad = badFields(values, x);
    if (bad.some(Boolean)) return { bad, recs: [] };
    const r = predict(model, x, type);
    return { bad, x, r, recs: improve(model, x, r.isRed), pct: percentile(model, r.quality, r.isRed) };
  }, [values, type]);
  const { r, recs, x } = live;

  // Simulador: aplica las metas de las recomendaciones elegidas y vuelve a predecir
  const simulated = useMemo(() => {
    const chosen = recs.filter(k => sim.has(k.feature));
    if (!r || !chosen.length) return null;
    const xs = [...x];
    chosen.forEach(k => (xs[model.features.indexOf(k.feature)] = k.target));
    return { xs, r: predict(model, xs, r.isRed) };
  }, [recs, sim, r, x]);

  const setField = (i, t) => { setPreset(null); setEdited(true); setValues(vs => vs.map((v, j) => (j === i ? t : v))); };
  const setType = t => { setTypeState(t); setEdited(true); };
  // `name`: el ejemplo elegido · `wine`: la etiqueta del vino guardado que se abrió (sólo el celular la pasa)
  const loadValues = (vals, name = null, wine = null) => {
    setPreset(name); setValues(vals.map(v => String(+v))); setSim(new Set());
    setBase(wine ? { kind: 'wine', name: wine } : name ? { kind: 'example', name } : null);
    setEdited(false);
  };
  // Ficha de cata: variedad y descriptores marcados. El resultado lo da scoreCata tal cual; sin nada marcado no hay
  // veredicto (cata.r = null) y la pantalla pide "Marca lo que percibes".
  const [variedad, setVariedad] = useState(VARIEDAD_INICIAL);
  const [marcados, setMarcados] = useState(() => new Set());
  const [cleared, setCleared] = useState(null); // lo marcado antes de "Desmarcar todo", para deshacerlo
  const cataR = useMemo(() => (marcados.size ? scoreCata(sensorial, marcados, variedad) : null), [marcados, variedad]);
  const toggleDescriptor = id => {
    setCleared(null);
    setMarcados(m => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  // La cata de un vino guardado, o ninguna
  const loadCata = c => {
    setCleared(null);
    setVariedad(variedadDe(c));
    setMarcados(new Set(marcadosDe(c)));
  };
  const clearCata = () => { setCleared(marcados); setMarcados(new Set()); };
  const undoClear = () => { if (cleared) setMarcados(cleared); setCleared(null); };
  const cata = {
    variedad, marcados, r: cataR, undoCount: cleared ? cleared.size : 0,
    setVariedad, toggle: toggleDescriptor, load: loadCata, clear: clearCata, undo: undoClear,
  };

  // Celular: qué muestra Analizar, 'lab' o 'cata' (la web muestra los dos y no lo lee)
  const [mode, setMode] = useState('lab');

  // El vino guardado que se abrió o se acaba de guardar, con la foto del análisis en ese momento. `openedId` es su id
  // mientras nada cambie: la tarjeta de decisión registra la decisión en ese vino. Si algo cambia, es otro análisis.
  const [opened, setOpened] = useState(null);
  const openedId = opened && sameSnapshot(opened.snap, analysisSnapshot({ values, type, variedad, marcados })) ? opened.id : null;
  const markSaved = id => setOpened({ id, snap: analysisSnapshot({ values, type, variedad, marcados }) });

  // El lote al que irá lo que se guarde (opcional). Al abrir un vino es el suyo: otro análisis del mismo lote queda en él.
  const [loteId, setLoteId] = useState(null);

  // Abre un vino de Mis vinos con su laboratorio y su cata. Si es "Sin laboratorio", el formulario vuelve al ejemplo
  // «Tinto» sin tocar (así, al volver a guardarlo, esos valores de ejemplo no se guardan como si fueran de este vino)
  // y el celular lo muestra en Cata.
  const openWine = w => {
    const vals = w.values ?? PRESETS.Tinto;
    if (w.values) loadValues(w.values, null, wineLabel(w));
    else loadValues(PRESETS.Tinto, 'Tinto');
    loadCata(w.cata);
    setMode(w.values ? 'lab' : 'cata');
    setLoteId(w.lote_id ?? null);
    setOpened({
      id: w.id,
      snap: analysisSnapshot({ values: vals.map(v => String(+v)), type, variedad: variedadDe(w.cata), marcados: marcadosDe(w.cata) }),
    });
  };

  const toggleSim = f => setSim(s => { const n = new Set(s); n.has(f) ? n.delete(f) : n.add(f); return n; });
  const clearSim = () => setSim(new Set());
  // Sólo se redondean las metas aplicadas (3 cifras significativas: 11.5, 0.413); los valores del usuario quedan intactos.
  // Sigue siendo el mismo vino, ahora con cambios: se conserva `base` (lo de la web no cambia).
  const applySim = () => {
    const applied = new Set(recs.filter(k => sim.has(k.feature)).map(k => model.features.indexOf(k.feature)));
    const keep = base;
    loadValues(simulated.xs.map((v, i) => (applied.has(i) ? +v.toPrecision(3) : v)));
    setBase(keep);
    setEdited(true);
  };

  return {
    values, preset, type, setType, sim, live, simulated, base, edited, setField, loadValues, toggleSim, clearSim, applySim,
    cata, openWine, mode, setMode, openedId, markSaved, loteId, setLoteId,
  };
}

// Celular: Analizar y Mejorar leen y cambian el MISMO análisis (una sola fuente de verdad), igual que Mis vinos con
// WinesProvider. La web sigue llamando a useAnalysis() directo en Predictor.js.
const Analysis = createContext(null);

export function AnalysisProvider({ children }) {
  const value = useAnalysis();
  return <Analysis.Provider value={value}>{children}</Analysis.Provider>;
}

export const useSharedAnalysis = () => useContext(Analysis);

// Qué se guarda en Mis vinos, y qué lee la tarjeta de decisión: 'lab' (sólo laboratorio, como antes), 'both'
// (laboratorio + cata) o 'cata': con algo marcado en la ficha y el laboratorio en un ejemplo sin tocar, se guarda sólo
// la cata y el vino queda "Sin laboratorio" (quality null). null si el laboratorio tiene valores inválidos.
export const labExample = a => a.base?.kind === 'example' && !a.edited;
export function queSeGuarda(a) {
  if (!a.live.r) return null;
  if (!a.cata.r) return 'lab';
  return labExample(a) ? 'cata' : 'both';
}

// Tarjeta de decisión del análisis en pantalla: las mismas fuentes que se guardarían. Un laboratorio inválido no cuenta
// (la tarjeta dice que falta). null si no hay ninguna fuente.
export function decisionActual(a) {
  const { r, x } = a.live;
  const lab = r && queSeGuarda(a) !== 'cata' ? labResumen(model, x, r) : null;
  return decidir({ lab, cata: a.cata.r });
}

// Tarjeta de decisión de un vino de Mis vinos, recalculada con sus datos guardados (como se abre en Analizar)
export function decisionDeVino(w) {
  const x = w.values?.map(Number);
  const lab = x ? labResumen(model, x, predict(model, x, w.isRed)) : null;
  const ids = marcadosDe(w.cata);
  const cata = ids.length ? scoreCata(sensorial, ids, variedadDe(w.cata)) : null;
  return decidir({ lab, cata });
}

// "Guardar en Mis vinos": nombre opcional y año de cosecha validado. `a` = useAnalysis() o useSharedAnalysis().
// `what` = queSeGuarda(a); `note` lo explica antes de guardar. Al guardar, el análisis queda como ese vino (markSaved).
// `bodega` (lotes.js): con un lote elegido (a.loteId) el vino se guarda en él y el año es el de su cosecha. Sin lote, todo igual.
export function useSaveWine({ a, history, save, bodega }) {
  const [wineName, setWineName] = useState('');
  const [typedVintage, setVintage] = useState(null); // null: sin tocar, es el del lote o vacío
  const lote = bodega?.lotes.find(l => l.id === a.loteId) ?? null;
  const vintage = typedVintage ?? (lote ? String(lote.cosecha) : '');
  const [saveMsg, setSaveMsg] = useState(null); // { ok: boolean, text }
  const { r, x } = a.live;
  const c = a.cata.r;
  const what = queSeGuarda(a);
  const pct = c ? `${porcentaje(c.prob)} % premium` : '';
  const note = what === 'both' ? `Se guardan el análisis de laboratorio (${r.quality.toFixed(1)}/${CALIDAD_MAX}) y la ficha de cata (${pct}).`
    : what === 'cata' ? `Se guarda sólo la ficha de cata (${pct}): el laboratorio sigue en el ejemplo «${a.base.name}» y no se guarda.`
      : !r && c ? 'Para guardar, corrige los valores marcados en rojo del análisis de laboratorio.'
        : null;

  // `opts.requireCata`: desde la ficha de cata, guardar sin nada marcado no tiene sentido
  const onSave = async opts => {
    if (opts?.requireCata === true && !c) return setSaveMsg({ ok: false, text: 'Marca al menos un descriptor para guardar la cata.' });
    if (!r) {
      return setSaveMsg({ ok: false, text: `No se puede guardar: corrige los valores marcados en rojo del análisis${c ? ' de laboratorio' : ''}.` });
    }
    const year = vintage.trim();
    const maxYear = new Date().getFullYear();
    if (year && !(/^\d{4}$/.test(year) && +year >= 1900 && +year <= maxYear)) {
      return setSaveMsg({ ok: false, text: `El año de cosecha debe tener 4 dígitos, entre 1900 y ${maxYear}.` });
    }
    if (lote && year && +year !== lote.cosecha) {
      return setSaveMsg({ ok: false, text: `El año de cosecha debe ser ${lote.cosecha}, el del lote ${generarCodigo(lote)}.` });
    }
    const withLab = what !== 'cata';
    const n = history.filter(w => !w.ejemplo).length + 1;
    const name = wineName.trim() || (withLab ? `${r.isRed ? 'Tinto' : 'Blanco'} #${n}` : `${sensorial.variedades[a.cata.variedad].nombre} #${n}`);
    const cata = c ? {
      variedad: a.cata.variedad, marcados: [...a.cata.marcados],
      prob: c.prob, puntos: c.puntos, margenPuntos: c.margenPuntos, nivel: c.nivel,
      modelo: sensorial.version, fecha: new Date().toISOString(),
    } : null;
    // Sin cata, el registro es idéntico al de antes. Sin laboratorio: las 4 variedades de la ficha son tintas.
    // Un vino de ejemplo que se vuelve a guardar sin cambios sigue siendo de ejemplo.
    const ejemplo = history.some(w => w.id === a.openedId && w.ejemplo);
    const extra = { ...(lote && { lote_id: lote.id }), ...(ejemplo && { ejemplo: true }) };
    const item = withLab
      ? { name, vintage: year || null, values: x, quality: r.quality, tier: r.tier.name, isRed: r.isRed, ...(cata && { cata }), ...extra }
      : { name, vintage: year || null, values: null, quality: null, tier: null, isRed: 1, cata, ...extra };
    const detail = withLab ? `${r.quality.toFixed(1)}/${CALIDAD_MAX}${cata ? ` · cata ${pct}` : ''}` : `cata ${pct}, sin laboratorio`;
    try {
      const saved = await save(item);
      if (saved?.id) a.markSaved(saved.id);
      setSaveMsg({ ok: true, text: `Guardado en Mis vinos: ${name}${year ? ` · ${year}` : ''} (${detail})${lote ? `, en el lote ${generarCodigo(lote)}` : ''}` });
      setWineName(''); setVintage(null);
    } catch {
      setSaveMsg({ ok: false, text: 'No se pudo guardar en este dispositivo. Intenta de nuevo.' });
    }
  };
  const onNameChange = t => { setWineName(t); setSaveMsg(null); };
  const onVintageChange = t => { setVintage(t.replace(/\D/g, '')); setSaveMsg(null); };

  // Al cambiar de lote, el año vuelve a ser el suyo
  const onLoteChange = id => { a.setLoteId(id); setVintage(null); setSaveMsg(null); };
  const loteAviso = avisoLote(lote, { variedad: c ? a.cata.variedad : null, isRed: what === 'cata' ? 1 : r?.isRed });

  return { wineName, vintage, saveMsg, what, note, bodega, lote, loteAviso, onLoteChange, onNameChange, onVintageChange, onSave };
}
