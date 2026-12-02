// Parcelas, lotes y lecturas de fermentación del usuario, guardados en el dispositivo con el mismo patrón que history.js.
//
// Cada lista son filas planas con los nombres de columna de las tablas de Supabase del Plan v2, para pasarlas 1:1:
//
//   En el dispositivo             Tabla                   Columnas
//   vino.parcelas.<correo>        parcelas                id (P1…P6), valle, definicion ('provisional'), clase_suelo (null = pendiente), contorno (jsonb)
//   vino.lotes.<correo>           lotes                   id uuid, variedad (CS|MA|BO|SY), cosecha int, parcela_id → parcelas, recipiente_tipo (TK|B),
//                                                         recipiente_num int, estado (fermentacion|crianza|embotellado), fecha_embotellado date, creado timestamptz
//   vino.lecturas.<correo>        lecturas_fermentacion   id uuid, lote_id → lotes (on delete cascade), fecha timestamptz, densidad numeric(5,4), temperatura numeric(4,1)
//   vino.history.<correo>         cada vino de Mis vinos (history.js) se reparte en hasta tres filas, todas con lote_id → lotes (on delete set null):
//     · values, quality, tier, isRed, name, vintage, date     → analisis (una columna por medición, en el orden de model.features)
//     · cata {variedad, marcados, prob, puntos, nivel…}       → catas
//     · decision {recomendado, elegido, nota, fecha…}         → decisiones
//
// - El código del lote no es una columna: se calcula con generarCodigo() de sus datos, que ya no se editan al embotellar.
// - A cada tabla se le agrega el dueño (la bodega) para las reglas de acceso (RLS); aquí el dueño es el correo de la llave.
// - `ejemplo: true` (lotes y vinos de "Cargar lotes de ejemplo") no se sube.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { PARCELAS } from './lotes-core';
import { lotesEjemplo } from './lotes-ejemplo';
import { useWines } from './wines';

const key = (tabla, email) => `vino.${tabla}.${email}`;
async function load(tabla, email) {
  try { return JSON.parse((await AsyncStorage.getItem(key(tabla, email))) || '[]'); } catch { return []; }
}
async function change(tabla, email, fn) {
  const filas = fn(await load(tabla, email));
  await AsyncStorage.setItem(key(tabla, email), JSON.stringify(filas));
  return filas;
}

// Las parcelas son las de PARCELAS; lo guardado sólo les pone lo que se edita (la clase de suelo)
const conParcelas = filas => PARCELAS.map(p => ({ ...p, clase_suelo: filas.find(f => f.id === p.id)?.clase_suelo ?? null }));
const VACIA = { parcelas: PARCELAS, lotes: [], lecturas: [], listo: false };

// `wines`: lo que devuelve useWineHistory. Los análisis, catas y decisiones de un lote son los vinos con su lote_id.
export function useBodega(email, wines) {
  const { change: changeVinos } = wines;
  const [filas, setFilas] = useState(VACIA);

  useEffect(() => {
    if (!email) return;
    let activo = true;
    Promise.all(['parcelas', 'lotes', 'lecturas'].map(t => load(t, email)))
      .then(([parcelas, lotes, lecturas]) => activo && setFilas({ parcelas: conParcelas(parcelas), lotes, lecturas, listo: true }));
    return () => { activo = false; };
  }, [email]);

  const cambiar = useCallback(async (tabla, fn) => {
    const nuevas = await change(tabla, email, fn);
    setFilas(f => ({ ...f, [tabla]: tabla === 'parcelas' ? conParcelas(nuevas) : nuevas }));
  }, [email]);

  const acciones = useMemo(() => ({
    crearLote: async datos => {
      const lote = { id: Crypto.randomUUID(), ...datos, estado: 'fermentacion', fecha_embotellado: null, creado: new Date().toISOString() };
      await cambiar('lotes', ls => [lote, ...ls]);
      return lote;
    },
    cambiarLote: (id, patch) => cambiar('lotes', ls => ls.map(l => (l.id === id ? { ...l, ...patch } : l))),
    // Sus vinos se quedan en Mis vinos, sueltos; sus lecturas se borran con él
    borrarLote: async id => {
      await changeVinos(vs => vs.map(({ lote_id, ...w }) => (lote_id && lote_id !== id ? { ...w, lote_id } : w)));
      await cambiar('lecturas', xs => xs.filter(x => x.lote_id !== id));
      await cambiar('lotes', ls => ls.filter(l => l.id !== id));
    },
    agregarLectura: (lote_id, lectura) => cambiar('lecturas', xs => [...xs, { id: Crypto.randomUUID(), lote_id, ...lectura }]),
    borrarLectura: id => cambiar('lecturas', xs => xs.filter(x => x.id !== id)),
    asignarVino: (vinoId, lote_id) => changeVinos(vs => vs.map(w => (w.id === vinoId ? { ...w, lote_id } : w))),
    editarParcela: (id, patch) => cambiar('parcelas', ps => conParcelas(ps).map(p => (p.id === id ? { ...p, ...patch } : p))),
    // Los ejemplos van al final de Mis vinos. Cargarlos otra vez los reemplaza, no los duplica.
    cargarEjemplos: async () => {
      const e = lotesEjemplo();
      const suyos = new Set(e.lotes.map(l => l.id));
      await cambiar('lecturas', xs => [...xs.filter(x => !suyos.has(x.lote_id)), ...e.lecturas]);
      await cambiar('lotes', ls => [...ls.filter(l => !l.ejemplo), ...e.lotes]);
      await changeVinos(vs => [...vs.filter(w => !w.ejemplo), ...e.vinos]);
    },
    // Quita sólo lo de ejemplo. Un vino tuyo que estuviera en un lote de ejemplo se queda en Mis vinos, suelto.
    borrarEjemplos: async () => {
      const suyos = new Set(lotesEjemplo().lotes.map(l => l.id));
      await changeVinos(vs => vs.filter(w => !w.ejemplo).map(({ lote_id, ...w }) => (lote_id && !suyos.has(lote_id) ? { ...w, lote_id } : w)));
      await cambiar('lecturas', xs => xs.filter(x => !suyos.has(x.lote_id)));
      await cambiar('lotes', ls => ls.filter(l => !l.ejemplo));
    },
  }), [cambiar, changeVinos]);

  return useMemo(() => ({
    ...filas, ...acciones, vinos: wines.history,
    hayEjemplos: filas.lotes.some(l => l.ejemplo) || wines.history.some(w => w.ejemplo),
    loteDe: w => (w?.lote_id && filas.lotes.find(l => l.id === w.lote_id)) || null,
  }), [filas, acciones, wines.history]);
}

// Celular: Mis vinos, el detalle del lote, Analizar y la tarjeta de decisión leen la misma bodega. Va dentro de WinesProvider.
const Bodega = createContext(null);

export function BodegaProvider({ email, children }) {
  const value = useBodega(email, useWines());
  return <Bodega.Provider value={value}>{children}</Bodega.Provider>;
}

export const useSharedBodega = () => useContext(Bodega);
