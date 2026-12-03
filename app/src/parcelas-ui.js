// Parcelas P1 a P6 (web y celular): el mapa que se toca, el resumen de una parcela (en el celular va en la hoja; en la web,
// al lado del mapa) y su tarjeta, donde se edita la clase de suelo. Los datos salen de resumenParcela() (lotes-core.js).
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cubicBezier, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { decisionDeVino } from './analysis';
import { tick } from './cata-ui';
import { Button, Card, Field, Icon, RIPPLE } from './components';
import { DESTINOS, ORDEN_DESTINOS } from './decision-core';
import { Notice } from './decision-ui';
import { centro, DEFINICION_PROVISIONAL, ESTADOS, MAPA, perimetro, resumenParcela, VARIEDADES, zona } from './lotes-core';
import { EASE_OUT, EASE_TRAZO, RESORTE, useEnVista, usePrimeraVez, useSinMovimiento } from './lotes-motion';
import { Cifra, cuenta, Ejemplo, useDespliegue, useGuardar } from './lotes-ui';
import { C, F, web } from './theme';

const ios = Platform.OS === 'ios';
const cursor = web ? 'pointer' : undefined;
const destinoDe = w => decisionDeVino(w)?.destino.id ?? null;
const SUELO_MAX = 40;

// resumenParcela() de las seis, en orden
export function useParcelas(bodega) {
  const { parcelas, lotes, lecturas, vinos } = bodega;
  return useMemo(() => parcelas.map(p => resumenParcela(p, { lotes, lecturas, vinos, destinoDe })), [parcelas, lotes, lecturas, vinos]);
}

// { reserva: 2, joven: 1 } → "2 Reserva y 1 Línea joven"; con uno solo, "Reserva"
export function destinosTexto(conteo) {
  const xs = ORDEN_DESTINOS.filter(id => conteo[id]).map(id => [conteo[id], DESTINOS[id].nombre]);
  if (!xs.length) return null;
  if (xs.length === 1 && xs[0][0] === 1) return xs[0][1];
  const t = xs.map(([n, nombre]) => `${n} ${nombre}`);
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0];
}

// El destino de la parcela, y de cuántos lotes sale si no todos tienen análisis o cata
export function destinoParcela(r) {
  const n = Object.values(r.destinos).reduce((s, x) => s + x, 0);
  return n && n < r.n ? `${destinosTexto(r.destinos)} (${n} de ${cuenta(r.n, 'lote', 'lotes')})` : destinosTexto(r.destinos);
}

// ---------- Mapa ----------
const BORDE = 2.5;
const [T_TRAZO, DESFASE] = [300, 60]; // al verse por primera vez, los contornos se dibujan uno tras otro
const Trazo = Animated.createAnimatedComponent(Path);
const CURVA = cubicBezier(0.23, 1, 0.32, 1);

// Lo que dice cada parcela en el mapa, y con palabras para lectores de pantalla
const corto = r => (r.premium == null ? null : `${r.ejemplo ? 'Ej. ' : ''}${r.premium} %`);
const vozParcela = r => [
  `Parcela ${r.parcela.id}`, r.n ? cuenta(r.n, 'lote', 'lotes') : 'sin lotes', r.ejemplo && 'de ejemplo',
  r.premium != null && `${r.premium} % premium en promedio`, r.alertas > 0 && 'con una fermentación que revisar',
].filter(Boolean).join(', ');

