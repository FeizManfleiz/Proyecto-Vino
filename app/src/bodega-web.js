// Sección "Bodega." del dashboard web: los lotes con su detalle al lado, y las parcelas con su mapa. Las piezas son las de
// lotes-ui.js y parcelas-ui.js, las mismas del celular.
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Container, H, P, Segmented, TextLink } from './components';
import { Entrada, useEnVista } from './lotes-motion';
import { CargarEjemplos, cuenta, EjemplosAviso, LoteCard, LoteDetalle, NuevoLote, Titulo, useLotes } from './lotes-ui';
import { destinoParcela, MapaParcelas, ParcelaCard, useParcelas } from './parcelas-ui';
import { C, F, R } from './theme';

const VISTAS = [['Lotes', 'lotes'], ['Parcelas', 'parcelas']];

// `onOpenWine`, `onDecision` y `onAnalizar` llevan arriba, al análisis. `irA(ref)` baja o sube hasta una parte del dashboard;
// `subir()`, al inicio de la sección: se usa al cambiar de lote en una ventana angosta.
export function BodegaSection({ bodega, wide, irA, subir, ...acciones }) {
  const [vista, setVista] = useState('lotes');
  const [loteId, setLoteId] = useState(null);
  const abrirLote = l => { setLoteId(l?.id ?? null); setVista('lotes'); if (!wide) subir(); };
  return (
    <View style={{ backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line, paddingTop: wide ? 64 : 40, paddingBottom: wide ? 80 : 48 }}>
      <Container style={{ gap: 24 }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'flex-end' : 'flex-start', justifyContent: 'space-between', gap: 20 }}>
          <View style={{ flexShrink: 1 }}>
            <H size={wide ? 48 : 34}>Bodega.</H>
            <P size={wide ? 17 : 15} color={C.muted} style={{ marginTop: 6, maxWidth: 560 }}>
              Cada lote con su fermentación, su evolución y su decisión, y cómo va cada parcela.
            </P>
          </View>
          <Segmented minHeight={48} label="Ver" options={VISTAS} value={vista} onChange={setVista} />
        </View>
        {!bodega.listo ? null : (
          <>
            {bodega.hayEjemplos ? <EjemplosAviso bodega={bodega} /> : null}
            {vista === 'lotes'
              ? <Lotes bodega={bodega} wide={wide} irA={irA} loteId={loteId} onLote={abrirLote} acciones={acciones} />
              : <Parcelas bodega={bodega} wide={wide} irA={irA} onLote={l => { abrirLote(l); subir(); }} />}
          </>
        )}
      </Container>
    </View>
  );
}

// Laptop: la lista a la izquierda, fija mientras se recorre el detalle. Ventana angosta: la lista o el detalle.
function Lotes({ bodega, wide, irA, loteId, onLote, acciones }) {
  const [nuevo, setNuevo] = useState(false);
  const detalleRef = useRef(null);
  const { ref, visto } = useEnVista(0.02);
  // Si el detalle ya se recorrió, el lote nuevo se abre desde su inicio
  const alInicio = () => { if (detalleRef.current?.getBoundingClientRect().top < 80) irA(detalleRef); };
  const elegir = l => { onLote(l); if (wide) alInicio(); };
  const rs = useLotes(bodega);
  const r = rs.find(x => x.lote.id === loteId) ?? (wide ? rs[0] : null);
  const crear = (
    <Card style={{ padding: 20 }}>
      <NuevoLote bodega={bodega} onCreado={l => { setNuevo(false); onLote(l); }} onCancel={() => setNuevo(false)} />
    </Card>
  );
  if (!rs.length) {
    return nuevo ? <View style={{ maxWidth: 560 }}>{crear}</View> : (
      <Card style={{ padding: wide ? 32 : 20, gap: 16, backgroundColor: C.cream }}>
        <P size={16} style={{ maxWidth: 640 }}>Un lote reúne la fermentación, los análisis y las catas de un mismo vino, con su código de trazabilidad. Crea el primero o carga tres de ejemplo para ver cómo funciona.</P>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Button icon="plus" label="Crear un lote" onPress={() => setNuevo(true)} />
          <CargarEjemplos bodega={bodega} />
        </View>
      </Card>
    );
  }
  const lista = (
    <View ref={ref} style={{ gap: 16 }}>
      {nuevo ? crear : <Button kind="outline" icon="plus" label="Crear un lote" onPress={() => setNuevo(true)} />}
      {rs.map((x, i) => <Entrada key={x.lote.id} clave={x.lote.id} i={i} ver={visto}><LoteCard r={x} selected={wide && x === r} onPress={elegir} /></Entrada>)}
      {bodega.hayEjemplos ? null : <CargarEjemplos bodega={bodega} />}
    </View>
  );
  const detalle = r ? <LoteDetalle key={r.lote.id} r={r} bodega={bodega} onBorrado={() => onLote(null)} onEmbotellado={alInicio} {...acciones} /> : null;
  if (!wide) {
    return detalle ? <View ref={detalleRef}><TextLink back label="Todos los lotes" onPress={() => onLote(null)} />{detalle}</View> : lista;
  }
  return (
    <View style={{ flexDirection: 'row', gap: 24 }}>
      <View style={{ flex: 5 }}>
        <View style={{ position: 'sticky', top: 88, maxHeight: 'calc(100vh - 88px)', overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: `${C.line} transparent`, paddingVertical: 8, paddingRight: 8, marginTop: -8 }}>{lista}</View>
      </View>
      <View ref={detalleRef} style={{ flex: 8 }}>{detalle}</View>
    </View>
  );
}

