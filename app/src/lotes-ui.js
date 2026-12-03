// Lotes (web y celular): la tarjeta de un lote, su detalle (estado, evolución, fermentación, análisis y tarjeta de
// decisión), el formulario para crear uno y el selector de lote de "Guardar en Mis vinos". Todo lo que se calcula es de
// lotes-core.js; aquí sólo se pinta. `bodega` es lo que devuelve useBodega (lotes.js).
import { useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation, Platform, Pressable, Text, View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { decisionDeVino } from './analysis';
import { PillRadio, tick, VarietyPicker, wineView } from './cata-ui';
import { Button, Card, Field, Icon, Kicker, P, RIPPLE, RIPPLE_ROUND, Segmented } from './components';
import { DESTINOS } from './decision-core';
import { EJEMPLO_NOTA, Notice, Pill } from './decision-ui';
import { confirm } from './dialogs';
import { EvolucionChart, FermentacionChart, Tendencia } from './lotes-charts';
import {
  avisoLote, codigoParcial, deIsoDia, errorLote, escribirFecha, ESTADOS, generarCodigo, leerEmbotellado, leerLectura, mascaraFecha, ORDEN_ESTADOS,
  ordenarLotes, PARCELAS, RECIPIENTES, recipienteTexto, resumenLote, VARIEDADES,
} from './lotes-core';
import { CURVA_EJEMPLO } from './lotes-ejemplo';
import { Destello, useDestello, usePresion, useSinMovimiento } from './lotes-motion';
import { useReducedMotion } from './motion';
import { CALIDAD_MAX } from './model-core';
import { C, F, R, web } from './theme';
import { wineLabel } from './wines';

const ios = Platform.OS === 'ios';
const cursor = web ? 'pointer' : undefined;
const BOTONES = { gap: 8, flexDirection: web ? 'row' : 'column', flexWrap: web ? 'wrap' : 'nowrap' };
const ANCHO = { alignSelf: web ? 'flex-start' : 'stretch' }; // botones: a lo ancho en el celular, a su medida en la web
const SIN_FONDO = { ...ANCHO, ...(web && { paddingHorizontal: 12, marginLeft: -12 }) }; // los que son sólo texto: en la web, alineados con su columna
// iOS: el teclado numérico no tiene "Listo"; éste sí, y trae punto, coma y diagonal. Así no hace falta una barra por campo.
const NUMEROS = Platform.select({ ios: 'numbers-and-punctuation', default: 'decimal-pad' });
const ENTEROS = Platform.select({ ios: 'numbers-and-punctuation', default: 'number-pad' });
const NO_GUARDO = 'No se pudo guardar en este dispositivo. Intenta de nuevo.';
export const cuenta = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const dia = (d, año) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', ...(año && { year: 'numeric' }) }).replace(/ /g, ' ');
const exito = () => { if (!web) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };

// Abrir y cerrar formularios: lo de abajo se acomoda en 200 ms (sólo celular, y no con "reducir movimiento")
export function useDespliegue() {
  const reduced = useReducedMotion();
  return () => { if (!web && !reduced) LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity')); };
}
// Guardar con su estado: mientras corre, y el error si falla. `run` resuelve true si se guardó.
export function useGuardar() {
  const [st, setSt] = useState({ busy: false, error: null });
  const run = async fn => {
    setSt({ busy: true, error: null });
    try { await fn(); setSt({ busy: false, error: null }); return true; } catch { setSt({ busy: false, error: NO_GUARDO }); return false; }
  };
  return [st, run];
}

// ---------- Marcas y cifras ----------
export const Ejemplo = () => (
  <View style={{ borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1.5, borderColor: C.mauve, backgroundColor: C.white }}>
    <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.mauve }}>Ejemplo</Text>
  </View>
);
const Codigo = ({ provisional }) => <Pill text={provisional ? 'Código provisional' : 'Código definitivo'} colors={provisional ? [C.sand, C.ink] : [C.olive, C.white]} />;

// Número grande con su rótulo. `children`: la tendencia u otra marca debajo.
export function Cifra({ valor, unidad, rotulo, color = C.wine, children }) {
  return (
    <View style={{ gap: 4, flexGrow: 1, flexBasis: 96 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
        <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: F.display, fontSize: 40, lineHeight: 48, color: valor == null ? C.muted : color, fontVariant: ['tabular-nums'] }}>{valor ?? '—'}</Text>
        {valor != null && unidad ? <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: F.displayMd, fontSize: 16, color: C.muted }}>{unidad}</Text> : null}
      </View>
      <Text style={{ fontFamily: F.bodyMd, fontSize: 13, lineHeight: 18, color: C.muted }}>{rotulo}</Text>
      {children}
    </View>
  );
}

// Cómo va la fermentación, con su ícono: el color sólo acompaña a la palabra
const FERM = f => (f.alerta ? [C.mauve, C.white, 'alert'] : f.vigilar ? [C.sand, C.ink, 'alert'] : f.estado === 'lenta' ? [C.cream, C.ink, 'info']
  : f.estado ? [C.sage, C.ink, 'check'] : [C.cream, C.ink, 'info']);
function FermentacionPill({ f }) {
  const [bg, fg, icon] = FERM(f);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: bg, borderRadius: R.pill, paddingLeft: 10, paddingRight: 12, paddingVertical: 5, borderWidth: bg === C.cream ? 1 : 0, borderColor: C.line }}>
      <Icon name={icon} size={15} color={fg} />
      <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: fg }}>{f.etiqueta}</Text>
    </View>
  );
}

