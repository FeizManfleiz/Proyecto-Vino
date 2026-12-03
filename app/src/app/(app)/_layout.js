import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AnalysisProvider } from '@/analysis';
import { BodegaProvider } from '@/lotes';
import { useSession } from '@/session';
import { C, F } from '@/theme';
import { WinesProvider } from '@/wines';

// La tarjeta de decisión y el detalle de un lote se abren encima de las pestañas con encabezado nativo de marca: Atrás de
// Android y deslizar en iOS
const ENCIMA = {
  headerShown: true, headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false,
  headerStyle: { backgroundColor: C.ink }, headerTintColor: C.sand, headerTitleStyle: { fontFamily: F.bodySb, fontSize: 17, color: C.white },
  contentStyle: { backgroundColor: C.cream },
};

// Celular con sesión: las pestañas, (tabs), dentro de un Stack para poder abrir pantallas encima de ellas (decision, lote).
// Los proveedores van aquí, arriba del Stack, para que las pestañas y lo que se abra encima compartan los mismos datos:
// GestureHandlerRootView: los gestos de Gesture Handler (deslizar filas, arrastrar hojas) sólo funcionan debajo de él.
// WinesProvider: Mis vinos del usuario. BodegaProvider: sus lotes y parcelas. AnalysisProvider: Analizar y Mejorar comparten el mismo análisis.
export default function AppLayout() {
  const { user } = useSession();
  // Al cerrar sesión el guard quita estas pantallas; mientras tanto no se pinta nada que lea `user`
  if (!user) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <WinesProvider email={user.email}>
        <BodegaProvider email={user.email}>
          <AnalysisProvider>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="decision" options={{ ...ENCIMA, title: 'Tarjeta de decisión' }} />
              <Stack.Screen name="lote" options={{ ...ENCIMA, title: 'Lote' }} />
            </Stack>
          </AnalysisProvider>
        </BodegaProvider>
      </WinesProvider>
    </GestureHandlerRootView>
  );
}