// Una parcela: su terreno en un recuadro propio y su zona de toque, que es toda la forma (un rectángulo girado como el
// terreno, de al menos 48 px por lado). Al elegirla se pinta de vino y se levanta con resorte; debajo queda su huella.
// `dibujo`: 'espera' | 'traza' | 'listo'. Se puede tocar desde el primer cuadro, aunque todavía se esté dibujando.
function Parcela({ r, i, k, on, dibujo, onSelect }) {
  const { id, contorno } = r.parcela;
  const sin = useSinMovimiento();
  const trazada = useSharedValue(dibujo === 'listo' ? 1 : 0);
  const elegida = useSharedValue(on ? 1 : 0); // relleno
  const alto = useSharedValue(on ? 1 : 0); // cuánto se levanta
  useEffect(() => {
    if (dibujo === 'listo') trazada.set(1);
    else if (dibujo === 'traza') trazada.set(withDelay(i * DESFASE, withTiming(1, { duration: T_TRAZO, easing: EASE_TRAZO })));
  }, [dibujo, i, trazada]);
  useEffect(() => {
    elegida.set(withTiming(on ? 1 : 0, { duration: 150, easing: EASE_OUT }));
    alto.set(sin ? 0 : withSpring(on ? 1 : 0, RESORTE));
  }, [on, sin, elegida, alto]);

  const xs = contorno.map(p => p[0] * k);
  const ys = contorno.map(p => p[1] * k);
  const [x0, y0] = [Math.min(...xs) - BORDE, Math.min(...ys) - BORDE];
  const [w, h] = [Math.max(...xs) - x0 + BORDE, Math.max(...ys) - y0 + BORDE];
  const d = `${contorno.map(([x, y], j) => `${j ? 'L' : 'M'}${(x * k - x0).toFixed(1)} ${(y * k - y0).toFixed(1)}`).join('')}Z`;
  const largo = perimetro(contorno) * k + 10;
  const lugar = { position: 'absolute', left: x0, top: y0, width: w, height: h };

  const levantada = useAnimatedStyle(() => ({ transform: [{ translateY: alto.get() * -4 }] }));
  const huella = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, alto.get())) * 0.22 }));
  const pintada = useAnimatedStyle(() => ({ opacity: elegida.get() }));
  const rotulo = useAnimatedStyle(() => ({ opacity: Math.max(0, trazada.get() * 2 - 1) }));
  const contornoProps = useAnimatedProps(() => ({ strokeDashoffset: (1 - trazada.get()) * largo, fillOpacity: Math.max(0, trazada.get() * 2 - 1) }));
  const forma = { d, fill: r.n ? C.sage : C.white, stroke: C.wine, strokeWidth: BORDE, strokeLinejoin: 'round' };

  const z = zona(contorno);
  const [zw, zh] = [Math.max(48, z.w * k), Math.max(48, z.h * k)];
  const [cx, cy] = centro(contorno);
  const sub = corto(r);
  const franja = z.h * k < 64; // parcela baja y larga: el nombre sigue su inclinación, en un solo renglón
  const texto = (apagado, estilo) => [estilo, { color: on ? C.white : apagado }, sin ? null : { transitionProperty: 'color', transitionDuration: 150, transitionTimingFunction: CURVA }];
  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: 'box-none', zIndex: on ? 1 : 0 }]}>
      <Animated.View style={[lugar, { pointerEvents: 'none' }, huella]}><Svg width={w} height={h}><Path d={d} fill={C.ink} /></Svg></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }, levantada]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={w} height={h} style={lugar}>
          {dibujo === 'listo' ? <Path {...forma} /> : <Trazo {...forma} strokeLinecap="round" strokeDasharray={[largo, largo + 20]} animatedProps={contornoProps} />}
        </Svg>
        <Animated.View style={[lugar, pintada]}><Svg width={w} height={h}><Path {...forma} fill={C.wine} /></Svg></Animated.View>
        <Animated.View style={[{ position: 'absolute', left: cx * k - 65, top: cy * k - 30, width: 130, height: 60, alignItems: 'center', justifyContent: 'center',
          flexDirection: franja ? 'row' : 'column', columnGap: 8, transform: [{ rotate: franja ? `${MAPA.giro}deg` : '0deg' }] }, rotulo]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Animated.Text maxFontSizeMultiplier={1.2} style={texto(C.wine, { fontFamily: F.display, fontSize: 20, lineHeight: 25 })}>{id}</Animated.Text>
            {r.alertas ? <Icon name="alert" size={15} color={on ? C.white : C.wine} /> : null}
          </View>
          {sub ? <Animated.Text maxFontSizeMultiplier={1.1} style={texto(C.ink, { fontFamily: F.bodySb, fontSize: 12, lineHeight: 15 })}>{sub}</Animated.Text> : null}
        </Animated.View>
      </Animated.View>
      <Pressable onPress={() => { tick(); onSelect(id); }} accessibilityRole="button" accessibilityLabel={vozParcela(r)} accessibilityHint="Abre su resumen"
        accessibilityState={{ selected: on }}
        style={({ pressed, hovered }) => ({
          position: 'absolute', left: z.cx * k - zw / 2, top: z.cy * k - zh / 2, width: zw, height: zh, borderRadius: 6, cursor,
          transform: [{ rotate: `${MAPA.giro}deg` }], backgroundColor: !on && (pressed || hovered) ? `${C.wine}1f` : 'transparent',
        })} />
    </View>
  );
}

