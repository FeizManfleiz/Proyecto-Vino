import { useLocalSearchParams } from 'expo-router';
import Lote from '@/screens/Lote';

// /lote?id=<id>: el detalle de un lote, desde Lotes o Parcelas de Mis vinos
export default function LoteRoute() {
  const { id } = useLocalSearchParams();
  return <Lote id={typeof id === 'string' ? id : undefined} />;
}
