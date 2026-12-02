// Gráficas de un lote (web y celular) con react-native-svg: la curva de fermentación y la evolución de calidad y % premium.
// Cada medida va en su propio panel, nunca dos escalas en la misma gráfica. Los cálculos y el resumen en texto para lectores
// de pantalla son de lotes-core.js; aquí sólo se dibuja.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { Icon } from './components';
import { REGLAS_FERMENTACION, TENDENCIAS, textoCurva } from './lotes-core';
import { C, F, R } from './theme';

const SECO = REGLAS_FERMENTACION.densidadSeca.valor;
const [DE, A] = [REGLAS_FERMENTACION.diasVigilar.valor, REGLAS_FERMENTACION.diasLenta.valor]; // lo normal: terminar en 7 a 10 días
const EJE = 46; // espacio de los números a la izquierda
const DER = 16;

// Ancho medido del contenedor: la gráfica se dibuja en píxeles reales, sin estirar textos ni trazos
function useAncho() {
  const [w, setW] = useState(0);
  return [w, e => setW(Math.round(e.nativeEvent.layout.width))];
}
const trazo = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

// Texto de un eje o una marca, colocado sobre el SVG para que use las fuentes de la marca. No crece sin límite con el tamaño
// de letra del sistema: se encimaría con la curva (los datos también están en texto, fuera de la gráfica).
function Marca({ x, y, w = 80, align = 'center', color = C.muted, strong, children }) {
  const left = align === 'right' ? x - w : align === 'left' ? x : x - w / 2;
  return (
    <Text maxFontSizeMultiplier={1.2} style={{
      position: 'absolute', left, top: y - 8, width: w, textAlign: align, fontFamily: strong ? F.bodySb : F.bodyMd, fontSize: strong ? 13 : 11,
      lineHeight: 16, color, fontVariant: ['tabular-nums'],
    }}>{children}</Text>
  );
}

const PROBLEMA = { detenida: 'Se detiene', lenta: `Pasa de ${A} días` };
const MARCA_W = 112;
// Dónde va el nombre del problema: encima de la curva en todo su ancho, para que no la cruce
function lugarMarca(curva, mal, w) {
  const cx = Math.min(w - MARCA_W / 2, Math.max(MARCA_W / 2, mal.x));
  const cerca = curva.filter((p, i) => Math.abs(p.x - cx) <= MARCA_W / 2 + 4 || Math.abs((curva[i + 1] ?? p).x - cx) <= MARCA_W / 2);
  return { x: cx, y: Math.max(26, Math.min(...cerca.map(p => p.y)) - 12) };
}

