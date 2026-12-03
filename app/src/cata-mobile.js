// Ficha de cata en la pestaña Analizar del celular: el selector "Laboratorio | Cata", la barra de probabilidad en vivo
// encima de las pestañas y la hoja "¿Cómo se calcula?". Las piezas de la ficha son las de cata-ui.js (las mismas de la web).
import { useRef, useState } from 'react';
import { Animated, Easing, InputAccessoryView, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CataHowBody, NIVEL_STYLE, tick } from './cata-ui';
import { Button, RIPPLE, ScoreBar } from './components';
import { TabDock } from './mobile-ui';
import { useReducedMotion } from './motion';
import { porcentaje } from './sensorial-core';
import { Sheet } from './sheet';
import { C, F, R } from './theme';

const ios = Platform.OS === 'ios';
const BAR_H = 64;
const BAR_GAP = 12;
export const CATA_BAR_SPACE = BAR_H + BAR_GAP; // aire al final de la pestaña para que la barra no tape nada
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const SAND_RIPPLE = { color: 'rgba(211,190,145,0.24)' }; // el mismo de la barra de pestañas

// Laboratorio | Cata, arriba de Analizar.
// `cataCount`: descriptores marcados; se ven en la pestaña Cata aunque se esté en Laboratorio.
const MODES = [['Laboratorio', 'lab'], ['Cata', 'cata']];
export function ModeSwitch({ value, onChange, cataCount = 0 }) {
  return (
    <ViewSwitch options={MODES} value={value} onChange={onChange} counts={{ cata: cataCount }}
      countLabel={n => `${n} ${n === 1 ? 'descriptor marcado' : 'descriptores marcados'}`} />
  );
}

