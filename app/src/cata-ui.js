// Ficha de cata (web y celular): variedad, las 6 secciones estilo WSET con descriptores que se prenden y apagan, y el
// resultado en vivo. El cálculo es scoreCata (sensorial-core.js) y su estado vive en analysis.js junto al laboratorio;
// aquí sólo se pinta lo que devuelve, sin recalcular nada. Todas las cifras salen de sensorial.json.
import { useState } from 'react';
import { AccessibilityInfo, LayoutAnimation, Platform, Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Button, Card, H, Icon, Kicker, P, RIPPLE, RIPPLE_ROUND, ScoreBar, TextLink, TIER_STYLE } from './components';
import { DESTINOS } from './decision-core';
import { hasQuality } from './mobile-logic';
import { useReducedMotion } from './motion';
import { cataReportBody } from './pdf';
import sensorial from './sensorial.json';
import { CONTRADICCIONES, descriptores, porcentaje } from './sensorial-core';
import { C, F, R, web } from './theme';

const ios = Platform.OS === 'ios';
const cursor = web ? 'pointer' : undefined;
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const num = v => v.toLocaleString('es-MX');
const VARIEDADES = Object.entries(sensorial.variedades).map(([id, v]) => [v.nombre, id]);
export const CATA_REPORT = 'Ficha de cata';

// Colores [fondo, texto] de cada nivel, de la paleta de las gamas de calidad
export const NIVEL_STYLE = { 'Premium probable': [C.sand, C.ink], 'En el límite': [C.sage, C.ink], 'No premium': [C.cream, C.ink] };

// Cómo se ve un vino guardado en Mis vinos (web y celular). Con laboratorio: su calificación en el recuadro, y la cata
// en la línea de abajo si la tiene. "Sin laboratorio": su probabilidad de premium en el recuadro, con el color de su
// nivel, y la variedad abajo. `meta`: los datos de la línea de abajo, con la decisión registrada al final si la hay;
// `a11y`: lo que el recuadro dice con palabras.
export function wineView(w) {
  const pct = Number.isFinite(w.cata?.prob) ? porcentaje(w.cata.prob) : null; // un registro dañado no muestra "NaN"
  const ejemplo = w.ejemplo && 'Ejemplo'; // de "Cargar lotes de ejemplo"
  const decidido = DESTINOS[w.decision?.elegido] && `Decidido: ${DESTINOS[w.decision.elegido].nombre}`;
  if (hasQuality(w)) {
    const [bg, fg] = TIER_STYLE[w.tier] ?? [C.cream, C.ink];
    const q = w.quality.toFixed(1);
    return { bg, fg, badge: q, a11y: `calidad ${q}`, meta: [ejemplo, w.isRed ? 'Tinto' : 'Blanco', pct != null && `cata\u00a0${pct}\u00a0%`, decidido] };
  }
  const [bg, fg] = NIVEL_STYLE[w.cata?.nivel] ?? [C.cream, C.ink];
  return {
    bg, fg, badge: pct != null ? `${pct}%` : '—',
    a11y: pct != null ? `${w.cata.nivel ?? 'Cata'}, ${pct} % de probabilidad de premium en la cata` : 'sin datos',
    meta: [ejemplo, 'Sin laboratorio', sensorial.variedades[w.cata?.variedad]?.nombre, decidido],
  };
}

// Vibración corta al marcar (sólo celular): acompaña al cambio de color, nunca lo sustituye
export const tick = () => { if (!web) Haptics.selectionAsync().catch(() => {}); };

// ---------- "¿Cómo se calcula?": cada cifra se lee del JSON, así no se desfasa al reentrenar ----------
const M = sensorial.metricas;
const FUENTE = sensorial.fuente;
const DS = descriptores(sensorial);
const MAS = DS.reduce((m, d) => (d.peso > m.peso ? d : m));
const MENOS = DS.reduce((m, d) => (d.peso < m.peso ? d : m));
const ALTA = sensorial.calibracion_argentina.find(b => b.desde === sensorial.bandas[0].desde);
const RAROS = DS.filter(d => d.frecuencia_ar < 0.01).map(d => `«${d.etiqueta}»`);
const POCAS = Object.entries(FUENTE.variedades).filter(([, n]) => n < 200).map(([id, n]) => `${sensorial.variedades[id].nombre} (${num(n)})`);
const lista = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] ?? '');