// ---------- Estado: fermentación → crianza → embotellado ----------
// Al cambiar de estado, la barra avanza y el nodo que sigue se pinta cuando llega
const NODO = 26;
const CURVA = cubicBezier(0.23, 1, 0.32, 1);
function EstadoBar({ estado }) {
  const sin = useSinMovimiento();
  const transicion = (prop, ms, delay = 0) => (sin ? null : { transitionProperty: prop, transitionDuration: ms, transitionDelay: delay, transitionTimingFunction: CURVA });
  const k = ORDEN_ESTADOS.indexOf(estado);
  const parte = 100 / ORDEN_ESTADOS.length;
  return (
    <View accessible accessibilityLabel={`Estado: ${ESTADOS[estado]}, paso ${k + 1} de ${ORDEN_ESTADOS.length}`}>
      <View style={{ position: 'absolute', left: `${parte / 2}%`, right: `${parte / 2}%`, top: NODO / 2 - 2, height: 4, borderRadius: 2, backgroundColor: C.line, overflow: 'hidden' }}>
        <Animated.View style={[{ height: '100%', backgroundColor: C.wine, transformOrigin: 'left', transform: [{ scaleX: k / (ORDEN_ESTADOS.length - 1) }] }, transicion('transform', 300)]} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {ORDEN_ESTADOS.map((id, i) => {
          const hecho = i < k || estado === 'embotellado';
          const actual = i === k;
          return (
            <View key={id} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <Animated.View style={[{
                width: NODO, height: NODO, borderRadius: NODO / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 2,
                borderColor: i <= k ? C.wine : C.line, backgroundColor: hecho ? C.wine : C.white,
              }, transicion(['borderColor', 'backgroundColor'], 200, 100)]}>
                {hecho ? <Icon name="check" size={14} color={C.white} /> : (
                  <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: C.wine, opacity: actual ? 1 : 0, transform: [{ scale: actual ? 1 : 0.6 }] }, transicion(['opacity', 'transform'], 200, 100)]} />
                )}
              </Animated.View>
              <Text style={{ fontFamily: actual ? F.bodySb : F.bodyMd, fontSize: 13, lineHeight: 17, textAlign: 'center', color: actual ? C.ink : C.muted }}>{ESTADOS[id]}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// ---------- Tarjeta de un lote en la lista ----------
// En fermentación sin análisis, lo que importa es la densidad y cuánto falta; después, la calidad y el % premium.
export function LoteCard({ r, onPress, selected }) {
  const { lote: l, fermentacion: f } = r;
  const ultima = f.puntos[f.puntos.length - 1];
  const enFermentacion = l.estado === 'fermentacion' && r.calidad == null && r.premium == null;
  const meta = `${VARIEDADES[l.variedad]} · Parcela\u00a0${l.parcela_id} · ${recipienteTexto(l).replace(' ', '\u00a0')}`;
  const aviso = l.estado === 'fermentacion' && (f.alerta || f.vigilar) ? f.texto : null;
  const cifras = enFermentacion
    ? [[ultima?.densidad.toFixed(3), '', 'densidad'], [f.progreso == null ? null : Math.round(f.progreso * 100), '%', 'del camino a seco']]
    : [[r.calidad?.toFixed(1), `/ ${CALIDAD_MAX}`, 'calidad', r.evolucion.calidad.tendencia], [r.premium, '%', 'premium', r.evolucion.premium.tendencia]];
  const voz = [
    `Lote ${r.codigo}`, l.ejemplo && 'ejemplo', meta, ESTADOS[l.estado],
    ...cifras.map(([v, u, t]) => `${t} ${v == null ? 'sin datos' : `${v} ${u}`}`), aviso ?? (enFermentacion && f.texto),
  ].filter(Boolean).join('. ');
  const [presion, toque] = usePresion();
  return (
    <Animated.View style={presion}>
      <Pressable onPress={() => onPress(l)} {...toque} android_ripple={RIPPLE} accessibilityRole="button" accessibilityLabel={voz} accessibilityHint="Abre el detalle del lote"
        {...(web && selected != null && { 'aria-pressed': selected })}
        style={({ pressed, hovered }) => ({
          borderRadius: R.lg, borderWidth: selected ? 2 : 1, borderColor: selected ? C.wine : C.line, padding: selected ? 19 : 20, gap: 14, overflow: 'hidden', cursor,
          backgroundColor: (ios && pressed) || hovered ? C.cream : C.white,
        })}>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, fontFamily: F.display, fontSize: 22, lineHeight: 28, letterSpacing: 0.4, color: C.ink }}>{r.codigo}</Text>
            <Icon name="chevron" color={C.muted} />
          </View>
          <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.muted }}>{meta}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {l.ejemplo ? <Ejemplo /> : null}
          <Pill text={ESTADOS[l.estado]} colors={[C.cream, C.ink]} />
          {l.estado === 'fermentacion' ? <FermentacionPill f={f} /> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {cifras.map(([v, u, t, tend]) => <Cifra key={t} valor={v} unidad={u} rotulo={t}><Tendencia t={tend} /></Cifra>)}
        </View>
        {aviso ? <Text style={{ fontFamily: F.bodyMd, fontSize: 14, lineHeight: 20, color: C.wine }}>{aviso}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

// ---------- Crear un lote ----------
const NUM_PARCELAS = PARCELAS.map(p => [p.id, p.id]);
const RECIP = Object.entries(RECIPIENTES).map(([id, nombre]) => [nombre, id]);
const soloDigitos = (t, n) => t.replace(/\D/g, '').slice(0, n);

// El recipiente: tanque o barrica, y su número
function RecipienteFields({ tipo, num, onTipo, onNum, error }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 12, rowGap: 12 }}>
      <Segmented minHeight={48} label="Recipiente" options={RECIP} value={tipo} onChange={v => { tick(); onTipo(v); }} />
      <Field label="Número" value={num} onChangeText={t => onNum(soloDigitos(t, 2))} keyboardType={ENTEROS} returnKeyType="done" maxLength={2} placeholder="3"
        error={error} style={{ width: 96, marginBottom: 0 }} />
    </View>
  );
}