// Densidad arriba y temperatura abajo, más tenue, sobre los mismos días. La franja marca cuándo es normal terminar; la línea
// punteada, la densidad de un vino seco; el punto mauve, dónde empieza el problema.
export function FermentacionChart({ f }) {
  const [w, onLayout] = useAncho();
  const H = 176;
  const HT = 72;
  const maxDia = Math.max(A, Math.ceil(f.puntos[f.puntos.length - 1].dia));
  const x = d => EJE + (d / maxDia) * (w - EJE - DER);
  const ds = f.puntos.map(p => p.densidad);
  const [lo, hi] = [Math.min(0.985, ...ds), Math.max(1.1, Math.ceil(Math.max(...ds) * 50) / 50)];
  const y = v => 14 + ((hi - v) / (hi - lo)) * (H - 22);
  const ts = f.puntos.filter(p => p.temperatura != null);
  const [tlo, thi] = [Math.min(15, ...ts.map(p => p.temperatura)), Math.max(35, ...ts.map(p => p.temperatura))];
  const yt = v => 8 + ((thi - v) / (thi - tlo)) * (HT - 16);
  const curva = f.puntos.map(p => ({ x: x(p.dia), y: y(p.densidad) }));
  const temp = ts.map(p => ({ x: x(p.dia), y: yt(p.temperatura) }));
  const fin = curva[curva.length - 1];
  const mal = f.desde != null ? curva[f.desde] : null;
  const marca = mal && w > 0 ? lugarMarca(curva, mal, w) : null;
  const paso = maxDia <= 14 ? 2 : Math.ceil(maxDia / 6);
  const dias = Array.from({ length: Math.floor(maxDia / paso) + 1 }, (_, i) => i * paso);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={textoCurva(f)} onLayout={onLayout} style={{ minHeight: H + HT + 64 }}>
      {w > 0 ? (
        <>
          <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.ink }}>Densidad</Text>
          <View style={{ height: H }}>
            <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
              <Rect x={x(DE)} y={0} width={x(A) - x(DE)} height={H} fill={C.cream} />
              {[1.05, 1.1, 1.15].filter(v => v <= hi).map(v => <Line key={v} x1={EJE} x2={w - DER} y1={y(v)} y2={y(v)} stroke={C.line} strokeWidth={1} />)}
              <Line x1={EJE} x2={w - DER} y1={y(SECO)} y2={y(SECO)} stroke={C.olive} strokeWidth={1.5} strokeDasharray="4 4" />
              <Path d={trazo(curva)} fill="none" stroke={C.wine} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              {curva.map((p, i) => <Circle key={f.puntos[i].id ?? i} cx={p.x} cy={p.y} r={3} fill={C.wine} />)}
              <Circle cx={fin.x} cy={fin.y} r={5} fill={C.wine} stroke={C.white} strokeWidth={2} />
              {marca ? <Line x1={mal.x} x2={mal.x} y1={marca.y + 9} y2={mal.y} stroke={C.mauve} strokeWidth={1.5} /> : null}
              {mal ? <Circle cx={mal.x} cy={mal.y} r={7} fill={C.mauve} stroke={C.white} strokeWidth={2} /> : null}
            </Svg>
            {[1.05, 1.1, 1.15].filter(v => v <= hi).map(v => <Marca key={v} x={EJE - 8} y={y(v)} w={EJE} align="right">{v.toFixed(3)}</Marca>)}
            <Marca x={EJE - 8} y={y(SECO)} w={EJE} align="right" color={C.olive}>{SECO.toFixed(3)}</Marca>
            <Marca x={x(0)} y={y(SECO) - 10} align="left" color={C.olive}>Vino seco</Marca>
            <Marca x={(x(DE) + x(A)) / 2} y={8}>Lo normal</Marca>
            {marca ? <Marca x={marca.x} y={marca.y} w={MARCA_W} color={C.mauve} strong>{PROBLEMA[f.estado]}</Marca> : null}
          </View>
          <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: C.muted, marginTop: 8 }}>Temperatura, °C</Text>
          <View style={{ height: HT }}>
            <Svg width={w} height={HT} style={StyleSheet.absoluteFill}>
              {[20, 30].map(v => <Line key={v} x1={EJE} x2={w - DER} y1={yt(v)} y2={yt(v)} stroke={C.line} strokeWidth={1} />)}
              {temp.length > 1 ? <Path d={trazo(temp)} fill="none" stroke={C.olive} strokeOpacity={0.75} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
              {temp.map((p, i) => <Circle key={ts[i].id ?? i} cx={p.x} cy={p.y} r={2} fill={C.olive} fillOpacity={0.75} />)}
            </Svg>
            {[20, 30].map(v => <Marca key={v} x={EJE - 8} y={yt(v)} w={EJE} align="right">{v}</Marca>)}
            {temp.length ? null : <Marca x={x(maxDia / 2)} y={HT / 2} w={180}>Sin lecturas de temperatura</Marca>}
          </View>
          <View style={{ height: 34 }}>
            {dias.map(d => <Marca key={d} x={x(d)} y={10} w={30}>{d}</Marca>)}
            <Marca x={(x(0) + x(maxDia)) / 2} y={26} w={240}>Días desde la primera lectura</Marca>
          </View>
        </>
      ) : null}
    </View>
  );
}

const TREND = { sube: ['arrowUp', C.olive, C.white], baja: ['arrowDown', C.mauve, C.white], estable: ['flat', C.cream, C.ink] };
export function Tendencia({ t }) {
  if (!t) return null;
  const [icon, bg, fg] = TREND[t];
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: bg, borderRadius: R.pill, paddingLeft: 8, paddingRight: 10,
      paddingVertical: 4, borderWidth: bg === C.cream ? 1 : 0, borderColor: C.line,
    }}>
      <Icon name={icon} size={14} color={fg} />
      <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: fg }}>{TENDENCIAS[t]}</Text>
    </View>
  );
}