export const COMO_SE_CALCULA = [
  ['Qué calcula', `La probabilidad de que un crítico califique el vino con 90 puntos o más (premium), según lo que marcas en la ficha y la variedad. No usa el análisis de laboratorio.`],
  ['De dónde aprendió', `De ${num(FUENTE.n_argentina)} reseñas argentinas de Wine Enthusiast, dentro de ${num(FUENTE.n)} reseñas de ${lista(VARIEDADES.map(([n]) => n))} de todo el mundo (${FUENTE.datos}, licencia ${FUENTE.licencia}).`],
  ['Cómo está ordenada la ficha', `Sigue la estructura del ${FUENTE.estructura.split(' (')[0]}: ${lista(sensorial.secciones.map(s => s.titulo))}.`],
  ['Qué tan bien acierta', `En Argentina distingue los vinos premium de los que no lo son con AUC ${M.auc_argentina.toFixed(2)} con la ficha completa, y ${M.auc_argentina_solo_percepcion.toFixed(2)} sólo con lo percibido, sin la Conclusión (1 sería perfecto; 0.5, al azar). Cuando da ${porcentaje(ALTA.desde)} % o más, en Argentina fue premium ${Math.round(ALTA.premium_real * 100)} de cada 100 veces.`],
  ['Lo que más pesa', `La señal más fuerte es «${MAS.etiqueta}». La que más resta es «${MENOS.etiqueta}».`],
  ['El puntaje', `Los ≈ puntos son una estimación en la escala de 80 a 100 de Wine Enthusiast, con error medio de ${M.mae_puntos_argentina.toFixed(1)} pts en Argentina; por eso se muestran con ± ${Math.round(M.mae_puntos_argentina)}.`],
  ['Sus límites', `${RAROS.length ? `Casi no aparecen en reseñas argentinas (menos de 1 %): ${lista(RAROS)}; su peso viene sobre todo de otros países. ` : ''}${POCAS.length ? `Hay pocas reseñas de ${lista(POCAS)}. ` : ''}Se recalibrará con las catas reales de Sergio. Es una estimación: la decisión final es de la enóloga y de la cata.`],
];

export function CataHowBody() {
  return (
    <View style={{ gap: 16 }}>
      {COMO_SE_CALCULA.map(([t, body]) => (
        <View key={t} style={{ gap: 4 }}>
          <Text accessibilityRole="header" style={{ fontFamily: F.bodySb, fontSize: 16, color: C.ink }}>{t}</Text>
          <Text selectable style={{ fontFamily: F.body, fontSize: 15, lineHeight: 23, color: C.ink, maxWidth: 680 }}>{body}</Text>
        </View>
      ))}
    </View>
  );
}

// Nota al pie de la ficha, como la del modelo de laboratorio
export function CataNote() {
  return (
    <Text style={{ fontFamily: F.body, fontSize: 12, color: C.muted, lineHeight: 18 }}>
      Ficha de cata entrenada con {num(FUENTE.n_argentina)} reseñas argentinas de Wine Enthusiast · AUC {M.auc_argentina.toFixed(2)} en Argentina.
      Es una estimación: la decisión final es de la enóloga y de la cata.
    </Text>
  );
}

// ---------- Ficha ----------

// Variedad en píldoras que bajan de línea (4 nombres largos no caben en un control segmentado del celular)
export const VarietyPicker = props => <PillRadio label="Variedad" options={VARIEDADES} {...props} />;

