import { useCallback, useMemo, useState } from 'react'
import { AvisoDeshacer, Accion, Cabecera, LineaItem, Ticket, Vacio, type Deshacer } from '../../../components/Comanda'
import {
  textoFallo, useAhora, useCampanaAlLlegar, useComandas, usePantallaEncendida, type Comanda, type Estado,
} from '../../../lib/comandas'

/**
 * Pantalla de la COCINA. Solo ve comida, y solo de pedidos que la barra ya tomó:
 *
 *   Entrando     la barra lo mandó. "Empezar" lo pone en el fuego.
 *   En el fuego  "Listo · al pase" avisa a la barra, que se lo da a la persona.
 *
 * Lo más viejo, primero. Las bebidas del pedido no se muestran: no son de acá.
 */

export default function Cocina() {
  usePantallaEncendida()
  const { comandas, cargando, error, enVivo, mover } = useComandas()
  const ahora = useAhora()
  const [aviso, setAviso] = useState<Deshacer | null>(null)
  const cerrarAviso = useCallback(() => setAviso(null), [])

  const { entrando, fuego, salieron } = useMemo(() => {
    const deCocina = comandas.filter((c) => c.lleva_cocina)
    const porTomado = (a: Comanda, b: Comanda) => (a.tomado_at ?? a.creado_at).localeCompare(b.tomado_at ?? b.creado_at)
    return {
      entrando: deCocina.filter((c) => c.estado === 'preparando').sort(porTomado),
      fuego: deCocina.filter((c) => c.estado === 'cocinando').sort(porTomado),
      salieron: deCocina
        .filter((c) => c.estado === 'cocina_lista' || c.estado === 'listo')
        .sort((a, b) => (b.cocina_lista_at ?? '').localeCompare(a.cocina_lista_at ?? ''))
        .slice(0, 6),
    }
  }, [comandas])

  useCampanaAlLlegar(entrando.map((c) => c.id))

  const hacer = async (c: Comanda, hacia: Estado, texto: string) => {
    const desde = c.estado
    const r = await mover(c, hacia)
    if (r !== 'ok') {
      setAviso({ texto: textoFallo(c.numero, r) })
      return
    }
    setAviso({
      texto: `#${c.numero} → ${texto}`,
      accion: async () => {
        const vuelta = await mover({ ...c, estado: hacia }, desde)
        if (vuelta !== 'ok') setAviso({ texto: `No se pudo deshacer: ${textoFallo(c.numero, vuelta)}` })
      },
    })
  }

  const tarjeta = (c: Comanda) => {
    const comida = c.items.filter((i) => i.cocina)
    const otras = c.items.filter((i) => !i.cocina).reduce((n, i) => n + i.cantidad, 0)
    const enFuego = c.estado === 'cocinando'
    return (
      <Ticket key={c.id} c={c} ahora={ahora} desde={c.tomado_at ?? c.creado_at} etiqueta={enFuego ? 'En el fuego' : 'Entrando'} derecha={c.nombre ?? ''}>
        <ul className="space-y-3">
          {comida.map((i) => <LineaItem key={i.id} i={i} grande />)}
        </ul>
        {otras > 0 && (
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-black/45">
            + {otras} {otras === 1 ? 'bebida' : 'bebidas'} de la barra
          </p>
        )}
        {enFuego ? (
          <Accion tono="verde" onClick={() => hacer(c, 'cocina_lista', 'al pase')}>
            Listo · al pase
          </Accion>
        ) : (
          <Accion tono="naranja" onClick={() => hacer(c, 'cocinando', 'en el fuego')}>
            Empezar
          </Accion>
        )}
      </Ticket>
    )
  }

  const columna = (titulo: string, lista: Comanda[], vacio: string) => (
    <section className="space-y-4">
      <h2 className="flex items-baseline justify-between border-b border-white/15 pb-2">
        <span className="text-lg font-black uppercase tracking-tight text-white">{titulo}</span>
        <span className="font-mono text-2xl font-bold tabular-nums text-white/70">{lista.length}</span>
      </h2>
      {lista.length === 0 ? <Vacio>{vacio}</Vacio> : <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">{lista.map(tarjeta)}</div>}
    </section>
  )

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 pb-32 pt-4">
      <Cabecera titulo="Cocina" bajada="La comida de los pedidos que tomó la barra. Lo más viejo, primero." enVivo={enVivo} />
      {error && <p className="rounded-xl border border-red-400/40 bg-red-950/50 px-3 py-2 text-sm text-red-200">{error}</p>}

      {cargando ? (
        <p className="py-16 text-center text-sm text-white/60">Cargando comandas…</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {columna('Entrando', entrando, 'No entró nada todavía.')}
          {columna('En el fuego', fuego, 'Nada en el fuego.')}
        </div>
      )}

      {salieron.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-[0.1em] text-white/50">Salieron al pase</h2>
          <ul className="flex flex-wrap gap-2">
            {salieron.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] py-1.5 pl-3 pr-1.5">
                <span className="font-mono text-lg font-bold tabular-nums text-white">#{c.numero}</span>
                <span className="text-xs text-white/50">{c.estado === 'listo' ? 'avisado' : 'en el pase'}</span>
                {c.estado === 'cocina_lista' && (
                  <button onClick={() => hacer(c, 'cocinando', 'volvió al fuego')} className="rounded-lg border border-white/20 px-2 py-1 text-xs text-white/70">
                    Volver
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <AvisoDeshacer aviso={aviso} onCerrar={cerrarAviso} />
    </div>
  )
}
