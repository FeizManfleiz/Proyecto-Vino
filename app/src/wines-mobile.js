// Lista de la pestaña Mis vinos (sólo celular; la web sigue con HistoryCard de analysis-ui.js).
// Filas de 72 px, ordenar por fecha o calificación, y borrar deslizando a la izquierda o con el ícono, siempre con
// confirmación. Los gestos son de Gesture Handler (ReanimatedSwipeable) y corren en el hilo de UI.
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { Easing, Extrapolation, FadeOut, interpolate, LinearTransition, ReduceMotion, useAnimatedStyle } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { wineView } from './cata-ui';
import { Card, Icon, Kicker, P, RIPPLE, RIPPLE_ROUND, Segmented } from './components';
import { loadSort, saveSort } from './history';
import { generarCodigo } from './lotes-core';
import { sortWines } from './mobile-logic';
import { C, F, R } from './theme';
import { wineLabel } from './wines';

const ios = Platform.OS === 'ios';
const ACTION_W = 96; // panel "Borrar" que aparece detrás de la fila
const SORTS = [['Recientes', 'date'], ['Calificación', 'quality']];
// Al borrar, la fila se desvanece y las de abajo suben a cerrar el hueco; al cambiar el orden se reacomodan.
// Con "reducir movimiento" el sistema las quita (ReduceMotion.System).
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const MOVE = LinearTransition.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
const LEAVE = FadeOut.duration(150).reduceMotion(ReduceMotion.System);

// Con espacio no separable: "1 dic" no se parte entre dos líneas
const saved = w => new Date(w.date).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace(/ /g, ' ');

// Panel vino detrás de la fila: el ícono crece y se aclara mientras se desliza
function DeleteAction({ progress }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0.4, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.get(), [0, 1], [0.85, 1], Extrapolation.CLAMP) }],
  }));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: ACTION_W, backgroundColor: C.wine, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ alignItems: 'center', gap: 4 }, style]}>
        <Icon name="trash" color={C.white} />
        <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.white }}>Borrar</Text>
      </Animated.View>
    </View>
  );
}

// Una fila: tocarla abre el vino; su botón de tarjeta abre la tarjeta de decisión; deslizarla a la izquierda (o el
// ícono) pide confirmar el borrado. `onDelete` resuelve true si se borró; si se cancela, la fila regresa sola.
function WineRow({ w, first, lote, onOpen, onDecision, onDelete }) {
  const swipe = useRef(null);
  const v = wineView(w); // "Sin laboratorio": su probabilidad de premium en lugar de la calificación
  const label = wineLabel(w);
  const codigo = lote ? generarCodigo(lote) : null; // ya dice la cosecha
  const meta = [...v.meta, !lote && w.vintage && `Cosecha ${w.vintage}`, saved(w)].filter(Boolean).join(' · ');

  // Al soltar pasado el umbral: una vibración y el diálogo, en el mismo momento en que el panel queda abierto
  const onSwiped = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (!(await onDelete(w))) swipe.current?.close();
  };

  return (
    <Animated.View layout={MOVE} exiting={LEAVE} style={{ borderTopWidth: first ? 0 : 1, borderTopColor: C.line }}>
      <ReanimatedSwipeable ref={swipe} renderRightActions={progress => <DeleteAction progress={progress} />}
        overshootRight={false} rightThreshold={ACTION_W / 2} onSwipeableWillOpen={onSwiped}
        childrenContainerStyle={{ backgroundColor: C.white }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={() => onOpen(w)} android_ripple={RIPPLE}
            accessibilityRole="button" accessibilityLabel={[label, v.a11y, codigo && `lote ${codigo}`, meta].filter(Boolean).join(', ')}
            accessibilityHint="Abre el vino en Analizar"
            accessibilityActions={[{ name: 'decision', label: 'Tarjeta de decisión' }, { name: 'delete', label: 'Borrar' }]}
            onAccessibilityAction={e => {
              if (e.nativeEvent.actionName === 'decision') onDecision(w);
              if (e.nativeEvent.actionName === 'delete') onDelete(w);
            }}
            style={({ pressed }) => ({
              flex: 1, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingLeft: 16,
              backgroundColor: ios && pressed ? C.cream : 'transparent',
            })}>
            <View style={{
              width: 56, height: 48, borderRadius: R.sm, alignItems: 'center', justifyContent: 'center',
              backgroundColor: v.bg, borderWidth: 1, borderColor: C.line,
            }}>
              <Text style={{ fontFamily: F.display, fontSize: 20, color: v.fg, fontVariant: ['tabular-nums'] }}>{v.badge}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              {/* El año ya va en la línea de abajo ("Cosecha 2021") */}
              <Text numberOfLines={lote ? 2 : 1} style={{ fontFamily: F.bodySb, fontSize: 16, color: C.ink }}>{w.name}</Text>
              {lote ? <Text style={{ fontFamily: F.bodyMd, fontSize: 13, lineHeight: 18, color: C.wine }}>{codigo}</Text> : null}
              <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{meta}</Text>
            </View>
          </Pressable>
          <Pressable onPress={() => onDecision(w)} android_ripple={RIPPLE_ROUND} accessibilityRole="button"
            accessibilityLabel={`Tarjeta de decisión de ${label}`}
            style={({ pressed }) => ({
              width: 60, minHeight: 48, borderRadius: R.sm, marginLeft: 4, alignItems: 'center', justifyContent: 'center', gap: 2,
              backgroundColor: ios && pressed ? C.cream : 'transparent',
            })}>
            <Icon name="decision" size={20} color={C.wine} />
            <Text style={{ fontFamily: F.bodySb, fontSize: 12, color: C.wine }}>Tarjeta</Text>
          </Pressable>
          <Pressable onPress={() => onDelete(w)} android_ripple={RIPPLE_ROUND} accessibilityRole="button" accessibilityLabel={`Borrar ${label}`}
            style={({ pressed }) => ({
              width: 48, height: 48, borderRadius: 24, marginRight: 6, alignItems: 'center', justifyContent: 'center',
              backgroundColor: ios && pressed ? C.cream : 'transparent',
            })}>
            <Icon name="trash" size={20} color={C.muted} />
          </Pressable>
        </View>
      </ReanimatedSwipeable>
    </Animated.View>
  );
}

// La tarjeta de Mis vinos: orden arriba (con dos o más vinos) y las filas. `loteDe(w)`: el lote del vino, o null.
export function WineList({ history, loteDe, onOpen, onDecision, onDelete, empty, emptyAction }) {
  const [sort, setSort] = useState('date');
  useEffect(() => { loadSort().then(setSort); }, []);
  const choose = by => { setSort(by); saveSort(by); };

  if (history.length === 0) {
    return (
      <Card style={{ padding: 20 }}>
        <Kicker>MIS VINOS</Kicker>
        <P size={15} color={C.muted}>{empty}</P>
        {emptyAction}
      </Card>
    );
  }
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      {history.length > 1 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: 16, paddingBottom: 12 }}>
          <Kicker style={{ marginBottom: 0 }}>ORDENAR POR</Kicker>
          <Segmented minHeight={48} label="Ordenar por" options={SORTS} value={sort} onChange={choose} />
        </View>
      )}
      <View style={{ borderTopWidth: history.length > 1 ? 1 : 0, borderTopColor: C.line }}>
        {sortWines(history, sort).map((w, i) => <WineRow key={w.id} w={w} first={i === 0} lote={loteDe(w)} onOpen={onOpen} onDecision={onDecision} onDelete={onDelete} />)}
      </View>
    </Card>
  );
}
