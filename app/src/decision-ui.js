// Tarjeta de decisión (web y celular): el destino recomendado y su confianza, las dos fuentes con su origen, por qué, qué
// hacer primero y qué falta; y la decisión de Sergio, que se guarda con el vino en Mis vinos. Todo lo calcula decidir()
// (decision-core.js); aquí sólo se pinta. La usan screens/Decision.js (celular, sobre las pestañas) y DecisionCard (web).
import { useState } from 'react';
import { LayoutAnimation, Platform, Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { decisionActual, labExample } from './analysis';
import { tick } from './cata-ui';
import { Button, Card, Field, H, Icon, Kicker, P, RIPPLE } from './components';
import { DESTINOS, ORDEN_DESTINOS, registroDecision } from './decision-core';
import { generarCodigo } from './lotes-core';
import model from './model.json';
import { useReducedMotion } from './motion';
import { decisionReportBody, fmt } from './pdf';
import sensorial from './sensorial.json';
import { C, F, R, web } from './theme';
import { shortLabel, unit } from './wine-data';
import { wineLabel } from './wines';

export const DECISION_REPORT = 'Tarjeta de decisión';
const cursor = web ? 'pointer' : undefined;
const ios = Platform.OS === 'ios';
const NOTA_MAX = 160;
// En los botones, los nombres largos van cortos para caber en una línea a 390 px ("Aceptar: Revisar")
const CORTO = { mezcla: 'Mezcla', revisar: 'Revisar' };
const corto = id => CORTO[id] ?? DESTINOS[id].nombre;
const num = v => v.toLocaleString('es-MX');

// De dónde sale cada dato (PRODUCT.md: modelos públicos y datos de ejemplo se dicen como tales). El PDF dice lo mismo.
export const ORIGEN = {
  lab: `Modelo público de calidad: ${num(model.metrics.n)} vinos portugueses (Vinho Verde), no de la bodega.`,
  cata: `Modelo público de cata: ${num(sensorial.fuente.n_argentina)} reseñas argentinas de Wine Enthusiast.`,
  reglas: 'El destino sale de reglas editables de la bodega, no de un modelo entrenado. Es una sugerencia: la decisión es tuya.',
};

// [fondo, texto] de las píldoras, de la paleta de theme.js. El texto dice la señal: el color sólo la acompaña.
const CONF_STYLE = { alta: [C.sand, C.ink], media: [C.sage, C.ink], baja: [C.cream, C.ink] };
const LUZ_STYLE = { 'A favor': [C.olive, C.white], Regular: [C.sand, C.ink], Alerta: [C.mauve, C.white], Falta: [C.cream, C.ink] };

// Una acción de improve() con palabras: qué mover, de cuánto a cuánto, lo que sube la calidad y el primer paso
export const accionTexto = k => ({
  titulo: `${k.direction}: ${shortLabel(k.feature)}`,
  detalle: `de ${fmt(k.current)} a ${fmt(k.target)}${unit(k.feature) ? ` ${unit(k.feature)}` : ''} · +${k.gain.toFixed(2)} pts de calidad estimados`,
  paso: k.paso,
});

const fecha = iso => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });

export function Pill({ text, colors: [bg, fg] }) {
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 5, borderWidth: bg === C.cream ? 1 : 0, borderColor: C.line }}>
      <Text style={{ fontFamily: F.bodySb, fontSize: 13, color: fg }}>{text}</Text>
    </View>
  );
}

// Mensaje después de registrar (o si falla), como el de "Guardar en Mis vinos"
export function Notice({ ok, text }) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{
      flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: R.sm, backgroundColor: ok ? `${C.olive}1a` : `${C.mauve}14`,
    }}>
      <Icon name={ok ? 'check' : 'x'} size={18} color={ok ? C.olive : C.wine} />
      <Text style={{ flex: 1, fontFamily: F.bodyMd, fontSize: 14, lineHeight: 20, color: ok ? C.olive : C.wine }}>{text}</Text>
    </View>
  );
}

// El lote del vino en la tarjeta y en su PDF: "Lote CS-26-P01-TK03-PROV · Parcela P1", o null si no tiene
export const loteLinea = lote => (lote ? `Lote ${generarCodigo(lote)} · Parcela ${lote.parcela_id}` : null);
// El lote de la tarjeta: el del vino guardado o, sin guardar, el elegido para guardarlo
export const loteDeTarjeta = (bodega, a, wine) => (wine ? bodega.loteDe(wine) : bodega.lotes.find(l => l.id === a.loteId)) ?? null;
export const EJEMPLO_NOTA = 'Datos de ejemplo: no son de la bodega.';

