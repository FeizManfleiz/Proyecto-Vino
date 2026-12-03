// "Mis vinos": predicciones guardadas por usuario en el dispositivo.
// shortcut: AsyncStorage local igual que auth.js; mover al backend junto con las cuentas.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { limitWines } from './mobile-logic';
import { CALIDAD_MAX } from './model-core';

const key = email => `vino.history.${email}`;
const MAX = 50; // vinos sueltos; los que pertenecen a un lote no tienen límite

// Un vino guardado cuando la escala llegaba a 10 se lee con el tope de hoy
const conTope = w => (w.quality > CALIDAD_MAX ? { ...w, quality: CALIDAD_MAX } : w);

export async function loadHistory(email) {
  try { return JSON.parse((await AsyncStorage.getItem(key(email))) || '[]').map(conTope); } catch { return []; }
}

// Cambia la lista con `fn(lista) → lista nueva` y la guarda
export async function changeWines(email, fn) {
  const list = fn(await loadHistory(email));
  await AsyncStorage.setItem(key(email), JSON.stringify(list));
  return list;
}

export const saveWine = (email, item) => changeWines(email, list => limitWines(
  [{ ...item, id: Date.now().toString(36), date: new Date().toISOString() }, ...list], MAX));

// Cambia campos de un vino guardado sin tocar el resto (p. ej. `decision`, la decisión de Sergio en la tarjeta)
export const updateWine = (email, id, patch) => changeWines(email, list => list.map(w => (w.id === id ? { ...w, ...patch } : w)));

export const removeWine = (email, id) => changeWines(email, list => list.filter(w => w.id !== id));

// Orden de Mis vinos en el celular ('date' o 'quality'); se recuerda en el dispositivo
const SORT = 'vino.misVinosOrden';
export const loadSort = async () => ((await AsyncStorage.getItem(SORT)) === 'quality' ? 'quality' : 'date');
export const saveSort = by => AsyncStorage.setItem(SORT, by);

const TIP = 'vino.tipSeen';
export const tipSeen = async () => (await AsyncStorage.getItem(TIP)) === '1';
export const markTipSeen = () => AsyncStorage.setItem(TIP, '1');