// Opciones en píldoras de 48 px con semántica de radio: variedad, parcela
export function PillRadio({ label, options, value, onChange }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map(([nombre, id]) => {
        const on = value === id;
        return (
          <Pressable key={id} onPress={() => { if (!on) { tick(); onChange(id); } }} android_ripple={RIPPLE}
            accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on}
            style={({ pressed, hovered }) => ({
              minHeight: 48, paddingHorizontal: 18, justifyContent: 'center', borderRadius: R.pill, overflow: 'hidden', borderWidth: 1, cursor,
              borderColor: on ? C.wine : C.line, backgroundColor: on ? C.wine : (ios && pressed) || hovered ? C.line : C.cream,
            })}>
            <Text style={{ fontFamily: F.bodySb, fontSize: 14, color: on ? C.white : C.ink }}>{nombre}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Un descriptor: se prende y apaga al tocarlo. El ícono (+ / ✓) dice el estado sin depender del color y no cambia el
// ancho de la píldora. Pulsación larga: su ayuda (los lectores de pantalla la oyen como sugerencia).
// `detailed` (con la ⓘ de la sección): fila de ancho completo con su definición adentro, para leer y marcar en el mismo
// lugar.
function DescriptorChip({ d, on, onToggle, onHelp, detailed }) {
  return (
    <Pressable onPress={() => { tick(); onToggle(d.id); }} onLongPress={detailed ? undefined : () => onHelp(d)} delayLongPress={350}
      android_ripple={RIPPLE} accessibilityRole="button" accessibilityLabel={d.etiqueta} accessibilityHint={d.ayuda}
      accessibilityState={{ selected: on }} {...(web && { 'aria-pressed': on })}
      style={({ pressed, hovered }) => ({
        minHeight: 48, flexDirection: 'row', alignItems: detailed ? 'flex-start' : 'center', gap: detailed ? 10 : 6, cursor,
        paddingLeft: detailed ? 14 : 12, paddingRight: 16, paddingVertical: detailed ? 11 : 0, alignSelf: detailed ? 'stretch' : 'auto',
        borderRadius: detailed ? R.md : R.pill, overflow: 'hidden', borderWidth: 1, borderColor: on ? C.wine : C.line,
        backgroundColor: on ? C.wine : (ios && pressed) || hovered ? C.line : C.cream, opacity: on && ios && pressed ? 0.85 : 1,
      })}>
      <View style={detailed ? { marginTop: 2 } : null}>
        <Icon name={on ? 'check' : 'plus'} size={16} color={on ? C.white : C.muted} />
      </View>
      <View style={detailed ? { flex: 1, gap: 2 } : null}>
        <Text style={{ fontFamily: F.bodySb, fontSize: 14, color: on ? C.white : C.ink }}>{d.etiqueta}</Text>
        {detailed ? <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: on ? C.sand : C.muted }}>{d.ayuda}</Text> : null}
      </View>
    </Pressable>
  );
}

const HelpText = ({ d }) => (
  <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.ink }}>
    <Text style={{ fontFamily: F.bodySb }}>{d.etiqueta}: </Text>{d.ayuda}
  </Text>
);

// Aviso de contradicción (el texto es el de scoreCata)
function Aviso({ text, compact }) {
  return (
    <View accessibilityRole="alert" style={{
      flexDirection: 'row', gap: 10, padding: compact ? 10 : 12, borderRadius: R.sm,
      borderWidth: 1, borderColor: `${C.mauve}55`, backgroundColor: `${C.mauve}14`,
    }}>
      <Icon name="info" size={18} color={C.wine} />
      <Text style={{ flex: 1, fontFamily: F.bodyMd, fontSize: 14, lineHeight: 20, color: C.wine }}>{text}</Text>
    </View>
  );
}

// Los avisos de scoreCata que tocan una sección, para mostrarlos junto a sus descriptores además de en el resultado.
// scoreCata arma un aviso por cada par de CONTRADICCIONES marcado, en ese orden.
function avisosDe(sec, marcados, r) {
  if (!r?.avisos.length) return [];
  const pares = CONTRADICCIONES.filter(([x, y]) => marcados.has(x) && marcados.has(y));
  if (pares.length !== r.avisos.length) return [];
  const ids = new Set(sec.descriptores.map(d => d.id));
  return r.avisos.filter((_, i) => pares[i].some(id => ids.has(id)));
}

