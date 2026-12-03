import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Keyboard, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSaveWine, useSharedAnalysis } from '../analysis';
import { BAR_SPACE, LiveScoreBar, MobileAnalysisForm, useAnalysisFlow } from '../analysis-mobile';
import { ModelNote, SaveWineSection, StatChips, Tip } from '../analysis-ui';
import { CATA_YEAR_ACCESSORY, CataHowSheet, CataKeyboardBar, CataScoreBar, ModeSwitch, useResultBar } from '../cata-mobile';
import { CataDetail, CataFields, CataNote, CataSummary } from '../cata-ui';
import { Button, Card, Container, IMG, KeyboardAvoid, P, TabHeader } from '../components';
import { markTipSeen, tipSeen } from '../history';
import { useSharedBodega } from '../lotes';
import { LoteActivo } from '../lotes-ui';
import { TabScroll } from '../mobile-ui';
import { usePdf } from '../pdf';
import { ImproveLink, ResultDetail, ResultSummary } from '../result-mobile';
import { useSession } from '../session';
import { C } from '../theme';
import { useWines } from '../wines';

// El mismo en los dos modos: si cambiara de largo, el selector se movería bajo el dedo al tocarlo
const SUBTITLE = 'Ajusta el laboratorio o marca la cata y mira el resultado en tiempo real.';

// Qué dice "Guardar en Mis vinos" en Cata: sin descriptores no hay qué guardar; con el laboratorio inválido, dónde se
// corrige (está en la otra pestaña)
const cataNote = (a, s) => (!a.cata.r ? 'Marca al menos un descriptor para guardar la cata.'
  : !a.live.r ? 'Para guardar, corrige en Laboratorio los valores marcados en rojo.' : s.note);

