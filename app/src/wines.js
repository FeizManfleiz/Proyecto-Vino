import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { changeWines, loadHistory, removeWine, saveWine, updateWine } from './history';
import { bestWine } from './mobile-logic';

export const wineLabel = w => `${w.name}${w.vintage ? ` · ${w.vintage}` : ''}`;

// "Mis vinos" de un usuario: se carga una vez y se actualiza al guardar, registrar una decisión o borrar.
// `save` devuelve el vino guardado (con su id).
export function useWineHistory(email) {
  const [history, setHistory] = useState([]);

  useEffect(() => {
    if (!email) return;
    let active = true;
    loadHistory(email).then(list => active && setHistory(list));
    return () => { active = false; };
  }, [email]);

  const save = useCallback(async item => {
    const list = await saveWine(email, item);
    setHistory(list);
    return list[0];
  }, [email]);
  const update = useCallback(async (id, patch) => setHistory(await updateWine(email, id, patch)), [email]);
  const remove = useCallback(async id => setHistory(await removeWine(email, id)), [email]);
  const change = useCallback(async fn => setHistory(await changeWines(email, fn)), [email]); // varios a la vez (lotes.js)
  const best = useMemo(() => bestWine(history), [history]); // los vinos sin laboratorio y los de ejemplo no cuentan

  return useMemo(() => ({ history, save, update, remove, change, best }), [history, save, update, remove, change, best]);
}

// En el celular las pestañas comparten la misma lista: guardar en Analizar aparece en Mis vinos
const Wines = createContext(null);

export function WinesProvider({ email, children }) {
  const value = useWineHistory(email);
  return <Wines.Provider value={value}>{children}</Wines.Provider>;
}

export const useWines = () => useContext(Wines);
