import { useLocalSearchParams } from 'expo-router';
import Decision from '@/screens/Decision';

// /decision: la tarjeta del análisis de Analizar. /decision?vino=<id>: la de un vino de Mis vinos.
export default function DecisionRoute() {
  const { vino } = useLocalSearchParams();
  return <Decision wineId={typeof vino === 'string' ? vino : undefined} />;
}