// `inicial`: datos ya elegidos (p. ej. la parcela desde su tarjeta). Muestra el código mientras se llena.
export function NuevoLote({ bodega, inicial, onCreado, onCancel }) {
  const [v, setV] = useState({ variedad: null, parcela_id: null, recipiente_tipo: 'TK', recipiente_num: '', cosecha: String(new Date().getFullYear()), ...inicial });
  const [error, setError] = useState(null);
  const [st, guardar] = useGuardar();
  const set = k => x => { setV(o => ({ ...o, [k]: x })); setError(null); };
  const datos = { ...v, cosecha: +v.cosecha, recipiente_num: +v.recipiente_num, estado: 'fermentacion' };
  // Con todo lleno, lo que impide crearlo (p. ej. un código repetido) se dice antes de tocar el botón
  const lleno = v.variedad && v.parcela_id && v.recipiente_num && v.cosecha.length === 4;
  const impide = lleno ? errorLote(datos, bodega.lotes) : null;

  const crear = async () => {
    const e = errorLote(datos, bodega.lotes);
    if (e) return setError(e);
    const { estado, ...nuevo } = datos;
    let lote;
    if (await guardar(async () => { lote = await bodega.crearLote(nuevo); })) { exito(); onCreado(lote); }
  };
  return (
    <View style={{ gap: 16 }}>
      <View><Kicker>VARIEDAD</Kicker><VarietyPicker value={v.variedad} onChange={set('variedad')} /></View>
      <View><Kicker>PARCELA</Kicker><PillRadio label="Parcela" options={NUM_PARCELAS} value={v.parcela_id} onChange={set('parcela_id')} /></View>
      <View><Kicker>RECIPIENTE</Kicker>
        <RecipienteFields tipo={v.recipiente_tipo} num={v.recipiente_num} onTipo={set('recipiente_tipo')} onNum={set('recipiente_num')} error={!!error && /número/i.test(error)} />
      </View>
      <Field label="Año de cosecha" value={v.cosecha} onChangeText={t => set('cosecha')(soloDigitos(t, 4))} keyboardType={ENTEROS} returnKeyType="done" maxLength={4}
        error={!!error && error.startsWith('La cosecha')} style={{ marginBottom: 0, width: 160 }} />
      <View accessible style={{ backgroundColor: C.cream, borderRadius: R.sm, padding: 14, gap: 2 }}>
        <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.muted }}>Código provisional</Text>
        <Text style={{ fontFamily: F.display, fontSize: 20, lineHeight: 26, letterSpacing: 0.4, color: lleno && !impide ? C.wine : C.muted }}>
          {codigoParcial(v)}
        </Text>
        <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>
          {lleno ? 'Al embotellar, PROV cambia por la fecha y el código queda definitivo.' : 'Se arma con lo que elijas: variedad, año, parcela y recipiente.'}
        </Text>
      </View>
      {error || impide || st.error ? <Notice text={error ?? impide ?? st.error} /> : null}
      <View style={BOTONES}>
        <Button icon="check" label="Crear lote" onPress={crear} loading={st.busy} spinner={!web} loadingLabel="Guardando…" />
        {onCancel ? <Button kind="ghost" label="Cancelar" onPress={onCancel} /> : null}
      </View>
    </View>
  );
}

