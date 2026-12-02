// Parcelas P1 a P6 (web y celular): el mapa que se toca, el resumen de una parcela (en el celular va en la hoja; en la web,
// al lado del mapa) y su tarjeta, donde se edita la clase de suelo. Los datos salen de resumenParcela() (lotes-core.js).
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { decisionDeVino } from './analysis';
import { tick } from './cata-ui';
import { Button, Card, Field, Icon, RIPPLE } from './components';
import { DESTINOS, ORDEN_DESTINOS } from './decision-core';
import { Notice } from './decision-ui';
import { centro, DEFINICION_PROVISIONAL, ESTADOS, MAPA, resumenParcela, VARIEDADES, zona } from './lotes-core';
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

// ---------- Mapa ----------
const BORDE = 2.5;


// Una parcela dibujada en su propio recuadro (así cada una se podrá mover sola). No recibe toques: los toma su zona.
function Forma({ pts, k, fill, stroke }) {
  const xs = pts.map(p => p[0] * k);
  const ys = pts.map(p => p[1] * k);
  const [x0, y0] = [Math.min(...xs) - BORDE, Math.min(...ys) - BORDE];
  const [w, h] = [Math.max(...xs) - x0 + BORDE, Math.max(...ys) - y0 + BORDE];
  return (
    <Svg width={w} height={h} style={{ position: 'absolute', left: x0, top: y0, pointerEvents: 'none' }}>
      <Polygon points={pts.map(([x, y]) => `${(x * k - x0).toFixed(1)},${(y * k - y0).toFixed(1)}`).join(' ')} fill={fill} stroke={stroke} strokeWidth={BORDE} strokeLinejoin="round" />
    </Svg>
  );
}

// Lo que dice cada parcela en el mapa, y con palabras para lectores de pantalla
const corto = r => (r.premium == null ? null : `${r.ejemplo ? 'Ej. ' : ''}${r.premium} %`);
const vozParcela = r => [
  `Parcela ${r.parcela.id}`, r.n ? cuenta(r.n, 'lote', 'lotes') : 'sin lotes', r.ejemplo && 'de ejemplo',
  r.premium != null && `${r.premium} % premium en promedio`, r.alertas > 0 && 'con una fermentación que revisar',
].filter(Boolean).join(', ');

// Se toca toda la forma: la zona es un rectángulo girado como el terreno, de al menos 48 px por lado.
export function MapaParcelas({ resumenes, seleccion, onSelect }) {
  const [w, setW] = useState(0);
  const k = w / MAPA.ancho;
  const clave = (icono, texto) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {icono}
      <Text style={{ flex: 1, fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{texto}</Text>
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <View onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} style={{ width: '100%', aspectRatio: MAPA.ancho / MAPA.alto }}>
        {w > 0 ? resumenes.map(r => {
          const { id, contorno } = r.parcela;
          const on = seleccion === id;
          return <Forma key={id} pts={contorno} k={k} fill={on ? C.wine : r.n ? C.sage : C.white} stroke={C.wine} />;
        }) : null}
        {w > 0 ? resumenes.map(r => {
          const { id, contorno } = r.parcela;
          const z = zona(contorno);
          const [zw, zh] = [Math.max(48, z.w * k), Math.max(48, z.h * k)];
          const [cx, cy] = centro(contorno);
          const on = seleccion === id;
          const sub = corto(r);
          const franja = z.h * k < 64; // parcela baja y larga: el nombre sigue su inclinación, en un solo renglón
          return (
            <View key={id} style={[StyleSheet.absoluteFill, { pointerEvents: 'box-none' }]}>
              <Pressable onPress={() => { tick(); onSelect(id); }} accessibilityRole="button" accessibilityLabel={vozParcela(r)} accessibilityHint="Abre su resumen"
                accessibilityState={{ selected: on }}
                style={({ pressed, hovered }) => ({
                  position: 'absolute', left: z.cx * k - zw / 2, top: z.cy * k - zh / 2, width: zw, height: zh, borderRadius: 6, cursor,
                  transform: [{ rotate: `${MAPA.giro}deg` }], backgroundColor: !on && (pressed || hovered) ? `${C.wine}1f` : 'transparent',
                })} />
              <View style={{ position: 'absolute', left: cx * k - 65, top: cy * k - 30, width: 130, height: 60, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
                flexDirection: franja ? 'row' : 'column', columnGap: 8, transform: [{ rotate: franja ? `${MAPA.giro}deg` : '0deg' }] }}
                accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: F.display, fontSize: 20, lineHeight: 25, color: on ? C.white : C.wine }}>{id}</Text>
                  {r.alertas ? <Icon name="alert" size={15} color={on ? C.white : C.wine} /> : null}
                </View>
                {sub ? <Text maxFontSizeMultiplier={1.1} style={{ fontFamily: F.bodySb, fontSize: 12, lineHeight: 15, color: on ? C.white : C.ink }}>{sub}</Text> : null}
              </View>
            </View>
          );
        }) : null}
      </View>
      <View style={{ gap: 4 }}>
        <Text style={{ fontFamily: F.bodySb, fontSize: 14, lineHeight: 20, color: C.ink }}>{MAPA.leyenda}.</Text>
        {resumenes.some(r => r.n) ? clave(<View style={{ width: 16, height: 16, borderRadius: 4, borderWidth: 2, borderColor: C.wine, backgroundColor: C.sage }} />,
          'Con lotes. El número es su % premium promedio.') : null}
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
  const destinos = destinosTexto(r.destinos);
  const decisiones = destinosTexto(r.decisiones);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <Cifra valor={r.n} rotulo={r.n === 1 ? 'lote' : 'lotes'} />
        <Cifra valor={r.premium} unidad="%" color={C.olive}
          rotulo={r.conCata ? `premium promedio, de ${cuenta(r.conCata, 'lote con cata', 'lotes con cata')}` : 'premium promedio, falta una cata'} />
      </View>
      <Dato t="Destino recomendado">{destinos ?? 'Falta un análisis o una cata'}</Dato>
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