const mes = iso => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace(/ /g, ' ').replace('.', '');

// Una serie de la evolución: el último valor en grande, su tendencia y los puntos en el tiempo.
// `dominio` parte de una escala fija (sólo crece si un valor se sale): así dos lotes se comparan y un cambio chico no parece
// enorme.
function Serie({ titulo, origen, s, valor, unidad, dominio, guias, color }) {
  const [w, onLayout] = useAncho();
  const H = 96;
  const vs = s.puntos.map(p => p.v);
  const [lo, hi] = [Math.min(dominio[0], ...vs.map(Math.floor)), Math.max(dominio[1], ...vs.map(Math.ceil))];
  const t0 = Date.parse(s.puntos[0]?.fecha);
  const t1 = Date.parse(s.puntos[s.puntos.length - 1]?.fecha);
  const x = p => (t1 > t0 ? 30 + ((Date.parse(p.fecha) - t0) / (t1 - t0)) * (w - 44) : w / 2 + 8);
  const y = v => 10 + ((hi - v) / (hi - lo)) * (H - 20);
  const pts = s.puntos.map(p => ({ id: p.id, x: x(p), y: y(p.v) }));
  const n = pts.length;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: F.bodySb, fontSize: 15, color: C.ink }}>{titulo}</Text>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'stretch' }}>
        <View style={{ width: 116, justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
            <Text style={{ fontFamily: F.display, fontSize: 52, lineHeight: 60, color: s.ultimo == null ? C.muted : color, fontVariant: ['tabular-nums'] }}>
              {s.ultimo == null ? '—' : valor(s.ultimo)}
            </Text>
            <Text style={{ fontFamily: F.displayMd, fontSize: 18, color: C.muted }}>{s.ultimo == null ? '' : unidad}</Text>
          </View>
          <Tendencia t={s.tendencia} />
        </View>
        {n ? (
          <View onLayout={onLayout} style={{ flex: 1, minHeight: H + 18 }}>
            {w > 0 ? (
              <>
                <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
                  {guias.map(v => <Line key={v} x1={24} x2={w} y1={y(v)} y2={y(v)} stroke={C.line} strokeWidth={1} />)}
                  {n > 1 ? <Path d={trazo(pts)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
                  {pts.map((p, i) => <Circle key={p.id} cx={p.x} cy={p.y} r={i === n - 1 ? 6 : 4} fill={color} stroke={C.white} strokeWidth={2} />)}
                </Svg>
                {guias.map(v => <Marca key={v} x={20} y={y(v)} w={24} align="right">{v}</Marca>)}
                {n > 1 ? <Marca x={18} y={H + 8} align="left">{mes(s.puntos[0].fecha)}</Marca> : null}
                <Marca x={n > 1 ? w : pts[0].x} y={H + 8} align={n > 1 ? 'right' : 'center'}>{mes(s.puntos[n - 1].fecha)}</Marca>
              </>
            ) : null}
          </View>
        ) : (
          <Text style={{ flex: 1, alignSelf: 'center', fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.muted }}>{origen}</Text>
        )}
      </View>
      {n === 1 ? <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>Con la segunda medición se ve si sube o baja.</Text> : null}
      {s.gira ? <Text style={{ fontFamily: F.bodySb, fontSize: 13, lineHeight: 18, color: C.wine }}>Ojo: la última medición {s.gira === 'baja' ? 'bajó' : 'subió'}.</Text> : null}
    </View>
  );
}

// `ev`: evolucion(vinos del lote). Todo el bloque se lee como una sola frase.
export function EvolucionChart({ ev }) {
  return (
    <View accessible accessibilityLabel={ev.texto} style={{ gap: 20 }}>
      <Serie titulo="Calidad del laboratorio" origen="Falta un análisis de laboratorio." s={ev.calidad} valor={v => v.toFixed(1)} unidad="/ 10" dominio={[4, 8]} guias={[4, 6, 8]} color={C.wine} />
      <View style={{ height: 1, backgroundColor: C.line }} />
      <Serie titulo="Probabilidad de premium en la cata" origen="Falta una ficha de cata." s={ev.premium} valor={String} unidad="%" dominio={[0, 100]} guias={[0, 50, 100]} color={C.olive} />
    </View>
  );
}