// ---------- Elegir el lote al guardar un vino ----------
// Una fila con el lote actual; al tocarla se abren las opciones y "Crear un lote". `s` = useSaveWine().
export function LoteSelector({ s }) {
  const { bodega, lote } = s;
  const [modo, setModo] = useState(null); // null | 'lista' | 'nuevo'
  const animar = useDespliegue();
  const abrir = m => { animar(); setModo(m); };
  const elegir = id => { tick(); s.onLoteChange(id); abrir(null); };
  const lotes = useMemo(() => ordenarLotes(bodega.lotes), [bodega.lotes]);
  const fila = (id, titulo, sub) => {
    const on = (lote?.id ?? null) === id;
    return (
      <Pressable key={id ?? 'sin'} onPress={() => elegir(id)} android_ripple={RIPPLE} accessibilityRole="radio" accessibilityState={{ checked: on }} {...(web && { 'aria-checked': on })}
        accessibilityLabel={[titulo, sub].filter(Boolean).join(', ')}
        style={({ pressed, hovered }) => ({
          minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 8, cursor,
          borderTopWidth: 1, borderTopColor: C.line, backgroundColor: (ios && pressed) || hovered ? C.cream : C.white,
        })}>
        <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? C.wine : C.muted, alignItems: 'center', justifyContent: 'center' }}>
          {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.wine }} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.bodySb, fontSize: 15, color: C.ink }}>{titulo}</Text>
          {sub ? <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{sub}</Text> : null}
        </View>
      </Pressable>
    );
  };
  const sub = l => [l.ejemplo && 'Ejemplo', VARIEDADES[l.variedad], `Parcela ${l.parcela_id}`, ESTADOS[l.estado]].filter(Boolean).join(' · ');

  return (
    <View style={{ marginBottom: 16, gap: 8 }}>
      <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.muted, letterSpacing: 0.3, marginBottom: -2 }}>Lote (opcional)</Text>
      {modo === 'nuevo' ? (
        <View style={{ borderWidth: 1.5, borderColor: C.line, borderRadius: R.md, padding: 16 }}>
          <NuevoLote bodega={bodega} onCreado={l => { s.onLoteChange(l.id); abrir(null); }} onCancel={() => abrir(null)} />
        </View>
      ) : (
        <View style={{ borderWidth: 1.5, borderColor: modo ? C.wine : C.line, borderRadius: R.sm, overflow: 'hidden', backgroundColor: C.white }}>
          <Pressable onPress={() => abrir(modo ? null : 'lista')} android_ripple={RIPPLE} accessibilityRole="button" accessibilityState={{ expanded: !!modo }}
            accessibilityLabel={`Lote: ${lote ? generarCodigo(lote) : 'sin lote'}`} accessibilityHint={modo ? 'Cierra la lista de lotes' : 'Abre la lista de lotes'}
            style={({ pressed, hovered }) => ({
              minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, cursor,
              backgroundColor: (ios && pressed) || hovered ? C.cream : C.white,
            })}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: lote ? F.bodySb : F.body, fontSize: 16, color: lote ? C.ink : C.muted }}>{lote ? generarCodigo(lote) : 'Sin lote'}</Text>
              {lote ? <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{sub(lote)}</Text> : null}
            </View>
            <View style={{ transform: [{ rotate: modo ? '180deg' : '0deg' }] }}><Icon name="down" color={C.muted} /></View>
          </Pressable>
          {modo === 'lista' ? (
            <View>
              <View accessibilityRole="radiogroup" accessibilityLabel="Lote">
                {fila(null, 'Sin lote')}
                {lotes.map(l => fila(l.id, generarCodigo(l), sub(l)))}
              </View>
              <Pressable onPress={() => abrir('nuevo')} android_ripple={RIPPLE} accessibilityRole="button"
                style={({ pressed, hovered }) => ({
                  minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, cursor, borderTopWidth: 1, borderTopColor: C.line,
                  backgroundColor: (ios && pressed) || hovered ? C.cream : C.white,
                })}>
                <Icon name="plus" color={C.wine} />
                <Text style={{ fontFamily: F.bodySb, fontSize: 15, color: C.wine }}>Crear un lote</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
      {s.loteAviso ? <Text accessibilityLiveRegion="polite" style={{ fontFamily: F.bodyMd, fontSize: 13, lineHeight: 18, color: C.wine }}>{s.loteAviso}</Text> : null}
    </View>
  );
}

// Arriba de Analizar: para qué lote es lo que se está midiendo, y cómo quitarlo
export function LoteActivo({ s }) {
  if (!s.lote) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: R.md, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, paddingLeft: 16, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{s.lote.ejemplo ? 'Se guardará en el lote de ejemplo' : 'Se guardará en el lote'}</Text>
        <Text style={{ fontFamily: F.bodySb, fontSize: 15, lineHeight: 21, color: C.ink }}>{generarCodigo(s.lote)}</Text>
      </View>
      <Pressable onPress={() => { tick(); s.onLoteChange(null); }} android_ripple={RIPPLE_ROUND} accessibilityRole="button" accessibilityLabel="Quitar el lote de este análisis"
        style={({ pressed, hovered }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', cursor, backgroundColor: (ios && pressed) || hovered ? C.cream : 'transparent' })}>
        <Icon name="x" color={C.ink} />
      </Pressable>
    </View>
  );
}

// ---------- Ejemplos ----------
export function EjemplosAviso({ bodega }) {
  const [st, guardar] = useGuardar();
  // En un renglón, para que los lotes y el mapa queden en la primera pantalla
  return (
    <View style={{ borderWidth: 1.5, borderColor: C.mauve, borderRadius: R.md, backgroundColor: C.white, paddingVertical: web ? 14 : 10, paddingLeft: 16, paddingRight: web ? 16 : 10, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, fontFamily: F.bodyMd, fontSize: 14, lineHeight: 20, color: C.ink }}>Los lotes de ejemplo son simulados, no son de la bodega.</Text>
        <Button kind="outline" icon="trash" label="Borrar" a11y="Borrar los lotes de ejemplo" loading={st.busy} spinner loadingLabel="Borrando…" style={{ paddingHorizontal: 16 }}
          onPress={() => guardar(bodega.borrarEjemplos)} />
      </View>
      {st.error ? <Notice text={st.error} /> : null}
    </View>
  );
}
export function CargarEjemplos({ bodega, style }) {
  const [st, guardar] = useGuardar();
  return (
    <View style={[{ gap: 8 }, style]}>
      <Button kind="outline" icon="flask" label="Cargar lotes de ejemplo" loading={st.busy} spinner={!web} loadingLabel="Cargando…" style={ANCHO}
        onPress={async () => { if (await guardar(bodega.cargarEjemplos)) exito(); }} />
      {st.error ? <Notice text={st.error} /> : null}
    </View>
  );
}

// ---------- Detalle ----------
export const Titulo = ({ children }) => <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 24, lineHeight: 30, color: C.ink }}>{children}</Text>;
const Seccion = ({ titulo, derecha, children }) => (
  <Card style={{ padding: 20, gap: 16 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
      <Titulo>{titulo}</Titulo>
      {derecha}
    </View>
    {children}
  </Card>
);

const CODIGO = { fontFamily: F.display, fontSize: 26, lineHeight: 33, letterSpacing: 0.4 };
function LoteHero({ r }) {
  const { lote: l } = r;
  const d = useDestello(!r.provisional); // al embotellar, el código y su insignia destellan una vez
  return (
    <View style={{ backgroundColor: C.wine, borderRadius: R.lg, padding: 20, gap: 12 }}>
      <View style={{ gap: 4 }}>
        <View>
          <Text selectable accessibilityRole="header" style={[CODIGO, { color: C.white }]}>{r.codigo}</Text>
          <Animated.Text aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[CODIGO, { position: 'absolute', left: 0, right: 0, top: 0, color: C.sand, pointerEvents: 'none' }, d.texto]}>{r.codigo}</Animated.Text>
        </View>
        <Text style={{ fontFamily: F.bodyMd, fontSize: 15, lineHeight: 22, color: C.sand }}>
          {VARIEDADES[l.variedad]}, cosecha {l.cosecha}. Parcela {l.parcela_id}, {recipienteTexto(l).toLowerCase()}.
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {l.ejemplo ? <Ejemplo /> : null}
        <Destello d={d}><Codigo provisional={r.provisional} /></Destello>
      </View>
      {l.ejemplo ? <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.sage }}>{EJEMPLO_NOTA}</Text> : null}
    </View>
  );
}

