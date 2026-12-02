import { NativeTabs } from 'expo-router/native-tabs';
import { C, F } from '@/theme';

// Pestañas del celular (la web no las monta: ver el guard en src/app/_layout.js). Los proveedores (Mis vinos y el
// análisis compartido) están un nivel arriba, en (app)/_layout.js, para que las pantallas que se abren encima de las
// pestañas lean lo mismo.
// Atrás recorre las pestañas visitadas y luego sale; en Android la barra pone sola el área segura de abajo.
export default function AppTabs() {
  return (
    <NativeTabs
      backBehavior="history"
      labelVisibilityMode="labeled"
      backgroundColor={C.ink}
      tintColor={C.sand}
      indicatorColor={C.sand}
      rippleColor="rgba(211,190,145,0.24)"
      iconColor={{ default: C.sage, selected: C.ink }}
      labelStyle={{
        default: { fontFamily: F.bodyMd, fontSize: 12, color: C.sage },
        selected: { fontFamily: F.bodySb, fontSize: 12, color: C.sand },
      }}
    >
      <NativeTabs.Trigger name="analizar">
        <NativeTabs.Trigger.Icon sf="flask" md="science" />
        <NativeTabs.Trigger.Label>Analizar</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="mejorar">
        <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" md="trending_up" />
        <NativeTabs.Trigger.Label>Mejorar</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="mis-vinos">
        <NativeTabs.Trigger.Icon sf="wineglass" md="wine_bar" />
        <NativeTabs.Trigger.Label>Mis vinos</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="guias">
        <NativeTabs.Trigger.Icon sf="doc.text" md="description" />
        <NativeTabs.Trigger.Label>Guías</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="cuenta">
        <NativeTabs.Trigger.Icon sf="person.crop.circle" md="person" />
        <NativeTabs.Trigger.Label>Cuenta</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
