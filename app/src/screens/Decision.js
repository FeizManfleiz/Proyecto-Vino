import { useCallback, useRef } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { decisionActual, decisionDeVino, labExample, useSharedAnalysis } from '../analysis';
import { Button, Card, Container, KeyboardAvoid, P } from '../components';
import { DecisionDetail, DecisionHero, DecisionOrigin, DecisionPdfButton, RegistrarDecision } from '../decision-ui';
import { useSharedBodega } from '../lotes';
import { useReducedMotion } from '../motion';
import { usePdf } from '../pdf';
import { C } from '../theme';
import { useWines, wineLabel } from '../wines';

// Tarjeta de decisión (celular), encima de las pestañas con su encabezado y Atrás nativos (ver (app)/_layout.js).
// - Desde Mis vinos llega `wineId`: la tarjeta de ese vino, recalculada con lo que tiene guardado.
// - Desde Analizar, sin `wineId`: la del análisis en pantalla. Si es un vino guardado sin cambios, la decisión se
//   registra en él; si no, la tarjeta pide guardarlo primero.
export default function Decision({ wineId }) {
  const router = useRouter();
  const a = useSharedAnalysis();
  const { history, update } = useWines();
  const [pdfBusy, pdf] = usePdf();
  const reduced = useReducedMotion();
  const scroll = useRef(null);
  const { bottom } = useSafeAreaInsets();

  // El encabezado es tinta: texto claro en la barra de estado (las pestañas ponen el suyo al volver)
  useFocusEffect(useCallback(() => { StatusBar.setStyle('light', true); }, []));

  const id = wineId ?? a.openedId;
  const wine = (id && history.find(w => w.id === id)) || null;
  const d = wineId ? (wine ? decisionDeVino(wine) : null) : decisionActual(a);
  const vino = wine ? wineLabel(wine) : 'Análisis sin guardar';
  const { lotes, loteDe } = useSharedBodega();
  const lote = wine ? loteDe(wine) : lotes.find(l => l.id === a.loteId);
  const labEjemplo = !wineId && d?.fuentes.lab && labExample(a) ? a.base.name : null;

  const body = wineId && !wine ? (
    <Card style={{ gap: 16 }}>
      <P size={16}>Este vino ya no está en Mis vinos.</P>
      <Button kind="outline" tone="wine" icon="back" label="Volver" onPress={() => router.back()} />
    </Card>
  ) : !d ? (
    <Card style={{ gap: 16 }}>
      <P size={16}>Para ver la tarjeta, corrige en Analizar los valores marcados en rojo o marca la cata.</P>
      <Button kind="outline" tone="wine" icon="back" label="Volver a Analizar" onPress={() => router.back()} />
    </Card>
  ) : (
    <>
      <DecisionHero d={d} vino={vino} lote={lote} ejemplo={wine?.ejemplo} />
      <Card style={{ padding: 20 }}>
        <DecisionDetail d={d} labEjemplo={labEjemplo} />
      </Card>
      <Card style={{ padding: 20 }}>
        <RegistrarDecision key={`${wine?.id}-${d.destino.id}`} d={d} wine={wine} update={update}
          hint="Guarda el vino en Mis vinos para registrar tu decisión: así queda junto a su análisis y su cata."
          noWine={<Button kind="outline" tone="wine" icon="back" label="Volver y guardarlo" onPress={() => router.back()} />}
          notaProps={{ onFocus: () => setTimeout(() => scroll.current?.scrollToEnd({ animated: !reduced }), 300) }} />
      </Card>
      <DecisionPdfButton d={d} vino={vino} lote={lote} ejemplo={wine?.ejemplo} labEjemplo={labEjemplo} decision={wine?.decision} pdfBusy={pdfBusy} onPdf={pdf} />
      <DecisionOrigin />
    </>
  );

  return (
    <KeyboardAvoid>
      <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: C.cream }} contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 20, paddingBottom: 32 + (Platform.OS === 'android' ? bottom : 0) }}>
        <Container>
          <View style={{ gap: 16 }}>{body}</View>
        </Container>
      </ScrollView>
    </KeyboardAvoid>
  );
}