export function MapaParcelas({ resumenes, seleccion, onSelect }) {
  const [w, setW] = useState(0);
  const { ref, visto, medir } = useEnVista();
  const sin = useSinMovimiento();
  const primera = usePrimeraVez('mapa', visto);
  const [listo, setListo] = useState(!primera);
  const traza = visto && w > 0 && !listo;
  useEffect(() => {
    if (!traza) return;
    const t = setTimeout(() => setListo(true), T_TRAZO + DESFASE * resumenes.length + 60); // ya dibujado: contornos completos, sin trazo animado
    return () => clearTimeout(t);
  }, [traza, resumenes.length]);
  const dibujo = listo || sin ? 'listo' : traza ? 'traza' : 'espera';
  const clave = (icono, texto) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {icono}
      <Text style={{ flex: 1, fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{texto}</Text>
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <View ref={ref} collapsable={false} onLayout={e => { setW(Math.round(e.nativeEvent.layout.width)); medir(); }} style={{ width: '100%', aspectRatio: MAPA.ancho / MAPA.alto }}>
        {w > 0 ? resumenes.map((r, i) => <Parcela key={r.parcela.id} r={r} i={i} k={w / MAPA.ancho} on={seleccion === r.parcela.id} dibujo={dibujo} onSelect={onSelect} />) : null}
      </View>
      <View style={{ gap: 4 }}>
        <Text style={{ fontFamily: F.bodySb, fontSize: 14, lineHeight: 20, color: C.ink }}>{MAPA.leyenda}.</Text>
        {resumenes.some(r => r.n) ? clave(<View style={{ width: 16, height: 16, borderRadius: 4, borderWidth: 2, borderColor: C.wine, backgroundColor: C.sage }} />,
          `Con lotes. El número es su % premium promedio${resumenes.some(r => r.ejemplo) ? '; “Ej.” es de ejemplo.' : '.'}`) : null}
        {resumenes.some(r => r.alertas) ? clave(<Icon name="alert" size={16} color={C.wine} />, 'Con una fermentación por revisar hoy.') : null}
      </View>
    </View>
  );
}

// ---------- Resumen de una parcela ----------
function Dato({ t, children }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.muted }}>{t}</Text>
      {typeof children === 'string' ? <Text style={{ fontFamily: F.bodyMd, fontSize: 15, lineHeight: 22, color: C.ink }}>{children}</Text> : children}
    </View>
  );
}

// Las cifras para decidir la inversión: cuántos lotes, % premium promedio (y de cuántos sale), destinos y decisiones
function Cifras({ r }) {
  const decisiones = destinosTexto(r.decisiones);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <Cifra valor={r.n} rotulo={r.n === 1 ? 'lote' : 'lotes'} />
        <Cifra valor={r.premium} unidad="%" color={C.olive}
          rotulo={r.conCata ? `premium promedio, de ${cuenta(r.conCata, 'lote con cata', 'lotes con cata')}` : 'premium promedio, falta una cata'} />
      </View>
      <Dato t="Destino recomendado">{destinoParcela(r) ?? 'Falta un análisis o una cata'}</Dato>
      <Dato t="Decisiones registradas">{decisiones ? `${decisiones} (${r.decididos} de ${cuenta(r.n, 'lote', 'lotes')})` : 'Ninguna todavía'}</Dato>
      {r.alertas ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name="alert" size={18} color={C.wine} />
          <Text style={{ flex: 1, fontFamily: F.bodySb, fontSize: 14, lineHeight: 20, color: C.wine }}>{cuenta(r.alertas, 'fermentación', 'fermentaciones')} por revisar hoy</Text>
        </View>
      ) : null}
    </View>
  );
}