// El mapa y la parcela elegida al lado, y las seis para compararlas
function Parcelas({ bodega, wide, irA, onLote }) {
  const resumenes = useParcelas(bodega);
  const arriba = useRef(null);
  const [sel, setSel] = useState('P1');
  const [editando, setEditando] = useState(null);
  const r = resumenes.find(x => x.parcela.id === sel);
  const elegir = id => { setSel(id); setEditando(null); };
  return (
    <View style={{ gap: 24 }}>
      <View ref={arriba} style={{ flexDirection: wide ? 'row' : 'column', gap: 24, alignItems: wide ? 'flex-start' : 'stretch' }}>
        <Card style={{ flex: wide ? 5 : undefined, padding: wide ? 28 : 16, gap: 12 }}>
          <View style={{ gap: 4 }}>
            <Titulo>Mapa de parcelas</Titulo>
            <P size={14} color={C.muted}>Elige una parcela para ver su resumen.</P>
          </View>
          <MapaParcelas resumenes={resumenes} seleccion={sel} onSelect={elegir} />
        </Card>
        <View style={{ flex: wide ? 6 : undefined }} accessibilityLiveRegion="polite">
          <Entrada key={sel}><ParcelaCard r={r} bodega={bodega} onLote={onLote} editando={editando === sel} onEditar={setEditando} /></Entrada>
        </View>
      </View>
      <Comparar resumenes={resumenes} sel={sel} onSelect={id => { elegir(id); irA(arriba); }} wide={wide} />
    </View>
  );
}

const COLS = [['Parcela', 1], ['Lotes', 1.3], ['% premium promedio', 1.6], ['Destino recomendado', 2], ['Decisiones', 1.4], ['Clase de suelo', 1.6]];
function Comparar({ resumenes, sel, onSelect, wide }) {
  const celda = (i, texto, fuerte) => (
    <Text key={i} style={{ flex: COLS[i][1], fontFamily: fuerte ? F.bodySb : F.body, fontSize: 15, lineHeight: 21, color: texto === '—' ? C.muted : C.ink, fontVariant: ['tabular-nums'] }}>{texto}</Text>
  );
  return (
    <Card style={{ padding: wide ? 28 : 16, gap: 4 }}>
      <View style={{ marginBottom: 8 }}><Titulo>Comparar parcelas</Titulo></View>
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 12, paddingBottom: 8 }}>
          {COLS.map(([t, f]) => <Text key={t} style={{ flex: f, fontFamily: F.bodySb, fontSize: 13, lineHeight: 18, color: C.muted }}>{t}</Text>)}
        </View>
      ) : null}
      {resumenes.map(r => {
        const { id, clase_suelo: suelo } = r.parcela;
        const on = id === sel;
        const ej = r.ejemplo ? ' (ejemplo)' : '';
        const premium = r.premium == null ? '—' : `${r.premium} %${ej}`;
        const destino = destinoParcela(r) ?? '—';
        const decididos = r.n ? `${r.decididos} de ${r.n}` : '—';
        return (
          <Pressable key={id} onPress={() => onSelect(id)} accessibilityRole="button" accessibilityState={{ selected: on }} aria-pressed={on}
            accessibilityLabel={`${id}: ${r.n ? cuenta(r.n, 'lote', 'lotes') : 'sin lotes'}${ej}, premium promedio ${premium === '—' ? 'sin datos' : premium}, destino ${destino === '—' ? 'sin datos' : destino}, clase de suelo ${suelo ?? 'pendiente'}`}
            style={({ hovered }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 12, paddingVertical: 10, borderRadius: R.sm, cursor: 'pointer',
              backgroundColor: on || hovered ? C.cream : 'transparent',
            })}>
            <Text style={{ flex: wide ? COLS[0][1] : undefined, width: wide ? undefined : 40, fontFamily: F.display, fontSize: 20, lineHeight: 26, color: C.wine }}>{id}</Text>
            {wide ? [celda(1, r.n ? `${r.n}${ej}` : '—'), celda(2, premium, true), celda(3, destino), celda(4, decididos), celda(5, suelo ?? 'Pendiente')] : (
              <Text style={{ flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 20, color: r.n ? C.ink : C.muted }}>
                {r.n ? `${cuenta(r.n, 'lote', 'lotes')}${r.premium != null ? `, ${premium} premium` : ej}${destino !== '—' ? `, ${destino}` : ''}` : 'Sin lotes'}
              </Text>
            )}
          </Pressable>
        );
      })}
    </Card>
  );
}
