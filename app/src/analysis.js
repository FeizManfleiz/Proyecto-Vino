// Lógica del análisis, compartida por el dashboard web (Predictor.js) y las pestañas Analizar y Mejorar del celular.
// Incluye la ficha de cata: el laboratorio y la cata del mismo vino viven juntos (la tarjeta de decisión leerá los dos).
import { createContext, useContext, useMemo, useState } from 'react';
import model from './model.json';
import { improve, percentile, predict } from './model-core';
import sensorial from './sensorial.json';
import { descriptores, porcentaje, scoreCata } from './sensorial-core';
import { PRESETS } from './wine-data';
import { wineLabel } from './wines';

const DESCRIPTOR_IDS = new Set(descriptores(sensorial).map(d => d.id));
const VARIEDAD_INICIAL = 'CS';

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
  // La cata de un vino guardado, o ninguna. Ids que una versión nueva del modelo ya no tenga se ignoran en vez de romper.
  const loadCata = c => {
    setCleared(null);
    setVariedad(sensorial.variedades[c?.variedad] ? c.variedad : VARIEDAD_INICIAL);
    setMarcados(new Set((c?.marcados ?? []).filter(id => DESCRIPTOR_IDS.has(id))));
  };
  const clearCata = () => { setCleared(marcados); setMarcados(new Set()); };
  const undoClear = () => { if (cleared) setMarcados(cleared); setCleared(null); };
  const cata = {
    variedad, marcados, r: cataR, undoCount: cleared ? cleared.size : 0,
    setVariedad, toggle: toggleDescriptor, load: loadCata, clear: clearCata, undo: undoClear,
  };

  // Celular: qué muestra Analizar, 'lab' o 'cata' (la web muestra los dos y no lo lee)
  const [mode, setMode] = useState('lab');

  // Abre un vino de Mis vinos con su laboratorio y su cata. Si es "Sin laboratorio", el formulario vuelve al ejemplo
  // «Tinto» sin tocar (así, al volver a guardarlo, esos valores de ejemplo no se guardan como si fueran de este vino)
  // y el celular lo muestra en Cata.
  const openWine = w => {
    if (w.values) loadValues(w.values, null, wineLabel(w));
    else loadValues(PRESETS.Tinto, 'Tinto');
    loadCata(w.cata);
    setMode(w.values ? 'lab' : 'cata');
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

  return { values, preset, type, setType, sim, live, simulated, base, edited, setField, loadValues, toggleSim, clearSim, applySim, cata, openWine, mode, setMode };
}

// Celular: Analizar y Mejorar leen y cambian el MISMO análisis (una sola fuente de verdad), igual que Mis vinos con
// WinesProvider. La web sigue llamando a useAnalysis() directo en Predictor.js.
const Analysis = createContext(null);

export function AnalysisProvider({ children }) {
  const value = useAnalysis();
  return <Analysis.Provider value={value}>{children}</Analysis.Provider>;
}

export const useSharedAnalysis = () => useContext(Analysis);

// "Guardar en Mis vinos": nombre opcional y año de cosecha validado. `a` = useAnalysis() o useSharedAnalysis().
// Qué se guarda (`what`): 'lab' (sólo laboratorio, como antes), 'both' (laboratorio + cata) o 'cata': con algo marcado
// en la ficha y el laboratorio en un ejemplo sin tocar, se guarda sólo la cata y el vino queda "Sin laboratorio"
// (quality null). null si el laboratorio tiene valores inválidos. `note` lo explica antes de guardar.
export function useSaveWine({ a, history, save }) {
  const [wineName, setWineName] = useState('');
  const [vintage, setVintage] = useState('');
  const [saveMsg, setSaveMsg] = useState(null); // { ok: boolean, text }
  const { r, x } = a.live;
  const c = a.cata.r;
  const labExample = a.base?.kind === 'example' && !a.edited;
  const what = !r ? null : c ? (labExample ? 'cata' : 'both') : 'lab';
  const pct = c ? `${porcentaje(c.prob)} % premium` : '';
  const note = what === 'both' ? `Se guardan el análisis de laboratorio (${r.quality.toFixed(1)}/10) y la ficha de cata (${pct}).`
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
    const withLab = what !== 'cata';
    const n = history.length + 1;
    const name = wineName.trim() || (withLab ? `${r.isRed ? 'Tinto' : 'Blanco'} #${n}` : `${sensorial.variedades[a.cata.variedad].nombre} #${n}`);
    const cata = c ? {
      variedad: a.cata.variedad, marcados: [...a.cata.marcados],
      prob: c.prob, puntos: c.puntos, margenPuntos: c.margenPuntos, nivel: c.nivel,
      modelo: sensorial.version, fecha: new Date().toISOString(),
    } : null;
    // Sin cata, el registro es idéntico al de antes. Sin laboratorio: las 4 variedades de la ficha son tintas.
    const item = withLab
      ? { name, vintage: year || null, values: x, quality: r.quality, tier: r.tier.name, isRed: r.isRed, ...(cata && { cata }) }
      : { name, vintage: year || null, values: null, quality: null, tier: null, isRed: 1, cata };
    const detail = withLab ? `${r.quality.toFixed(1)}/10${cata ? ` · cata ${pct}` : ''}` : `cata ${pct}, sin laboratorio`;
    try {
      await save(item);
      setSaveMsg({ ok: true, text: `Guardado en Mis vinos: ${name}${year ? ` · ${year}` : ''} (${detail})` });
      setWineName(''); setVintage('');
    } catch {
      setSaveMsg({ ok: false, text: 'No se pudo guardar en este dispositivo. Intenta de nuevo.' });
    }
  };
  const onNameChange = t => { setWineName(t); setSaveMsg(null); };
  const onVintageChange = t => { setVintage(t.replace(/\D/g, '')); setSaveMsg(null); };

  return { wineName, vintage, saveMsg, what, note, onNameChange, onVintageChange, onSave };
}