// Cambiar de estado siempre es en dos pasos: se abre el formulario, se revisa y se confirma
function Estado({ r, bodega, onEmbotellado }) {
  const { lote: l, fermentacion: f } = r;
  const [abierto, setAbierto] = useState(null); // null | 'crianza' | 'embotellar'
  const [tipo, setTipo] = useState(l.recipiente_tipo);
  const [num, setNum] = useState(String(l.recipiente_num));
  const [fecha, setFecha] = useState(() => escribirFecha(new Date()));
  const [error, setError] = useState(null);
  const [st, guardar] = useGuardar();
  const animar = useDespliegue();
  const abrir = m => { animar(); setError(null); setTipo(l.recipiente_tipo); setNum(String(l.recipiente_num)); setAbierto(m); };

  const cambiar = async patch => {
    const e = errorLote({ ...l, ...patch }, bodega.lotes);
    if (e) return setError(e);
    if (await guardar(() => bodega.cambiarLote(l.id, patch))) {
      exito(); animar(); setError(null); setAbierto(null);
      if (patch.estado === 'embotellado') {
        AccessibilityInfo.announceForAccessibility(`Lote embotellado. Código definitivo: ${generarCodigo({ ...l, ...patch })}`);
        onEmbotellado?.();
      }
    }
  };
  const aCrianza = () => cambiar({ estado: 'crianza', recipiente_tipo: tipo, recipiente_num: +num });
  const emb = leerEmbotellado(fecha, l);
  const embotellar = () => (emb.error ? setError(emb.error) : cambiar({ estado: 'embotellado', fecha_embotellado: emb.fecha }));
  const regresar = async () => {
    const bot = l.estado === 'embotellado';
    const ok = await confirm({
      title: bot ? 'Corregir el embotellado' : 'Volver a fermentación',
      message: bot ? 'El lote vuelve a crianza y su código deja de ser definitivo hasta que lo embotelles otra vez.' : 'El lote vuelve a estar en fermentación. Sus lecturas y análisis no cambian.',
      ok: bot ? 'Volver a crianza' : 'Volver',
    });
    if (ok) await cambiar({ estado: bot ? 'crianza' : 'fermentacion', fecha_embotellado: null });
  };
  const botones = (label, icon, onPress) => (
    <View style={BOTONES}>
      <Button icon={icon} label={label} onPress={onPress} loading={st.busy} spinner={!web} loadingLabel="Guardando…" />
      <Button kind="ghost" label="Cancelar" onPress={() => abrir(null)} />
    </View>
  );
  const aviso = error ?? st.error;

  return (
    <Seccion titulo="Estado">
      <EstadoBar estado={l.estado} />
      {abierto === 'crianza' ? (
        <View style={{ gap: 14 }}>
          {f.estado && !f.terminada ? <P size={14} color={C.wine}>La fermentación todavía no llega a seco. {f.texto}</P> : null}
          <View><Kicker>¿EN QUÉ RECIPIENTE QUEDA?</Kicker>
            <RecipienteFields tipo={tipo} num={num} onTipo={setTipo} onNum={t => { setNum(t); setError(null); }} error={!!error} />
          </View>
          {aviso ? <Notice text={aviso} /> : null}
          {botones('Pasar a crianza', 'check', aCrianza)}
        </View>
      ) : abierto === 'embotellar' ? (
        <View style={{ gap: 14 }}>
          <Field label="Fecha de embotellado" value={fecha} onChangeText={t => { setFecha(mascaraFecha(t)); setError(null); }} keyboardType={ENTEROS} returnKeyType="done"
            placeholder="DD/MM/AAAA" maxLength={10} error={!!error} style={{ marginBottom: 0, width: 200 }} />
          <View accessible style={{ backgroundColor: C.cream, borderRadius: R.sm, padding: 14, gap: 2 }}>
            <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.muted }}>Código definitivo</Text>
            <Text style={{ fontFamily: F.display, fontSize: 24, lineHeight: 30, letterSpacing: 0.4, color: emb.error ? C.muted : C.wine }}>
              {emb.error ? 'Revisa la fecha' : generarCodigo({ ...l, estado: 'embotellado', fecha_embotellado: emb.fecha })}
            </Text>
            <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>Es el que va en la etiqueta: variedad, cosecha, parcela, recipiente y fecha.</Text>
          </View>
          {aviso ? <Notice text={aviso} /> : null}
          {botones('Embotellar', 'lock', embotellar)}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {l.estado === 'embotellado' ? <P size={15}>Embotellado el {dia(deIsoDia(l.fecha_embotellado), true)}. El código ya es definitivo.</P> : null}
          {aviso ? <Notice text={aviso} /> : null}
          {l.estado === 'fermentacion' ? <Button kind="outline" label="Pasar a crianza" style={ANCHO} onPress={() => abrir('crianza')} /> : null}
          {l.estado === 'crianza' ? <Button kind="outline" icon="lock" label="Embotellar" style={ANCHO} onPress={() => abrir('embotellar')} /> : null}
          {l.estado !== 'fermentacion' ? (
            <Button kind="ghost" icon="undo" label={l.estado === 'crianza' ? 'Volver a fermentación' : 'Corregir el embotellado'} style={SIN_FONDO} onPress={regresar} />
          ) : null}
        </View>
      )}
    </Seccion>
  );
}