// ---------- Lo primero que se lee: el destino y qué tan seguro es ----------
// `lote`: el del vino, si tiene. `ejemplo`: el vino es de "Cargar lotes de ejemplo".
export function DecisionHero({ d, vino, lote, ejemplo }) {
  return (
    <View style={{ backgroundColor: C.wine, borderRadius: R.lg, padding: 20, gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text numberOfLines={2} style={{ fontFamily: F.bodySb, fontSize: 15, color: C.sand }}>{vino}</Text>
        {lote ? <Text selectable style={{ fontFamily: F.bodyMd, fontSize: 14, lineHeight: 20, color: C.white }}>{loteLinea(lote)}</Text> : null}
        {ejemplo ? <Text style={{ fontFamily: F.bodySb, fontSize: 14, lineHeight: 20, color: C.white }}>{EJEMPLO_NOTA}</Text> : null}
      </View>
      <View style={{ gap: 2 }}>
        <Kicker color={C.sage} style={{ marginBottom: 0 }}>DESTINO RECOMENDADO</Kicker>
        <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 40, lineHeight: 46, color: C.white }}>{d.destino.nombre}</Text>
      </View>
      <P size={15} color={C.sage}>{d.destino.que}</P>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
        <Pill text={`Confianza ${d.confianza}`} colors={CONF_STYLE[d.confianza]} />
        <Text style={{ flexShrink: 1, fontFamily: F.bodyMd, fontSize: 14, color: C.sand }}>{d.acuerdoTexto}</Text>
      </View>
    </View>
  );
}

// ---------- Las dos fuentes: número, señal y de dónde sale ----------
function Fuente({ nombre, f, falta, origen, ejemplo }) {
  const luz = f ? f.luz : 'Falta';
  return (
    <View accessible accessibilityLabel={`${nombre}: ${f ? f.texto : falta}. Señal: ${luz}. ${ejemplo ?? ''} ${origen}`}
      style={{ gap: 4, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: F.bodySb, fontSize: 16, color: C.ink }}>{nombre}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 15, color: f ? C.ink : C.muted, fontVariant: ['tabular-nums'] }}>{f ? f.texto : falta}</Text>
        </View>
        <Pill text={luz} colors={LUZ_STYLE[luz]} />
      </View>
      {ejemplo ? <Text style={{ fontFamily: F.bodySb, fontSize: 13, lineHeight: 18, color: C.wine }}>{ejemplo}</Text> : null}
      <Text style={{ fontFamily: F.body, fontSize: 12, lineHeight: 17, color: C.muted }}>{origen}</Text>
    </View>
  );
}