// Sección plegable: título, lo marcado cuando está cerrada (o su ayuda), cuántos hay y el botón de ayuda (ⓘ), que pone
// la definición de cada descriptor dentro de su chip. Las contradicciones de la sección se avisan aquí mismo.
function CataSection({ sec, open, onToggle, marcados, r, onToggleDescriptor }) {
  const [help, setHelp] = useState(false);
  const [hint, setHint] = useState(null); // ayuda de un descriptor, por pulsación larga
  const sel = sec.descriptores.filter(d => marcados.has(d.id));
  const avisos = avisosDe(sec, marcados, r);
  const showHint = d => {
    setHint(d);
    if (!web) AccessibilityInfo.announceForAccessibility(`${d.etiqueta}: ${d.ayuda}`);
  };
  const toggleHelp = () => {
    if (!help && !open) onToggle();
    setHelp(h => !h);
  };
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={onToggle} android_ripple={RIPPLE}
          accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
          accessibilityLabel={`${sec.titulo}${sel.length ? `, ${count(sel.length, 'marcado', 'marcados')}` : ''}`}
          accessibilityHint={open ? 'Pliega la sección' : 'Despliega la sección'}
          style={({ pressed, hovered }) => ({
            flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, cursor,
            backgroundColor: ios && pressed ? C.cream : 'transparent', opacity: hovered ? 0.8 : 1,
          })}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: F.bodySb, fontSize: 17, color: C.ink }}>{sec.titulo}</Text>
            <Text numberOfLines={open ? undefined : 2} style={{ fontFamily: F.body, fontSize: 13, lineHeight: 19, color: C.muted }}>
              {!open && sel.length ? sel.map(d => d.etiqueta).join(' · ') : sec.ayuda}
            </Text>
          </View>
          {sel.length > 0 && (
            <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: C.wine }}>
              <Text style={{ fontFamily: F.bodySb, fontSize: 12, color: C.white, fontVariant: ['tabular-nums'] }}>{sel.length}</Text>
            </View>
          )}
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <Icon name="down" color={C.muted} />
          </View>
        </Pressable>
        <Pressable onPress={toggleHelp} android_ripple={RIPPLE_ROUND}
          accessibilityRole="button" accessibilityState={{ expanded: help }} aria-expanded={help}
          accessibilityLabel={`${help ? 'Ocultar' : 'Ver'} qué significa cada descriptor de ${sec.titulo}`}
          style={({ pressed, hovered }) => ({
            width: 48, height: 48, borderRadius: 24, marginLeft: 4, alignItems: 'center', justifyContent: 'center', cursor,
            backgroundColor: help || (ios && pressed) || hovered ? C.cream : 'transparent',
          })}>
          <Icon name="info" color={help ? C.wine : C.muted} />
        </Pressable>
      </View>
      {!open && avisos.length > 0 && (
        <View style={{ gap: 8, paddingBottom: 14 }}>{avisos.map(t => <Aviso key={t} text={t} compact />)}</View>
      )}
      {open && (
        <View style={{ gap: 12, paddingBottom: 16 }}>
          <View style={{ flexDirection: help ? 'column' : 'row', flexWrap: help ? 'nowrap' : 'wrap', gap: 8 }}>
            {sec.descriptores.map(d => (
              <DescriptorChip key={d.id} d={d} on={marcados.has(d.id)} onToggle={onToggleDescriptor} onHelp={showHint} detailed={help} />
            ))}
          </View>
          {avisos.map(t => <Aviso key={t} text={t} compact />)}
          {!help && hint ? (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.cream, borderRadius: R.sm, paddingLeft: 14 }}>
              <Icon name="info" size={18} color={C.wine} />
              <View style={{ flex: 1, paddingVertical: 12 }}><HelpText d={hint} /></View>
              <Pressable onPress={() => setHint(null)} android_ripple={RIPPLE_ROUND} accessibilityRole="button" accessibilityLabel="Cerrar ayuda"
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', cursor }}>
                <Icon name="x" size={18} color={C.muted} />
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

// Variedad, las 6 secciones y "Desmarcar todo". `a` = useAnalysis() o useSharedAnalysis(). Se abre la Vista: el orden
// del WSET es el de la cata en la bodega.
export function CataFields({ a }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(() => sensorial.secciones.map((_, k) => k === 0));
  const { cata } = a;
  const toggle = k => {
    if (!web && !reduced) LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity'));
    setOpen(o => o.map((v, j) => (j === k ? !v : v)));
  };
  return (
    <View>
      <Kicker>VARIEDAD</Kicker>
      <VarietyPicker value={cata.variedad} onChange={cata.setVariedad} />
      <Kicker style={{ marginTop: 28, marginBottom: 4 }}>LO QUE PERCIBES</Kicker>
      {sensorial.secciones.map((sec, k) => (
        <CataSection key={sec.id} sec={sec} open={open[k]} onToggle={() => toggle(k)} marcados={cata.marcados} r={cata.r}
          onToggleDescriptor={cata.toggle} />
      ))}
      {cata.marcados.size > 0 ? (
        <Button kind="outline" tone="wine" icon="x" label={`Desmarcar todo (${cata.marcados.size})`} onPress={cata.clear}
          style={{ alignSelf: 'flex-start', marginTop: 8 }} />
      ) : cata.undoCount ? (
        <Button kind="outline" tone="wine" icon="undo" label={`Volver a marcar ${cata.undoCount}`} onPress={cata.undo}
          style={{ alignSelf: 'flex-start', marginTop: 8 }} />
      ) : null}
    </View>
  );
}

// ---------- Resultado ----------

// Lo primero que se lee: % de probabilidad de premium, nivel y puntaje. Sin nada marcado no hay veredicto.
export function CataSummary({ r }) {
  if (!r) {
    return (
      <View style={{ backgroundColor: C.wine, borderRadius: R.lg, padding: 20, gap: 6 }}>
        <Kicker color={C.sand} style={{ marginBottom: 0 }}>PROBABILIDAD DE PREMIUM</Kicker>
        <Text accessibilityRole="header" style={{ fontFamily: F.display, fontSize: 30, lineHeight: 38, color: C.white }}>Marca lo que percibes</Text>
        <P size={15} color={C.sage}>El resultado aparece con el primer descriptor. Empieza por la vista y sigue en orden.</P>
      </View>
    );
  }
  const pct = porcentaje(r.prob);
  const [bg, fg] = NIVEL_STYLE[r.nivel];
  return (
    <View accessible accessibilityLiveRegion="polite"
      accessibilityLabel={`${r.nivel}: ${pct} % de probabilidad de premium. Puntaje estimado ${r.puntos}, más menos ${r.margenPuntos} puntos.`}
      style={{ backgroundColor: C.wine, borderRadius: R.lg, padding: 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Kicker color={C.sand} style={{ marginBottom: 0 }}>PROBABILIDAD DE PREMIUM</Kicker>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.sage }} />
          <Text style={{ fontFamily: F.bodyMd, fontSize: 12, color: C.sage }}>En vivo</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
          <Text style={{ fontFamily: F.display, fontSize: 88, lineHeight: 100, color: C.white, fontVariant: ['tabular-nums'] }}>{pct}</Text>
          <Text style={{ fontFamily: F.displayMd, fontSize: 30, color: C.sage, marginBottom: 14 }}>%</Text>
        </View>
        <View style={{ backgroundColor: bg, borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 6, marginBottom: 20 }}>
          <Text style={{ fontFamily: F.bodySb, fontSize: 14, color: fg }}>{r.nivel}</Text>
        </View>
      </View>
      <ScoreBar value={pct} max={100} />
      <Text style={{ fontFamily: F.bodySb, color: C.sand, fontSize: 15, marginTop: 14 }}>
        ≈ {r.puntos} ± {r.margenPuntos} pts de crítico, en escala de 80 a 100
      </Text>
    </View>
  );
}

function Factors({ title, items, bg, empty }) {
  return (
    <View style={{ gap: 8 }}>
      <Kicker style={{ marginBottom: 0 }}>{title}</Kicker>
      {items.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {items.map(c => (
            <View key={c.id} style={{ backgroundColor: bg, borderRadius: R.pill, paddingHorizontal: 14, paddingVertical: 7 }}>
              <Text style={{ fontFamily: F.bodySb, fontSize: 14, color: C.white }}>{c.etiqueta}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={{ fontFamily: F.body, fontSize: 14, color: C.muted }}>{empty}</Text>
      )}
    </View>
  );
}

// Detalle: qué la sube y qué la baja, contradicciones, secciones que faltan y la ficha en PDF.
// `onHow`: abre "¿Cómo se calcula?". `bare`: sin tarjeta propia (la web la pone dentro de su tarjeta).
export function CataDetail({ a, pdfBusy, onPdf, onHow, bare, pad = 20 }) {
  const { r, marcados, variedad } = a.cata;
  if (!r) return null;
  const total = sensorial.secciones.length;
  const body = (
    <View style={{ gap: 20 }}>
      <Factors title="A FAVOR" items={r.aFavor} bg={C.olive} empty="Nada de lo marcado sube la probabilidad." />
      <Factors title="EN CONTRA" items={r.enContra} bg={C.mauve} empty="Nada de lo marcado la baja." />
      {r.avisos.length > 0 && (
        <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
          {r.avisos.map(t => <Aviso key={t} text={t} />)}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Icon name={r.faltan.length ? 'info' : 'check'} size={18} color={r.faltan.length ? C.muted : C.olive} />
        <Text style={{ flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.ink }}>
          {r.faltan.length
            ? <>{total - r.faltan.length} de {total} secciones con algo marcado. <Text style={{ fontFamily: F.bodySb }}>Falta: {r.faltan.join(', ')}.</Text></>
            : `Ficha completa: las ${total} secciones tienen algo marcado.`}
        </Text>
      </View>
      <View style={{ gap: 4 }}>
        <Button icon={web ? 'download' : 'share'} label={web ? 'Descargar ficha PDF' : 'Compartir ficha PDF'}
          spinner={!web} loadingLabel="Generando PDF…" loading={pdfBusy === CATA_REPORT} disabled={!!pdfBusy && pdfBusy !== CATA_REPORT}
          style={{ alignSelf: web ? 'flex-start' : 'stretch' }}
          onPress={() => onPdf(CATA_REPORT, cataReportBody(sensorial, r, marcados, variedad), { dated: true })} />
        {onHow ? <TextLink label="¿Cómo se calcula?" size={15} onPress={onHow} /> : null}
      </View>
    </View>
  );
  return bare ? body : <Card style={{ padding: pad }}>{body}</Card>;
}

// ---------- Web: la ficha como tarjeta junto al análisis ----------

// Web ancha: el resultado de la cata va en la columna derecha, como el del laboratorio junto a su formulario, y se queda
// fijo arriba (debajo de la barra de navegación) mientras se baja por la ficha.
export function CataResultPanel({ a, pdfBusy, onPdf, top = 96 }) {
  return (
    <View style={{ position: 'sticky', top, gap: 12 }}>
      <CataSummary r={a.cata.r} />
      <CataDetail a={a} pdfBusy={pdfBusy} onPdf={onPdf} pad={28} />
    </View>
  );
}

// `inlineResult={false}`: el resultado no va dentro de la tarjeta (la web ancha lo pone en CataResultPanel)
export function CataCard({ a, wide, pad, pdfBusy, onPdf, inlineResult = true }) {
  const [how, setHow] = useState(false);
  return (
    <Card style={{ padding: pad, gap: 24 }}>
      <View>
        <H size={wide ? 34 : 28}>Ficha de cata.</H>
        <P size={15} color={C.muted} style={{ marginTop: 6 }}>
          Marca lo que ves, hueles y sientes en la copa. La probabilidad de premium se calcula en vivo.
        </P>
      </View>
      <CataFields a={a} />
      {inlineResult ? <CataSummary r={a.cata.r} /> : null}
      {inlineResult ? <CataDetail a={a} pdfBusy={pdfBusy} onPdf={onPdf} bare /> : null}
      <View>
        <Pressable onPress={() => setHow(h => !h)} accessibilityRole="button" accessibilityState={{ expanded: how }} aria-expanded={how}
          style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start', cursor, opacity: hovered ? 0.75 : 1 })}>
          <Text style={{ fontFamily: F.bodyMd, fontSize: 15, color: C.wine }}>¿Cómo se calcula?</Text>
          <View style={{ transform: [{ rotate: how ? '180deg' : '0deg' }] }}><Icon name="down" size={18} color={C.wine} /></View>
        </Pressable>
        {how && <View style={{ backgroundColor: C.cream, borderRadius: R.md, padding: 20, marginTop: 8 }}><CataHowBody /></View>}
      </View>
      <CataNote />
    </Card>
  );
}
