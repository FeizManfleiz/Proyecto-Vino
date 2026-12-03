// Movimiento de lotes y parcelas (web y celular), con Reanimated: corre en el hilo de UI y nunca bloquea un toque.
// Reglas: 150 a 300 ms, ease-out para lo que entra y resortes para lo que se toca; con "reducir movimiento" todo aparece directo.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, View } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, useReducedMotion as useReducidoAlAbrir, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from './motion';
import { C, R, web } from './theme';

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1); // la curva de la app
export const EASE_TRAZO = Easing.bezier(0.33, 1, 0.68, 1); // más suave: para que se alcance a ver cómo se dibuja una línea
export const RESORTE = { duration: 300, dampingRatio: 0.7 };

// El ajuste del sistema: el de Reanimated se conoce desde el primer cuadro, y el de motion.js se entera si cambia después
export function useSinMovimiento() {
  const alAbrir = useReducidoAlAbrir();
  return useReducedMotion() || alAbrir;
}

// ---------- Cuándo ----------
// Una entrada sale una sola vez mientras la app está abierta. Sin `clave`, siempre.
const vistas = new Set();
export function usePrimeraVez(clave, ver = true) {
  const [primera] = useState(() => !vistas.has(clave));
  useEffect(() => { if (ver && clave) vistas.add(clave); }, [ver, clave]);
  return primera;
}

// Para dibujar una gráfica cuando se ve y no antes. La web usa IntersectionObserver; en el celular la pantalla que se
// desplaza (Lote.js) envuelve su contenido en <Visor.Provider> y avisa en cada scroll. Sin Visor, se ve desde el inicio.
const TRANSICION = 350; // lo que tarda en entrar la pantalla: antes de eso nada se dibujaría a la vista
export const Visor = createContext(null);
export function useVisor() {
  const oyentes = useRef(new Set());
  const abierto = useRef(false);
  const avisar = useCallback(() => { if (abierto.current) oyentes.current.forEach(f => f()); }, []);
  useEffect(() => {
    const t = setTimeout(() => { abierto.current = true; avisar(); }, TRANSICION);
    return () => clearTimeout(t);
  }, [avisar]);
  const visor = useMemo(() => ({
    abierto: () => abierto.current,
    suscribir: f => { oyentes.current.add(f); return () => oyentes.current.delete(f); },
  }), []);
  return [visor, avisar];
}
// `parte`: cuánto de la pieza tiene que verse
export function useEnVista(parte = 0.4) {
  const visor = useContext(Visor);
  const sin = useSinMovimiento();
  const ref = useRef(null);
  const [visto, setVisto] = useState(() => (web ? typeof IntersectionObserver === 'undefined' : !visor));
  const medir = useCallback(() => {
    if (web || (visor && !visor.abierto())) return;
    ref.current?.measureInWindow((_, y, __, h) => { if (h && y + h * parte < Dimensions.get('window').height) setVisto(true); });
  }, [visor, parte]);
  useEffect(() => {
    if (visto) return;
    if (!web) return visor.suscribir(medir);
    const o = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) setVisto(true); }, { threshold: parte, rootMargin: '0px 0px -8% 0px' });
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, [visto, visor, medir, parte]);
  return { ref, visto: visto || sin, medir }; // `medir` va en onLayout
}

// ---------- Piezas ----------
// Tarjeta que entra con un fundido hacia arriba; `i` la escalona (40 ms, hasta la sexta)
export function Entrada({ clave, i = 0, ver = true, style, children }) {
  const sin = useSinMovimiento();
  const animar = usePrimeraVez(clave, ver) && !sin;
  const p = useSharedValue(animar ? 0 : 1);
  useEffect(() => {
    if (!animar) p.set(1);
    else if (ver) p.set(withDelay(Math.min(i, 5) * 40, withTiming(1, { duration: 200, easing: EASE_OUT })));
  }, [ver, animar, i, p]);
  const st = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ translateY: (1 - p.get()) * 12 }] }));
  return <Animated.View style={[style, st]}>{children}</Animated.View>;
}