function Lista({ title, items }) {
  return (
    <View style={{ gap: 8 }}>
      <Kicker style={{ marginBottom: 0 }}>{title}</Kicker>
      {items.map(t => (
        <View key={t} accessible accessibilityLabel={t} style={{ flexDirection: 'row', gap: 10 }}>
          <Text style={{ fontFamily: F.bodySb, fontSize: 15, lineHeight: 22, color: C.wine }}>•</Text>
          <Text style={{ flex: 1, fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink }}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function Acciones({ d }) {
  const acciones = d.acciones.map(accionTexto);
  return (
    <View style={{ gap: 8 }}>
      <Kicker style={{ marginBottom: 0 }}>QUÉ HARÍA PRIMERO</Kicker>
      {acciones.length ? acciones.map(k => (
        <View key={k.titulo} style={{ borderWidth: 1, borderColor: C.line, backgroundColor: C.cream, borderRadius: R.sm, padding: 12, gap: 2 }}>
          <Text style={{ fontFamily: F.bodySb, fontSize: 15, color: C.ink }}>{k.titulo}</Text>
          <Text style={{ fontFamily: F.bodyMd, fontSize: 13, color: C.olive, fontVariant: ['tabular-nums'] }}>{k.detalle}</Text>
          <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.ink, marginTop: 4 }}>Primer paso: {k.paso}</Text>
        </View>
      )) : (
        <Text style={{ fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.muted }}>
          {d.fuentes.lab ? 'El vino ya está cerca del perfil de los vinos de calidad alta: no hay ajustes prioritarios.' : 'Sin análisis de laboratorio no hay acciones de proceso.'}
        </Text>
      )}
    </View>
  );
}

// Fuentes, por qué, qué hacer primero y qué falta. `wide` (web en laptop): en dos columnas.
export function DecisionDetail({ d, labEjemplo, wide }) {
  const col = { flex: wide ? 1 : undefined, gap: 20 };
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 32 : 20 }}>
      <View style={col}>
        <View>
          <Kicker style={{ marginBottom: 0 }}>LAS DOS FUENTES</Kicker>
          <Fuente nombre="Laboratorio" f={d.fuentes.lab} falta="Sin análisis de laboratorio" origen={ORIGEN.lab}
            ejemplo={labEjemplo ? `Valores de ejemplo «${labEjemplo}»: no son de un vino de la bodega.` : null} />
          <Fuente nombre="Cata" f={d.fuentes.cata} falta="Sin ficha de cata" origen={ORIGEN.cata} />
        </View>
        <Lista title="POR QUÉ" items={d.razones} />
      </View>
      <View style={col}>
        <Acciones d={d} />
        {d.falta.length
          ? <Lista title="QUÉ FALTA" items={d.falta} />
          : (
            <View style={{ gap: 8 }}>
              <Kicker style={{ marginBottom: 0 }}>QUÉ FALTA</Kicker>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <Icon name="check" size={18} color={C.olive} />
                <Text style={{ flex: 1, fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink }}>Nada: hay laboratorio y una cata completa.</Text>
              </View>
            </View>
          )}
      </View>
    </View>
  );
}

// ---------- La decisión de Sergio ----------

// Los 6 destinos como radios de 48 px: el recomendado lo dice, y Descarte sólo aparece aquí (decidir() no lo recomienda)
function DestinoPicker({ value, recomendado, onChange }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Destino del vino" style={{ gap: 6 }}>
      {ORDEN_DESTINOS.map(id => {
        const dd = DESTINOS[id];
        const on = value === id;
        return (
          <Pressable key={id} onPress={() => { tick(); onChange(id); }} android_ripple={RIPPLE} accessibilityRole="radio"
            accessibilityLabel={`${dd.nombre}${id === recomendado ? ', recomendado' : ''}. ${dd.que}`}
            accessibilityState={{ checked: on }} {...(web && { 'aria-checked': on })}
            style={({ hovered, pressed }) => ({
              minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8, cursor,
              borderRadius: R.sm, borderWidth: 1.5, borderColor: on ? C.wine : C.line,
              backgroundColor: (ios && pressed) || (hovered && !on) ? C.cream : C.white,
            })}>
            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? C.wine : C.muted, alignItems: 'center', justifyContent: 'center' }}>
              {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.wine }} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 8 }}>
                <Text style={{ fontFamily: F.bodySb, fontSize: 15, color: C.ink }}>{dd.nombre}</Text>
                {id === recomendado ? <Text style={{ fontFamily: F.bodySb, fontSize: 12, color: C.olive }}>RECOMENDADO</Text> : null}
              </View>
              <Text style={{ fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted }}>{dd.que}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// Registrar: aceptar la recomendación o elegir otro destino, con una nota opcional. Se guarda con el vino (`wine`); si el
