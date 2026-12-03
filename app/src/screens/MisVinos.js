import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { StatChips } from '../analysis-ui';
import { LotesView, ParcelasView } from '../bodega-mobile';
import { ViewSwitch } from '../cata-mobile';
import { Button, Container, IMG, KeyboardAvoid, TabHeader } from '../components';
import { confirm } from '../dialogs';
import { useSharedBodega } from '../lotes';
import { TabScroll } from '../mobile-ui';
import { useReducedMotion } from '../motion';
import { WineList } from '../wines-mobile';
import { useWines, wineLabel } from '../wines';

const VISTAS = [['Vinos', 'vinos'], ['Lotes', 'lotes'], ['Parcelas', 'parcelas']];

// Pestaña Mis vinos (celular): arriba "Vinos | Lotes | Parcelas".
// - Vinos: la lista completa; tocar un vino lo abre en Analizar y su botón de tarjeta, la tarjeta de decisión de ese vino
//   (encima de las pestañas). Borrar (deslizando o con el ícono) siempre pide confirmación; resuelve true si se borró.
// - Lotes y Parcelas: tocar un lote abre su detalle, también encima de las pestañas.
export default function MisVinos() {
  const router = useRouter();
  const { history, remove, best } = useWines();
  const bodega = useSharedBodega();
  const reduced = useReducedMotion();
  const [vista, setVista] = useState('vinos');
  const scroll = useRef(null);
  const y = useRef(0);

  const open = w => router.navigate({ pathname: '/analizar', params: { vino: w.id } });
  const decide = w => router.push({ pathname: '/decision', params: { vino: w.id } });
  const openLote = l => router.push({ pathname: '/lote', params: { id: l.id } });
  const onDelete = async w => {
    const ok = await confirm({ title: 'Borrar vino', message: `¿Borrar "${wineLabel(w)}" de Mis vinos?`, ok: 'Borrar' });
    if (ok) await remove(w.id);
    return ok;
  };
  // Deja el punto `punto(ancho)` de un elemento a `arriba` px del borde de la pantalla; si ya está antes de `hasta`, no se mueve
  const mostrar = (nodo, { y: punto = () => 0, arriba, hasta = arriba }) => nodo?.measureInWindow((_, top, w) => {
    const en = top + punto(w);
    if (en > hasta || en < arriba) scroll.current?.scrollTo({ y: Math.max(0, y.current + en - arriba), animated: !reduced });
  });

  return (
    <KeyboardAvoid>
      <TabScroll scrollRef={scroll} automaticallyAdjustKeyboardInsets onScroll={e => { y.current = e.nativeEvent.contentOffset.y; }} header={
        <TabHeader source={IMG.bottles} kicker="Tu bodega" title="Mis vinos.">
          <StatChips history={history} best={best} />
        </TabHeader>
      }>
        <Container style={{ marginTop: -20 }}>
          <ViewSwitch options={VISTAS} value={vista} onChange={setVista} />
          <View style={{ marginTop: 16 }}>
            {vista === 'vinos' ? (
              <WineList history={history} loteDe={bodega.loteDe} onOpen={open} onDecision={decide} onDelete={onDelete}
                empty="Aún no guardas vinos. En Analizar, usa «Guardar en Mis vinos» para comparar tus cosechas."
                emptyAction={<Button label="Ir a Analizar" icon="flask" style={{ marginTop: 16, alignSelf: 'flex-start' }} onPress={() => router.navigate('/analizar')} />} />
            ) : vista === 'lotes' ? <LotesView bodega={bodega} onLote={openLote} />
              : <ParcelasView bodega={bodega} onLote={openLote} mostrar={mostrar} />}
          </View>
        </Container>
      </TabScroll>
    </KeyboardAvoid>
  );
}
