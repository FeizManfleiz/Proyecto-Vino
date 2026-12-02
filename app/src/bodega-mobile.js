// Vistas Lotes y Parcelas de la pestaña Mis vinos (sólo celular). Las piezas son las de lotes-ui.js y parcelas-ui.js, las
// mismas de la web.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Kicker, P } from './components';
import { centro, DEFINICION_PROVISIONAL, MAPA, PARCELAS } from './lotes-core';
import { CargarEjemplos, EjemplosAviso, LoteCard, NuevoLote, useDespliegue, useLotes } from './lotes-ui';
import { Entrada } from './lotes-motion';
import { MapaParcelas, ParcelaCard, ParcelaResumen, useParcelas } from './parcelas-ui';
import { Sheet } from './sheet';

export function LotesView({ bodega, onLote }) {
  const [nuevo, setNuevo] = useState(false);
  const animar = useDespliegue();
  const rs = useLotes(bodega);
  const abrir = v => { animar(); setNuevo(v); };
  if (!bodega.listo) return null;
  return (
    <View style={{ gap: 16 }}>
      {nuevo ? (
        <Card style={{ padding: 20 }}>
          <NuevoLote bodega={bodega} onCreado={l => { setNuevo(false); onLote(l); }} onCancel={() => abrir(false)} />
        </Card>
      ) : rs.length ? <Button icon="plus" label="Crear un lote" onPress={() => abrir(true)} /> : (
        <Card style={{ padding: 20, gap: 16 }}>
          <View>
            <Kicker>LOTES</Kicker>
            <P size={15}>Un lote reúne la fermentación, los análisis y las catas de un mismo vino, con su código de trazabilidad.</P>
          </View>
          <Button icon="plus" label="Crear un lote" onPress={() => abrir(true)} />
          <CargarEjemplos bodega={bodega} />
        </Card>
      )}
      {bodega.hayEjemplos ? <EjemplosAviso bodega={bodega} /> : null}
      {rs.map((r, i) => <Entrada key={r.lote.id} clave={r.lote.id} i={i}><LoteCard r={r} onPress={onLote} /></Entrada>)}
      {rs.length && !bodega.hayEjemplos ? <CargarEjemplos bodega={bodega} /> : null}
    </View>
  );
}

// El mapa arriba: tocar una parcela sube su resumen. Abajo, la tarjeta de cada una.
// `mostrar(nodo, opciones)`: la pantalla se desplaza para que se vea la parcela elegida arriba de la hoja, o la tarjeta donde
// se edita la clase de suelo.
export function ParcelasView({ bodega, onLote, mostrar }) {
  const resumenes = useParcelas(bodega);
  const [sel, setSel] = useState(null);
  const [visible, setVisible] = useState(false);
  const [editando, setEditando] = useState(null);
  const [pendiente, setPendiente] = useState(null); // la que se va a editar cuando la hoja termine de bajar
  const tarjetas = useRef({});
  const r = resumenes.find(x => x.parcela.id === sel);
  const mapa = useRef(null);
  const ver = useEffectEvent(id => mostrar(tarjetas.current[id], { arriba: 90 }));
  const elegir = id => {
    setSel(id);
    setVisible(true);
    mostrar(mapa.current, { y: w => centro(PARCELAS.find(p => p.id === id).contorno)[1] * (w / MAPA.ancho), arriba: 170, hasta: 230 });
  };

  useEffect(() => {
    if (!pendiente) return;
    const t = setTimeout(() => { ver(pendiente); setEditando(pendiente); setPendiente(null); }, 260);
    return () => clearTimeout(t);
  }, [pendiente]);

  if (!bodega.listo) return null;
  const cerrar = () => setVisible(false);
  return (
    <View style={{ gap: 16 }}>
      {bodega.hayEjemplos ? <EjemplosAviso bodega={bodega} /> : null}
      <Card style={{ padding: 16, gap: 12 }}>
        <View>
          <Kicker style={{ marginBottom: 4 }}>MAPA DE PARCELAS</Kicker>
          <P size={14}>Toca una parcela para ver su resumen.</P>
        </View>
        <View ref={mapa} collapsable={false}>
          <MapaParcelas resumenes={resumenes} seleccion={visible ? sel : null} onSelect={elegir} />
        </View>
        <P size={13}>{DEFINICION_PROVISIONAL}</P>
      </Card>
      {resumenes.map((x, i) => (
        <View key={x.parcela.id} ref={n => { tarjetas.current[x.parcela.id] = n; }} collapsable={false}>
          <Entrada clave={x.parcela.id} i={i + 1}>
            <ParcelaCard r={x} bodega={bodega} onLote={onLote} editando={editando === x.parcela.id} onEditar={setEditando} />
          </Entrada>
        </View>
      ))}
      <Sheet visible={visible} onClose={cerrar} title={r ? `Parcela ${r.parcela.id}` : ''}>
        {r ? <ParcelaResumen r={r} onLote={l => { cerrar(); onLote(l); }} onEditar={id => { cerrar(); setPendiente(id); }} /> : null}
      </Sheet>
    </View>
  );
}