// análisis no está guardado, lo explica (`hint`) y ofrece cómo guardarlo (`noWine`). El padre la monta con `key` del
// vino y del destino recomendado: si cambian, empieza de cero.
export function RegistrarDecision({ d, wine, update, hint, noWine, notaProps }) {
  const reduced = useReducedMotion();
  const prev = wine?.decision;
  const [editing, setEditing] = useState(!prev);
  const [elegir, setElegir] = useState(false);
  const [elegido, setElegido] = useState(prev?.elegido ?? d.destino.id);
  const [nota, setNota] = useState(prev?.nota ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const animate = () => { if (!web && !reduced) LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity')); };

  if (!wine) {
    return (
      <View style={{ gap: 12 }}>
        <Kicker style={{ marginBottom: 0 }}>TU DECISIÓN</Kicker>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: C.cream, borderRadius: R.sm, padding: 14 }}>
          <Icon name="info" size={18} color={C.muted} />
          <Text style={{ flex: 1, fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink }}>{hint}</Text>
        </View>
        {noWine}
      </View>
    );
  }

  const register = async () => {
    setBusy(true);
    try {
      await update(wine.id, { decision: registroDecision(d, elegido, nota) });
      if (!web) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      animate();
      setEditing(false);
      setElegir(false);
      setMsg({ ok: true, text: `Decisión registrada: ${DESTINOS[elegido].nombre}. Queda guardada con el vino en Mis vinos.` });
    } catch {
      setMsg({ ok: false, text: 'No se pudo guardar la decisión en este dispositivo. Intenta de nuevo.' });
    } finally {
      setBusy(false);
    }
  };

  if (!editing && prev) {
    const acepto = prev.elegido === prev.recomendado;
    return (
      <View style={{ gap: 12 }}>
        <Kicker style={{ marginBottom: 0 }}>TU DECISIÓN</Kicker>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Icon name="check" size={20} color={C.olive} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: F.bodySb, fontSize: 17, color: C.ink }}>Decidido: {DESTINOS[prev.elegido]?.nombre ?? prev.elegido}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.muted }}>
              {fecha(prev.fecha)} · {acepto ? 'se aceptó la recomendación' : `la tarjeta recomendaba ${DESTINOS[prev.recomendado]?.nombre ?? prev.recomendado}`}
            </Text>
            {prev.nota ? <Text style={{ fontFamily: F.body, fontSize: 15, lineHeight: 22, color: C.ink, marginTop: 4 }}>Nota: {prev.nota}</Text> : null}
          </View>
        </View>
        {msg ? <Notice {...msg} /> : null}
        <Button kind="outline" tone="wine" icon="undo" label="Cambiar decisión" style={{ alignSelf: web ? 'flex-start' : 'stretch' }}
          onPress={() => { animate(); setMsg(null); setElegir(true); setEditing(true); }} />
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Kicker style={{ marginBottom: 0 }}>TU DECISIÓN</Kicker>
      {elegir ? <DestinoPicker value={elegido} recomendado={d.destino.id} onChange={setElegido} /> : null}
      <View>
        <Field label="Nota (opcional)" value={nota} onChangeText={setNota} placeholder="Ej. Esperar la segunda cata" maxLength={NOTA_MAX}
          multiline submitBehavior="blurAndSubmit" returnKeyType="done" style={{ marginBottom: 0 }} {...notaProps} />
        {nota.length >= NOTA_MAX - 40 ? (
          <Text accessibilityLiveRegion="polite" style={{ alignSelf: 'flex-end', marginTop: 4, fontFamily: F.bodyMd, fontSize: 12, color: nota.length >= NOTA_MAX ? C.wine : C.muted, fontVariant: ['tabular-nums'] }}>
            {nota.length >= NOTA_MAX ? `Máximo ${NOTA_MAX} caracteres` : `${nota.length}/${NOTA_MAX}`}
          </Text>
        ) : null}
      </View>
      <Button icon="check" label={`${elegido === d.destino.id ? 'Aceptar' : 'Registrar'}: ${corto(elegido)}`} loading={busy}
        spinner={!web} loadingLabel="Guardando…" onPress={register} style={{ alignSelf: web ? 'flex-start' : 'stretch' }} />
      {elegir ? (
        <Button kind="outline" tone="wine" label="Volver a la recomendación" style={{ alignSelf: web ? 'flex-start' : 'stretch' }}
          onPress={() => { animate(); setElegido(d.destino.id); setElegir(false); }} />
      ) : (
        <Button kind="outline" tone="wine" label="Elegir otro destino" style={{ alignSelf: web ? 'flex-start' : 'stretch' }}
          onPress={() => { animate(); setElegir(true); }} />
      )}
      {prev ? (
        <Button kind="ghost" tone="wine" label="Cancelar" style={{ alignSelf: web ? 'flex-start' : 'stretch' }}
          onPress={() => { animate(); setElegido(prev.elegido); setNota(prev.nota ?? ''); setElegir(false); setEditing(false); }} />
      ) : null}
      {msg ? <Notice {...msg} /> : null}
    </View>
  );
}