// Lectura del día: fecha (hoy), densidad y temperatura, encadenadas con el teclado. Tras guardar queda lista para otra.
function RegistrarLectura({ l, lecturas, bodega, onCerrar }) {
  const vacia = () => ({ fecha: escribirFecha(new Date()), densidad: '', temperatura: '' });
  const [v, setV] = useState(vacia);
  const [error, setError] = useState(null); // { campo, error }
  const [msg, setMsg] = useState(null);
  const [st, guardar] = useGuardar();
  const densidad = useRef(null);
  const temperatura = useRef(null);
  const set = k => t => { setV(o => ({ ...o, [k]: k === 'fecha' ? mascaraFecha(t) : t })); setError(null); setMsg(null); };
  const registrar = async () => {
    const x = leerLectura(v, lecturas);
    if (x.error) return setError(x);
    if (await guardar(() => bodega.agregarLectura(l.id, x.lectura))) {
      exito();
      setV(vacia());
      setMsg(`Lectura guardada: densidad ${x.lectura.densidad.toFixed(3)}${x.lectura.temperatura != null ? `, ${x.lectura.temperatura} °C` : ''}.`);
    }
  };
  const campo = k => ({ value: v[k], onChangeText: set(k), error: error?.campo === k, maxLength: 10 });
  const sigue = { returnKeyType: 'next', submitBehavior: 'submit' };
  return (
    <View style={{ gap: 14, backgroundColor: C.cream, borderRadius: R.md, padding: 16 }}>
      <Field label="Fecha" placeholder="DD/MM/AAAA" keyboardType={ENTEROS} style={{ marginBottom: 0 }} {...campo('fecha')} {...sigue}
        onSubmitEditing={() => densidad.current?.focus()} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Field ref={densidad} label="Densidad" placeholder="1.050" keyboardType={NUMEROS} style={{ flex: 1, marginBottom: 0 }} {...campo('densidad')} {...sigue}
          onSubmitEditing={() => temperatura.current?.focus()} />
        <Field ref={temperatura} label="Temperatura, °C" placeholder="25" keyboardType={NUMEROS} style={{ flex: 1, marginBottom: 0 }} {...campo('temperatura')}
          returnKeyType="done" onSubmitEditing={registrar} />
      </View>
      <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>La densidad también se puede escribir como 1050. La temperatura es opcional.</Text>
      {error || st.error ? <Notice text={error?.error ?? st.error} /> : msg ? <Notice ok text={msg} /> : null}
      <View style={BOTONES}>
        <Button icon="check" label="Guardar lectura" onPress={registrar} loading={st.busy} spinner={!web} loadingLabel="Guardando…" />
        <Button kind="ghost" label="Cerrar" onPress={onCerrar} />
      </View>
    </View>
  );
}

