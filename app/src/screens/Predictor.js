import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useAnalysis, useSaveWine } from '../analysis';
import { AnalysisForm, GuidesCard, HistoryCard, ModelNote, RecsCard, ResultCard, SaveWineSection, StatChips, Tip } from '../analysis-ui';
import { BodegaSection } from '../bodega-web';
import { CataCard, CataResultPanel } from '../cata-ui';
import { DecisionCard, DecisionSummary } from '../decision-ui';
import { Button, Card, Container, Faded, H, Icon, IMG, Logo, NavBar, P } from '../components';
import { markTipSeen, tipSeen } from '../history';
import { useBodega } from '../lotes';
import { LoteActivo } from '../lotes-ui';
import { useReducedMotion } from '../motion';
import { usePdf } from '../pdf';
import { C, F } from '../theme';
import { useWineHistory } from '../wines';

// Dashboard de la web. En el celular el mismo contenido se reparte en pestañas (src/app/(app)/).
// La lógica vive en src/analysis.js y las tarjetas en src/analysis-ui.js, compartidas con las pestañas.
export default function Predictor({ user, onSignOut }) {
  const a = useAnalysis();
  const wines = useWineHistory(user.email);
  const { history, save, update, remove, best } = wines;
  const bodega = useBodega(user.email, wines);
  const s = useSaveWine({ a, history, save, bodega });
  const [pdfBusy, pdf] = usePdf();
  const [showTip, setShowTip] = useState(false);
  const decisionRef = useRef(null);
  const analisisRef = useRef(null);
  const bodegaRef = useRef(null);
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const wide = width >= 900; // laptop: formulario y resultado lado a lado
  const pad = wide ? 32 : 20;

  useEffect(() => {
    tipSeen().then(seen => setShowTip(!seen));
  }, []);
  const closeTip = () => { setShowTip(false); markTipSeen(); };

  // ---------- Tarjetas ----------
  const resultCard = <ResultCard a={a} pad={pad} pdfBusy={pdfBusy} onPdf={pdf} />;
  const recsCard = <RecsCard a={a} wide={wide} pad={pad} pdfBusy={pdfBusy} onPdf={pdf} />;
  const historyCard = <HistoryCard history={history} loteDe={bodega.loteDe} best={best} wide={wide} onOpen={a.openWine} onDelete={w => remove(w.id)} />;
  const decisionCard = (
    <View ref={decisionRef} style={{ width: '100%' }}>
      <DecisionCard a={a} history={history} bodega={bodega} update={update} wide={wide} pad={pad} pdfBusy={pdfBusy} onPdf={pdf} />
    </View>
  );
  // Va a una parte del dashboard (bajo la barra fija) y le pasa el foco para teclado y lector: la tarjeta completa, la
  // bodega o, desde un lote, el análisis
  const irA = ref => {
    const el = ref.current;
    if (!el?.scrollIntoView) return;
    el.style.scrollMarginTop = '88px';
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    el.setAttribute('tabindex', '-1');
    el.style.outline = 'none';
    el.focus({ preventScroll: true });
  };
  const verTarjeta = () => irA(decisionRef);
  const verBodega = () => irA(bodegaRef);
  const guidesCard = <GuidesCard wide={wide} pdfBusy={pdfBusy} onPdf={pdf} />;

  // ---------- Pantalla ----------
  return (
    <ScrollView stickyHeaderIndices={[0]} style={{ backgroundColor: C.cream }} keyboardShouldPersistTaps="handled">
      <NavBar>
        {wide && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 8 }}>
            <Icon name="user" size={16} color={C.sage} />
            <Text style={{ fontFamily: F.bodyMd, color: C.sage, fontSize: 14 }}>{user.name}</Text>
          </View>
        )}
        <Button small kind="outline" tone="white" icon="logout" label="Cerrar sesión" onPress={onSignOut} />
      </NavBar>

      <Faded source={IMG.barrels} color={C.ink} opacity={0.8} style={{ paddingTop: wide ? 48 : 32, paddingBottom: wide ? 72 : 44 }}>
        <Container style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.bodyMd, color: C.sand, fontSize: 15 }}>Hola, {user.name.split(' ')[0]}.</Text>
            <H size={wide ? 56 : 38} color={C.white} style={{ marginTop: 4 }}>Predicción.</H>
            <P size={wide ? 19 : 16} color={C.sage} style={{ marginTop: 8, maxWidth: 620 }}>
              Ajusta el laboratorio o marca la cata y mira el resultado en tiempo real.
            </P>
            <StatChips history={history} best={best} />
            <Button small kind="outline" tone="sand" icon="down" label="Ver bodega" onPress={verBodega} style={{ alignSelf: 'flex-start', marginTop: 16, minHeight: 44 }} />
          </View>
          {wide && <Logo width={240} />}
        </Container>
      </Faded>

      <Container style={{ marginTop: wide ? -32 : -20, paddingBottom: 48, gap: 24 }}>
        {showTip && <Tip onClose={closeTip} />}

        {/* En laptop las dos columnas llegan hasta abajo: así el resultado de la cata puede quedarse fijo arriba */}
        <View ref={analisisRef} style={{ flexDirection: wide ? 'row' : 'column', gap: 24, alignItems: wide ? 'stretch' : 'flex-start' }}>
          {/* Columna izquierda: laboratorio, ficha de cata, guardar los dos (+ tarjeta de decisión y recomendaciones en laptop) */}
          <View style={{ flex: wide ? 7 : undefined, width: wide ? undefined : '100%', gap: 24 }}>
            <LoteActivo s={s} />
            <AnalysisForm a={a} s={s} wide={wide} pad={pad} save={false} />
            <CataCard a={a} wide={wide} pad={pad} pdfBusy={pdfBusy} onPdf={pdf} inlineResult={!wide} />
            <Card style={{ padding: pad }}><SaveWineSection s={s} wide={wide} divider={false} /></Card>
            {wide && decisionCard}
            {wide && recsCard}
          </View>

          {/* Columna derecha: resultado, tarjeta de decisión (en laptop, su resumen), historial, guías y, en laptop, el resultado de la cata */}
          <View style={{ flex: wide ? 5 : undefined, width: wide ? undefined : '100%', gap: 24 }}>
            {resultCard}
            {wide ? <DecisionSummary a={a} history={history} pad={pad} onOpen={verTarjeta} /> : decisionCard}
            {!wide && recsCard}
            {historyCard}
            {guidesCard}
            <ModelNote />
            {wide && <CataResultPanel a={a} pdfBusy={pdfBusy} onPdf={pdf} />}
          </View>
        </View>
      </Container>

      <View ref={bodegaRef}>
        <BodegaSection bodega={bodega} wide={wide} irA={irA} subir={verBodega}
          onOpenWine={w => { a.openWine(w); irA(analisisRef); }}
          onDecision={w => { a.openWine(w); verTarjeta(); }}
          onAnalizar={l => { a.setLoteId(l.id); irA(analisisRef); }} />
      </View>
    </ScrollView>
  );
}