// Pestaña Analizar (celular): arriba "Laboratorio | Cata".
// - Laboratorio: el formulario por secciones, el resultado (resumen + detalle) y un acceso a Mejorar, con la calificación
//   en vivo en una barra encima de las pestañas. El análisis es el mismo que lee Mejorar.
// - Cata: la ficha (variedad y 6 secciones), su resultado y su barra. Su estado vive en el mismo análisis compartido,
//   así no se pierde al cambiar de pestaña.
// Los dos modos quedan montados (el otro con display: none) para no perder secciones abiertas ni el teclado de iOS.
// `wineId` llega desde Mis vinos para cargar un vino guardado; `showResult`, desde "Ver en Analizar" de Mejorar.
export default function Analizar({ wineId, onWineOpened, showResult, onResultShown }) {
  const router = useRouter();
  const { user } = useSession();
  const { history, save, best } = useWines();
  const a = useSharedAnalysis();
  const s = useSaveWine({ a, history, save, bodega: useSharedBodega() });
  const [pdfBusy, pdf] = usePdf();
  const [showTip, setShowTip] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const scroll = useRef(null);
  const flow = useAnalysisFlow({ a, scroll });
  const bar = useResultBar();
  const pendingResult = useRef(false); // bajar al resultado del laboratorio en cuanto vuelva a medirse
  const { width } = useWindowDimensions();
  const wide = width >= 900; // tableta
  const pad = wide ? 32 : 20;
  const lab = a.mode === 'lab';

  useEffect(() => {
    tipSeen().then(seen => setShowTip(!seen));
  }, []);
  const closeTip = () => { setShowTip(false); markTipSeen(); };

  // Carga el vino (laboratorio y cata) y regresa arriba para ver su resultado. Un vino sin laboratorio abre en Cata.
  const openWine = useEffectEvent(w => {
    a.openWine(w);
    scroll.current?.scrollTo({ y: 0, animated: false });
    onWineOpened();
  });
  useEffect(() => {
    const w = wineId && history.find(h => h.id === wineId);
    if (w) openWine(w);
  }, [wineId, history]);

  // Después de "Aplicar al formulario" en Mejorar: baja al resultado nuevo (si estaba en Cata, primero vuelve a Laboratorio)
  const revealResult = useEffectEvent(() => {
    if (lab) flow.scrollToResult();
    else { pendingResult.current = true; a.setMode('lab'); }
    onResultShown();
  });
  useEffect(() => {
    if (showResult) revealResult();
  }, [showResult]);
  // Con al menos una fuente (laboratorio válido o cata), la tarjeta de decisión se abre encima de las pestañas
  const decision = a.live.r || a.cata.r ? (
    <Button kind="outline" tone="wine" icon="decision" label="Ver tarjeta de decisión" onPress={() => router.push('/decision')} />
  ) : null;

  const onLabResultLayout = e => {
    flow.onResultLayout(e);
    if (pendingResult.current && e.nativeEvent.layout.height) { pendingResult.current = false; flow.scrollToResult(); }
  };

  return (
    <KeyboardAvoid>
    <View style={{ flex: 1 }}>
      <TabScroll scrollRef={scroll} automaticallyAdjustKeyboardInsets bottomExtra={BAR_SPACE}
        onScroll={e => { flow.onScroll(e); bar.onScroll(e); }} onLayout={e => { flow.onViewLayout(e); bar.onViewLayout(e); }} header={
        <TabHeader source={IMG.barrels} kicker={`Hola, ${user.name.split(' ')[0]}.`} title="Predicción.">
          <P size={16} color={C.sage} style={{ marginTop: 8 }}>{SUBTITLE}</P>
          <StatChips history={history} best={best} />
        </TabHeader>
      }>
        <Container style={{ marginTop: -20, gap: 12 }}>
          <ModeSwitch value={a.mode} onChange={a.setMode} cataCount={a.cata.marcados.size} />
          <LoteActivo s={s} />
        </Container>

        <Container onLayout={flow.onBodyLayout} style={{ marginTop: 24, gap: 24, display: lab ? 'flex' : 'none' }}>
          {showTip ? <Tip onClose={closeTip} /> : null}
          <MobileAnalysisForm a={a} s={s} pad={pad} flow={flow} />
          <View onLayout={onLabResultLayout} style={{ gap: 12 }}>
            <ResultSummary a={a} onFix={flow.goToFirstIssue} />
            <ResultDetail a={a} pdfBusy={pdfBusy} onPdf={pdf} />
          </View>
          <ImproveLink a={a} onPress={() => router.navigate('/mejorar')} />
          {decision}
          <ModelNote />
        </Container>

        <Container onLayout={bar.onBodyLayout} style={{ marginTop: 24, gap: 24, display: lab ? 'none' : 'flex' }}>
          <Card style={{ padding: pad }}>
            <CataFields a={a} />
            <SaveWineSection s={s} wide={false} onSave={() => s.onSave({ requireCata: true })} note={cataNote(a, s)}
              nameProps={{ ...flow.fieldProps('cataName'), returnKeyType: 'next', returnKeyLabel: 'Siguiente', submitBehavior: 'submit', onSubmitEditing: () => flow.focusKey('cataYear') }}
              yearProps={{ ...flow.fieldProps('cataYear'), returnKeyType: 'done', returnKeyLabel: 'Listo', inputAccessoryViewID: CATA_YEAR_ACCESSORY }} />
            {/* Después del campo Año, que ya está montado: así su barra lo encuentra */}
            <CataKeyboardBar r={a.cata.r} onDone={() => { Keyboard.dismiss(); s.onSave({ requireCata: true }); }} />
          </Card>
          <View onLayout={bar.onResultLayout} style={{ gap: 12 }}>
            <CataSummary r={a.cata.r} />
            <CataDetail a={a} pdfBusy={pdfBusy} onPdf={pdf} onHow={() => setHowOpen(true)} />
          </View>
          {decision}
          <CataNote />
        </Container>
      </TabScroll>
      {lab
        ? <LiveScoreBar a={a} flow={flow} />
        : <CataScoreBar r={a.cata.r} bar={bar} keyboard={flow.keyboard} onPress={() => bar.scrollToResult(scroll)} />}
      <CataHowSheet visible={howOpen} onClose={() => setHowOpen(false)} />
    </View>
    </KeyboardAvoid>
  );
}