function LotesDeParcela({ r, onLote }) {
  if (!r.n) return null;
  return (
    <View>
      {r.lotes.map(x => (
        <Pressable key={x.lote.id} onPress={() => onLote(x.lote)} android_ripple={RIPPLE} accessibilityRole="button" accessibilityLabel={`Lote ${x.codigo}, ${VARIEDADES[x.lote.variedad]}, ${ESTADOS[x.lote.estado]}`}
          style={({ pressed, hovered }) => ({
            minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line, cursor,
            backgroundColor: (ios && pressed) || hovered ? C.cream : 'transparent',
          })}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bodySb, fontSize: 15, lineHeight: 21, color: C.ink }}>{x.codigo}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{VARIEDADES[x.lote.variedad]} · {ESTADOS[x.lote.estado]}</Text>
          </View>
          <Icon name="chevron" color={C.muted} />
        </Pressable>
      ))}
    </View>
  );
}

const Marcas = ({ r }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
    <Text style={{ fontFamily: F.bodyMd, fontSize: 15, color: C.muted }}>{r.parcela.valle}</Text>
    {r.ejemplo ? <Ejemplo /> : null}
  </View>
);
const SinLotes = () => <Text style={{ fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.muted }}>Todavía no hay lotes de esta parcela.</Text>;
const Definicion = () => <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted }}>{DEFINICION_PROVISIONAL}</Text>;
const suelo = p => p.clase_suelo ?? 'Pendiente';

// Contenido de la hoja (celular) y del panel (web)
export function ParcelaResumen({ r, onLote, onEditar }) {
  return (
    <View style={{ gap: 16 }}>
      <Marcas r={r} />
      {r.n ? <Cifras r={r} /> : <SinLotes />}
      <View style={{ gap: 6 }}>
        <Dato t="Clase de suelo">{suelo(r.parcela)}</Dato>
        <Definicion />
      </View>
      {onEditar ? <Button kind="outline" icon="edit" label="Editar clase de suelo" onPress={() => onEditar(r.parcela.id)} /> : null}
      <LotesDeParcela r={r} onLote={onLote} />
    </View>
  );
}

// ---------- Tarjeta de una parcela, con la clase de suelo editable ----------
// `editando` lo controla la pantalla: desde la hoja también se llega a editar.
export function ParcelaCard({ r, bodega, onLote, editando, onEditar }) {
  const p = r.parcela;
  const animar = useDespliegue();
  return (
    <Card style={{ padding: 20, gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 32, lineHeight: 39, color: C.ink }}>Parcela {p.id}</Text>
        <Marcas r={r} />
      </View>
      {r.n ? <Cifras r={r} /> : <SinLotes />}
      <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 14 }}>
        {editando ? <EditarSuelo p={p} bodega={bodega} onCerrar={() => { animar(); onEditar(null); }} /> : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}><Dato t="Clase de suelo">{suelo(p)}</Dato></View>
            <Button kind="outline" icon="edit" label="Editar" a11y={`Editar la clase de suelo de ${p.id}`} onPress={() => { animar(); onEditar(p.id); }} style={{ paddingHorizontal: 18 }} />
          </View>
        )}
        <Definicion />
      </View>
      <LotesDeParcela r={r} onLote={onLote} />
    </Card>
  );
}

function EditarSuelo({ p, bodega, onCerrar }) {
  const [txt, setTxt] = useState(p.clase_suelo ?? '');
  const [st, guardar] = useGuardar();
  const listo = async () => { if (await guardar(() => bodega.editarParcela(p.id, { clase_suelo: txt.trim() || null }))) onCerrar(); };
  return (
    <View style={{ gap: 12 }}>
      <Field label={`Clase de suelo de ${p.id}`} value={txt} onChangeText={setTxt} placeholder="Ej. Franco arenoso" maxLength={SUELO_MAX} autoFocus
        returnKeyType="done" onSubmitEditing={listo} style={{ marginBottom: 0 }} />
      <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>Déjala vacía si todavía no hay clasificación: queda como Pendiente.</Text>
      {st.error ? <Notice text={st.error} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button icon="check" label="Guardar" onPress={listo} loading={st.busy} />
        <Button kind="ghost" label="Cancelar" onPress={onCerrar} />
      </View>
    </View>
  );
}