// Selector de vistas a todo el ancho (Analizar y Mis vinos). No es navegación: Atrás sigue recorriendo las pestañas.
export function ViewSwitch({ options, value, onChange, counts = {}, countLabel }) {
  return (
    <View accessibilityRole="tablist" style={{
      flexDirection: 'row', gap: 4, padding: 4, borderRadius: R.pill, backgroundColor: C.white,
      borderWidth: 1, borderColor: C.line,
    }}>
      {options.map(([label, id]) => {
        const on = value === id;
        const n = counts[id] ?? 0;
        return (
          <Pressable key={id} onPress={() => { if (!on) { tick(); onChange(id); } }} android_ripple={RIPPLE}
            accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={n ? `${label}, ${countLabel(n)}` : label}
            style={({ pressed }) => ({
              flex: 1, minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
              borderRadius: R.pill, overflow: 'hidden', backgroundColor: on ? C.wine : ios && pressed ? C.cream : 'transparent',
            })}>
            <Text style={{ fontFamily: F.bodySb, fontSize: 15, color: on ? C.white : C.ink }}>{label}</Text>
            {n > 0 && (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.white : C.wine }}>
                <Text style={{ fontFamily: F.bodySb, fontSize: 12, color: on ? C.wine : C.white, fontVariant: ['tabular-nums'] }}>{n}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

// La barra se esconde mientras el resultado de la ficha está a la vista (igual que la del laboratorio).
// Recibe los mismos eventos de la pestaña: scroll, alto visible, posición del cuerpo y del resultado.
export function useResultBar() {
  const reduced = useReducedMotion();
  const { top } = useSafeAreaInsets();
  const [anim] = useState(() => new Animated.Value(1));
  const [shown, setShown] = useState(true);
  const shownRef = useRef(true);
  const m = useRef({ scrollY: 0, viewH: 0, bodyY: 0, resY: 0, resH: 0 });

  const show = next => {
    if (next === shownRef.current) return;
    shownRef.current = next;
    setShown(next);
    if (reduced) anim.setValue(next ? 1 : 0);
    else Animated.timing(anim, { toValue: next ? 1 : 0, duration: 200, easing: EASE_OUT, useNativeDriver: true }).start();
  };
  const update = () => {
    const { scrollY, viewH, bodyY, resY, resH } = m.current;
    if (!resH || !viewH) return;
    const resTop = bodyY + resY;
    show(!(resTop < scrollY + viewH - 160 && resTop + resH > scrollY + top + 160));
  };

  return {
    shown, anim,
    onScroll: e => { m.current.scrollY = e.nativeEvent.contentOffset.y; update(); },
    onViewLayout: e => { m.current.viewH = e.nativeEvent.layout.height; update(); },
    onBodyLayout: e => { m.current.bodyY = e.nativeEvent.layout.y; update(); },
    onResultLayout: e => { m.current.resY = e.nativeEvent.layout.y; m.current.resH = e.nativeEvent.layout.height; update(); },
    scrollToResult: scroll => {
      Keyboard.dismiss();
      scroll.current?.scrollTo({ y: Math.max(0, m.current.bodyY + m.current.resY - top - 12), animated: !reduced });
    },
  };
}

// Barra fija encima de las pestañas con la probabilidad en vivo; tocarla baja al detalle. Sin nada marcado pide marcar.
// Con el teclado abierto (nombre o año) se quita para no tapar los campos.
export function CataScoreBar({ r, bar, keyboard, onPress }) {
  const off = !bar.shown || keyboard;
  const pct = r ? porcentaje(r.prob) : null;
  const [bg, fg] = r ? NIVEL_STYLE[r.nivel] : [];
  const content = r ? (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
        <Text style={{ fontFamily: F.display, fontSize: 30, color: C.white, fontVariant: ['tabular-nums'] }}>{pct}</Text>
        <Text style={{ fontFamily: F.displayMd, fontSize: 16, color: C.sage }}>%</Text>
      </View>
      <View style={{ flex: 1, gap: 7 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ backgroundColor: bg, borderRadius: R.pill, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 10, paddingVertical: 2 }}>
            <Text numberOfLines={1} style={{ fontFamily: F.bodySb, fontSize: 12, color: fg }}>{r.nivel}</Text>
          </View>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: F.bodyMd, fontSize: 12, color: C.sand, fontVariant: ['tabular-nums'] }}>≈ {r.puntos} ± {r.margenPuntos} pts</Text>
        </View>
        <ScoreBar value={pct} max={100} />
      </View>
      <Text style={{ fontFamily: F.bodySb, fontSize: 14, color: C.sand }}>Ver</Text>
    </>
  ) : (
    <View style={{ flex: 1 }}>
      <Text style={{ fontFamily: F.bodySb, fontSize: 15, color: C.white }}>Marca lo que percibes</Text>
      <Text style={{ fontFamily: F.body, fontSize: 12, color: C.sage }}>La probabilidad de premium aparece con el primer descriptor.</Text>
    </View>
  );
  const style = { minHeight: BAR_H, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.ink };
  return (
    <TabDock>
      <Animated.View aria-hidden={off} style={{
        margin: BAR_GAP, borderRadius: R.md, boxShadow: '0 8px 24px rgba(32,21,29,0.28)', pointerEvents: off ? 'none' : 'auto',
        opacity: keyboard ? 0 : bar.anim, transform: [{ translateY: bar.anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
      }}>
        {r ? (
          <Pressable onPress={onPress} android_ripple={SAND_RIPPLE} accessibilityRole="button"
            accessibilityLabel={`${r.nivel}: ${pct} % de probabilidad de premium, cerca de ${r.puntos} puntos. Toca para ver el detalle.`}
            style={({ pressed }) => ({ ...style, opacity: ios && pressed ? 0.88 : 1 })}>
            {content}
          </Pressable>
        ) : (
          <View accessible accessibilityLabel="Marca lo que percibes en la ficha para ver la probabilidad de premium." style={style}>{content}</View>
        )}
      </Animated.View>
    </TabDock>
  );
}

// iOS: el teclado numérico del Año no trae "Listo". La misma barra que el Año del laboratorio (KeyboardBar en
// analysis-mobile.js), con la probabilidad en vivo; "Listo" guarda la cata. Un nativeID propio: en la nueva arquitectura
// un InputAccessoryView se engancha a un solo campo, y va después del campo para encontrarlo al montarse. Opacidad 0:
// el rectángulo que el componente nativo también pinta en la pantalla no se ve (ver INLINE_OFF en analysis-mobile.js).
export const CATA_YEAR_ACCESSORY = ios ? 'analizar-teclado-cata-year' : undefined;
export function CataKeyboardBar({ r, onDone }) {
  if (!ios) return null;
  const pct = r ? porcentaje(r.prob) : null;
  const status = r ? `${r.nivel}: ${pct} % de probabilidad de premium` : 'Marca al menos un descriptor para guardar la cata';
  return (
    <InputAccessoryView nativeID={CATA_YEAR_ACCESSORY} backgroundColor={C.ink} style={{ opacity: 0 }}>
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6,
        borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)',
      }}>
        <View accessible accessibilityLabel={status} style={{ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          {r ? (
            <>
              <Text style={{ fontFamily: F.display, fontSize: 24, color: C.white, fontVariant: ['tabular-nums'] }}>{pct} %</Text>
              <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: F.bodyMd, fontSize: 13, color: C.sand }}>{r.nivel}</Text>
            </>
          ) : (
            <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: F.bodySb, fontSize: 15, color: C.white }}>Marca lo que percibes</Text>
          )}
        </View>
        <Button tone="sand" label="Listo" onPress={onDone} />
      </View>
    </InputAccessoryView>
  );
}

// "¿Cómo se calcula?" en una hoja desde abajo (Atrás de Android y el gesto de VoiceOver la cierran)
export function CataHowSheet({ visible, onClose }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="¿Cómo se calcula?" closeLabel="Cerrar">
      <CataHowBody />
    </Sheet>
  );
}