// Respuesta al dedo: la tarjeta se encoge a 0.97 y regresa con resorte
export function usePresion() {
  const sin = useSinMovimiento();
  const s = useSharedValue(1);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return [st, {
    onPressIn: () => { if (!sin) s.set(withTiming(0.97, { duration: 120, easing: EASE_OUT })); },
    onPressOut: () => { s.set(withSpring(1, RESORTE)); },
  }];
}

// Descubre lo que tiene adentro de izquierda a derecha, como si se dibujara. Sólo mueve dos capas en sentido contrario (sin
// recalcular el layout): la de afuera recorta y la de adentro se queda quieta.
export function Barrido({ ver, w, h, delay = 0, duration = 300, easing = EASE_TRAZO, children }) {
  const sin = useSinMovimiento();
  const p = useSharedValue(0);
  useEffect(() => {
    if (ver) p.set(sin ? 1 : withDelay(delay, withTiming(1, { duration, easing })));
  }, [ver, sin, delay, duration, easing, p]);
  const afuera = useAnimatedStyle(() => ({ transform: [{ translateX: (p.get() - 1) * w }] }));
  const adentro = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.get()) * w }] }));
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: w, height: h, overflow: 'hidden', pointerEvents: 'none' }, afuera]}>
      <Animated.View style={[{ width: w, height: h }, adentro]}>{children}</Animated.View>
    </Animated.View>
  );
}

// Aparece en su lugar, después de otra cosa
export function Aparece({ ver, delay = 0, children }) {
  const sin = useSinMovimiento();
  const p = useSharedValue(0);
  useEffect(() => {
    if (ver) p.set(sin ? 1 : withDelay(delay, withTiming(1, { duration: 200, easing: EASE_OUT })));
  }, [ver, sin, delay, p]);
  const st = useAnimatedStyle(() => ({ opacity: p.get() }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, pointerEvents: 'none' }, st]}>{children}</Animated.View>;
}

// Un solo latido sobre el punto donde empieza el problema
export function Latido({ ver, x, y, r, delay }) {
  const sin = useSinMovimiento();
  const p = useSharedValue(1);
  useEffect(() => {
    if (ver && !sin) p.set(withDelay(delay, withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 300, easing: EASE_TRAZO }))));
  }, [ver, sin, delay, p]);
  const st = useAnimatedStyle(() => ({ opacity: (1 - p.get()) * 0.55, transform: [{ scale: 1 + p.get() * 2 }] }));
  return <Animated.View style={[{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: C.mauve, pointerEvents: 'none' }, st]} />;
}

// De provisional a definitivo: cuando `activo` pasa a true, un destello arena y un resorte corto, una vez
export function useDestello(activo) {
  const sin = useSinMovimiento();
  const brillo = useSharedValue(0);
  const escala = useSharedValue(1);
  const antes = useRef(activo);
  useEffect(() => {
    if (activo && !antes.current && !sin) {
      brillo.set(withSequence(withTiming(1, { duration: 150, easing: EASE_OUT }), withDelay(150, withTiming(0, { duration: 300, easing: EASE_TRAZO }))));
      escala.set(withSequence(withTiming(1.1, { duration: 150, easing: EASE_OUT }), withSpring(1, RESORTE)));
    }
    antes.current = activo;
  }, [activo, sin, brillo, escala]);
  const insignia = useAnimatedStyle(() => ({ transform: [{ scale: escala.get() }] }));
  const halo = useAnimatedStyle(() => ({ opacity: brillo.get(), transform: [{ scale: 1 + (1 - brillo.get()) * 0.12 }] }));
  const texto = useAnimatedStyle(() => ({ opacity: brillo.get() }));
  return useMemo(() => ({ insignia, halo, texto }), [insignia, halo, texto]);
}
export function Destello({ d, children }) {
  return (
    <Animated.View style={d.insignia}>
      <Animated.View style={[{ position: 'absolute', left: -5, right: -5, top: -5, bottom: -5, borderRadius: R.pill, backgroundColor: C.sand, pointerEvents: 'none' }, d.halo]} />
      <View>{children}</View>
    </Animated.View>
  );
}
