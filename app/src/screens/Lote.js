import { useCallback } from 'react';
import { Platform, ScrollView } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSharedAnalysis } from '../analysis';
import { Button, Card, Container, KeyboardAvoid, P } from '../components';
import { useSharedBodega } from '../lotes';
import { LoteDetalle, useLote } from '../lotes-ui';
import { C } from '../theme';

// Detalle de un lote (celular), encima de las pestañas con su encabezado y Atrás nativos (ver (app)/_layout.js).
// Analizar está debajo, en las pestañas: dismissTo regresa a ellas en lugar de abrir otras encima.
export default function Lote({ id }) {
  const router = useRouter();
  const a = useSharedAnalysis();
  const bodega = useSharedBodega();
  const r = useLote(bodega, id);
  const { bottom } = useSafeAreaInsets();

  // El encabezado es tinta: texto claro en la barra de estado (las pestañas ponen el suyo al volver)
  useFocusEffect(useCallback(() => { StatusBar.setStyle('light', true); }, []));

  return (
    <KeyboardAvoid>
      <ScrollView style={{ flex: 1, backgroundColor: C.cream }} contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 20, paddingBottom: 32 + (Platform.OS === 'android' ? bottom : 0) }}>
        <Container>
          {r ? (
            <LoteDetalle r={r} bodega={bodega} onBorrado={() => router.back()}
              onOpenWine={w => router.dismissTo({ pathname: '/analizar', params: { vino: w.id } })}
              onDecision={w => router.push({ pathname: '/decision', params: { vino: w.id } })}
              onAnalizar={l => { a.setLoteId(l.id); router.dismissTo('/analizar'); }} />
          ) : bodega.listo ? (
            <Card style={{ gap: 16 }}>
              <P size={16}>Este lote ya no está en tu bodega.</P>
              <Button kind="outline" tone="wine" icon="back" label="Volver" onPress={() => router.back()} />
            </Card>
          ) : null}
        </Container>
      </ScrollView>
    </KeyboardAvoid>
  );
}