// Las lecturas en texto: la misma curva como tabla, y donde se borra una equivocada
function Lecturas({ puntos, bodega }) {
  const [st, guardar] = useGuardar();
  const borrar = async p => {
    if (await confirm({ title: 'Borrar lectura', message: `¿Borrar la lectura del ${dia(new Date(p.fecha))} (densidad ${p.densidad.toFixed(3)})?`, ok: 'Borrar' })) await guardar(() => bodega.borrarLectura(p.id));
  };
  return (
    <View>
      {st.error ? <Notice text={st.error} /> : null}
      {[...puntos].reverse().map((p, i) => (
        <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
          <Text style={{ flex: 1, fontFamily: F.body, fontSize: 15, lineHeight: 21, color: C.ink, fontVariant: ['tabular-nums'] }}>
            <Text style={{ fontFamily: F.bodySb }}>{p.densidad.toFixed(3)}</Text>{p.temperatura != null ? `  a ${p.temperatura} °C` : ''}
            <Text style={{ color: C.muted }}>{`  ${dia(new Date(p.fecha))}, día ${Math.floor(p.dia)}`}</Text>
          </Text>
          <Pressable onPress={() => borrar(p)} android_ripple={RIPPLE_ROUND} accessibilityRole="button" accessibilityLabel={`Borrar la lectura del ${dia(new Date(p.fecha))}, densidad ${p.densidad.toFixed(3)}`}
            style={({ pressed, hovered }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', cursor, backgroundColor: (ios && pressed) || hovered ? C.cream : 'transparent' })}>
            <Icon name="trash" size={20} color={C.muted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function Fermentacion({ r, bodega }) {
  const { lote: l, fermentacion: f } = r;
  const [form, setForm] = useState(false);
  const [lista, setLista] = useState(false);
  const animar = useDespliegue();
  const n = f.puntos.length;
  return (
    <Seccion titulo="Fermentación" derecha={<FermentacionPill f={f} />}>
      <P size={15} color={f.alerta ? C.wine : C.ink}>{f.texto}</P>
      {n > 1 ? <FermentacionChart f={f} /> : null}
      {l.ejemplo ? <Text style={{ fontFamily: F.bodySb, fontSize: 13, lineHeight: 18, color: C.mauve }}>{CURVA_EJEMPLO}</Text> : null}
      {form ? <RegistrarLectura l={l} lecturas={f.puntos} bodega={bodega} onCerrar={() => { animar(); setForm(false); }} />
        : l.estado !== 'embotellado' ? (
          <Button kind={l.estado === 'fermentacion' ? 'solid' : 'outline'} icon="plus" label="Registrar lectura" style={ANCHO} onPress={() => { animar(); setForm(true); }} />
        ) : null}
      {n ? (
        <Button kind="ghost" icon={lista ? 'x' : undefined} label={lista ? 'Ocultar lecturas' : `Ver ${cuenta(n, 'lectura', 'lecturas')}`} style={SIN_FONDO}
          onPress={() => { animar(); setLista(x => !x); }} />
      ) : null}
      {lista && n ? <Lecturas puntos={f.puntos} bodega={bodega} /> : null}
    </Seccion>
  );
}

function VinoRow({ w, first, onOpen, onDecision }) {
  const v = wineView(w);
  const meta = [...v.meta, dia(new Date(w.date), true)].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: first ? 0 : 1, borderTopColor: C.line }}>
      <Pressable onPress={() => onOpen(w)} android_ripple={RIPPLE} accessibilityRole="button" accessibilityLabel={`${w.name}, ${v.a11y}, ${meta}`} accessibilityHint="Abre el vino en Analizar"
        style={({ pressed, hovered }) => ({
          flex: 1, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, cursor, borderRadius: R.sm,
          backgroundColor: (ios && pressed) || hovered ? C.cream : 'transparent',
        })}>
        <View style={{ width: 56, height: 48, borderRadius: R.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: v.bg, borderWidth: 1, borderColor: C.line }}>
          <Text style={{ fontFamily: F.display, fontSize: 20, color: v.fg, fontVariant: ['tabular-nums'] }}>{v.badge}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={2} style={{ fontFamily: F.bodySb, fontSize: 15, lineHeight: 20, color: C.ink }}>{w.name}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{meta}</Text>
        </View>
      </Pressable>
      <Pressable onPress={() => onDecision(w)} android_ripple={RIPPLE_ROUND} accessibilityRole="button" accessibilityLabel={`Tarjeta de decisión de ${wineLabel(w)}`}
        style={({ pressed, hovered }) => ({ width: 60, minHeight: 48, marginLeft: 4, borderRadius: R.sm, alignItems: 'center', justifyContent: 'center', gap: 2, cursor, backgroundColor: (ios && pressed) || hovered ? C.cream : 'transparent' })}>
        <Icon name="decision" size={20} color={C.wine} />
        <Text style={{ fontFamily: F.bodySb, fontSize: 12, color: C.wine }}>Tarjeta</Text>
      </Pressable>
    </View>
  );
}

// Vinos guardados que se pueden poner o quitar de este lote: los sueltos y los que ya tiene
function ElegirVinos({ l, vinos, bodega }) {
  const [st, guardar] = useGuardar();
  return (
    <View style={{ gap: 8 }}>
      {vinos.map(w => {
        const on = w.lote_id === l.id;
        const aviso = on ? avisoLote(l, { variedad: w.cata?.variedad, isRed: w.isRed }) : null;
        return (
          <View key={w.id} style={{ gap: 4 }}>
            <Pressable onPress={() => { tick(); guardar(() => bodega.asignarVino(w.id, on ? undefined : l.id)); }} disabled={st.busy} android_ripple={RIPPLE}
              accessibilityRole="checkbox" accessibilityState={{ checked: on }} {...(web && { 'aria-checked': on })} accessibilityLabel={wineLabel(w)}
              style={({ pressed, hovered }) => ({
                minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8, cursor, borderRadius: R.sm,
                borderWidth: 1.5, borderColor: on ? C.wine : C.line, backgroundColor: (ios && pressed) || hovered ? C.cream : C.white,
              })}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: on ? C.wine : C.muted, backgroundColor: on ? C.wine : C.white, alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Icon name="check" size={14} color={C.white} /> : null}
              </View>
              <Text style={{ flex: 1, fontFamily: F.bodyMd, fontSize: 15, lineHeight: 20, color: C.ink }}>{wineLabel(w)}</Text>
              <Text style={{ fontFamily: F.display, fontSize: 16, color: C.muted }}>{wineView(w).badge}</Text>
            </Pressable>
            {aviso ? <Text style={{ fontFamily: F.bodyMd, fontSize: 13, lineHeight: 18, color: C.wine }}>{aviso}</Text> : null}
          </View>
        );
      })}
      {st.error ? <Notice text={st.error} /> : null}
    </View>
  );
}

function Analisis({ r, bodega, onOpenWine, onDecision, onAnalizar }) {
  const { lote: l } = r;
  const [elegir, setElegir] = useState(false);
  const animar = useDespliegue();
  const candidatos = l.ejemplo ? [] : bodega.vinos.filter(w => !w.ejemplo && (!w.lote_id || w.lote_id === l.id));
  return (
    <Seccion titulo="Análisis y catas">
      {r.vinos.length ? (
        <View>{[...r.vinos].reverse().map((w, i) => <VinoRow key={w.id} w={w} first={i === 0} onOpen={onOpenWine} onDecision={onDecision} />)}</View>
      ) : <P size={15} color={C.muted}>Todavía no hay análisis ni catas de este lote. Lo que guardes desde aquí queda en él.</P>}
      <Button kind="outline" icon="flask" label="Analizar para este lote" style={ANCHO} onPress={() => onAnalizar(l)} />
      {candidatos.length ? (
        <Button kind="ghost" label={elegir ? 'Listo' : 'Elegir de Mis vinos'} style={SIN_FONDO} onPress={() => { animar(); setElegir(x => !x); }} />
      ) : null}
      {elegir && candidatos.length ? <ElegirVinos l={l} vinos={candidatos} bodega={bodega} /> : null}
    </Seccion>
  );
}

// El destino que recomienda la tarjeta del análisis más reciente, y la decisión registrada
function DecisionLote({ r, onDecision }) {
  const d = useMemo(() => (r.ultimo ? decisionDeVino(r.ultimo) : null), [r.ultimo]);
  if (!d) return null;
  const elegido = DESTINOS[r.decision?.elegido];
  return (
    <Seccion titulo="Decisión">
      <View style={{ gap: 4 }}>
        <Text style={{ fontFamily: F.bodyMd, fontSize: 14, color: C.muted }}>Destino recomendado</Text>
        <Text style={{ fontFamily: F.display, fontSize: 36, lineHeight: 43, color: C.wine }}>{d.destino.nombre}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink }}>Confianza {d.confianza}. {d.acuerdoTexto}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={elegido ? 'check' : 'info'} size={18} color={elegido ? C.olive : C.muted} />
        <Text style={{ flex: 1, fontFamily: F.bodySb, fontSize: 15, lineHeight: 21, color: elegido ? C.olive : C.muted }}>
          {elegido ? `Decidido: ${elegido.nombre}, el ${dia(new Date(r.decision.fecha), true)}` : 'Todavía no se registra una decisión'}
        </Text>
      </View>
      <Button icon="decision" label="Ver tarjeta de decisión" style={ANCHO} onPress={() => onDecision(r.ultimo)} />
    </Seccion>
  );
}

// `r` = resumenLote(). Lo primero es lo que se decide en cada etapa: en fermentación, la curva; después, la evolución y el
// destino. `onOpenWine`, `onDecision` y `onAnalizar` los da cada plataforma.
// `onEmbotellado`: la pantalla sube para que se vea cómo el código pasa a definitivo
export function LoteDetalle({ r, bodega, onOpenWine, onDecision, onAnalizar, onBorrado, onEmbotellado }) {
  const { lote: l } = r;
  const [st, guardar] = useGuardar();
  const borrar = async () => {
    const n = r.vinos.length;
    const ok = await confirm({
      title: 'Borrar lote',
      message: `¿Borrar el lote ${r.codigo} y sus lecturas? ${n ? `Sus ${cuenta(n, 'análisis se queda', 'análisis se quedan')} en Mis vinos, sin lote.` : 'No tiene análisis guardados.'}`,
      ok: 'Borrar',
    });
    if (ok && await guardar(() => bodega.borrarLote(l.id))) onBorrado?.();
  };
  const ferm = <Fermentacion key="f" r={r} bodega={bodega} />;
  const despues = [
    <DecisionLote key="d" r={r} onDecision={onDecision} />,
    <Seccion key="e" titulo="Evolución"><EvolucionChart ev={r.evolucion} /></Seccion>,
  ];
  return (
    <View style={{ gap: 16 }}>
      <LoteHero r={r} />
      <Estado r={r} bodega={bodega} onEmbotellado={onEmbotellado} />
      {l.estado === 'fermentacion' ? [ferm, ...(r.ultimo ? despues : [])] : [...despues, ferm]}
      <Analisis r={r} bodega={bodega} onOpenWine={onOpenWine} onDecision={onDecision} onAnalizar={onAnalizar} />
      {st.error ? <Notice text={st.error} /> : null}
      <Button kind="ghost" icon="trash" label="Borrar lote" style={ANCHO} loading={st.busy} onPress={borrar} />
    </View>
  );
}

// resumenLote de un lote por id, o null si ya no está
export function useLote(bodega, id) {
  const { lotes, lecturas, vinos } = bodega;
  return useMemo(() => {
    const l = lotes.find(x => x.id === id);
    return l ? resumenLote(l, { lecturas, vinos }) : null;
  }, [lotes, lecturas, vinos, id]);
}
export function useLotes(bodega) {
  const { lotes, lecturas, vinos } = bodega;
  return useMemo(() => ordenarLotes(lotes).map(l => resumenLote(l, { lecturas, vinos })), [lotes, lecturas, vinos]);
}