export function DecisionPdfButton({ d, vino, lote, ejemplo, labEjemplo, decision, pdfBusy, onPdf }) {
  return (
    <Button kind="outline" tone="wine" icon={web ? 'download' : 'share'} label={web ? 'Descargar tarjeta PDF' : 'Compartir tarjeta PDF'}
      spinner={!web} loadingLabel="Generando PDF…" loading={pdfBusy === DECISION_REPORT} disabled={!!pdfBusy && pdfBusy !== DECISION_REPORT}
      style={{ alignSelf: web ? 'flex-start' : 'stretch' }}
      onPress={() => onPdf(DECISION_REPORT, decisionReportBody(d, { vino, lote: loteLinea(lote), ejemplo: ejemplo ? EJEMPLO_NOTA : null, labEjemplo, decision, acciones: d.acciones.map(accionTexto), origen: ORIGEN }), { dated: true })} />
  );
}

export const DecisionOrigin = () => (
  <Text style={{ fontFamily: F.body, fontSize: 12, lineHeight: 18, color: C.muted }}>{ORIGEN.reglas}</Text>
);

// ---------- Web: la tarjeta en el dashboard, con el análisis en pantalla ----------
const abierto = (a, history) => (a.openedId && history.find(w => w.id === a.openedId)) || null;

// Registra en el vino guardado si el análisis es uno que se cargó de Mis vinos (o se acaba de guardar) y no cambió.
// El detalle va en dos columnas sólo si cabe (≥ 680 px por dentro); en la columna de laptop va en una.
export function DecisionCard({ a, history, bodega, update, wide, pad, pdfBusy, onPdf }) {
  const [inner, setInner] = useState(0);
  const d = decisionActual(a);
  const wine = abierto(a, history);
  const vino = wine ? wineLabel(wine) : 'Análisis sin guardar';
  const deVino = { vino, lote: loteDeTarjeta(bodega, a, wine), ejemplo: wine?.ejemplo };
  const labEjemplo = d?.fuentes.lab && labExample(a) ? a.base.name : null;
  return (
    <Card style={{ padding: pad, gap: 24 }}>
      <View>
        <H size={wide ? 34 : 28}>Tarjeta de decisión.</H>
        <P size={15} color={C.muted} style={{ marginTop: 6 }}>
          Junta el laboratorio y la cata, sugiere qué hacer con el vino y por qué. Tu decisión se guarda con el vino.
        </P>
      </View>
      {d ? (
        <>
          <DecisionHero d={d} {...deVino} />
          <View onLayout={e => setInner(e.nativeEvent.layout.width)}>
            <DecisionDetail d={d} labEjemplo={labEjemplo} wide={inner >= 680} />
          </View>
          <View style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 20, gap: 20 }}>
            <RegistrarDecision key={`${wine?.id}-${d.destino.id}`} d={d} wine={wine} update={update}
              hint="Guarda el vino arriba, en «Guardar en Mis vinos», para registrar tu decisión: así queda junto a su análisis y su cata." />
            <DecisionPdfButton d={d} {...deVino} labEjemplo={labEjemplo} decision={wine?.decision} pdfBusy={pdfBusy} onPdf={onPdf} />
            <DecisionOrigin />
          </View>
        </>
      ) : (
        <P size={15} color={C.muted}>Corrige los valores marcados en rojo del laboratorio o marca la cata para ver la tarjeta.</P>
      )}
    </Card>
  );
}

// Laptop: resumen junto al resultado y Mis vinos (columna derecha); la tarjeta completa queda en la columna izquierda,
// después de la cata, y "Ver tarjeta completa" lleva a ella.
export function DecisionSummary({ a, history, pad, onOpen }) {
  const d = decisionActual(a);
  if (!d) return null;
  const decidido = DESTINOS[abierto(a, history)?.decision?.elegido];
  return (
    <Card style={{ padding: pad, gap: 10 }}>
      <Kicker style={{ marginBottom: 0 }}>TARJETA DE DECISIÓN</Kicker>
      <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 30, lineHeight: 36, color: C.wine }}>{d.destino.nombre}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <Pill text={`Confianza ${d.confianza}`} colors={CONF_STYLE[d.confianza]} />
        <Text style={{ flexShrink: 1, fontFamily: F.bodyMd, fontSize: 14, color: C.muted }}>{d.acuerdoTexto}</Text>
      </View>
      {decidido ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="check" size={16} color={C.olive} />
          <Text style={{ fontFamily: F.bodySb, fontSize: 14, color: C.ink }}>Decidido: {decidido.nombre}</Text>
        </View>
      ) : null}
      <Button kind="outline" tone="wine" icon="decision" label="Ver tarjeta completa" onPress={onOpen} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
    </Card>
  );
}
