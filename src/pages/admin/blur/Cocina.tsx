import { useCallback, useMemo, useState } from 'react'
import { AvisoDeshacer, Accion, Cabecera, LineaItem, Ticket, Vacio, type Deshacer } from '../../../components/Comanda'
import {
  textoFallo, useAhora, useCampanaAlLlegar, useComandas, usePantallaEncendida, useTablero, type Comanda, type Estado,
} from '../../../lib/comandas'

/**
 * Pantalla de la COCINA. Solo ve comida, y solo de pedidos que la barra ya tomó.
 *
 * Es un tablero fijo, sin scroll: en medio del servicio nadie scrollea. Las
 * comandas van en una fila, de la más vieja (izquierda) a la más nueva; el
 * color de la franja dice en qué está:
 *
 *   Entrando     la barra la mandó. "Empezar" la pone en el fuego.
 *   En el fuego  "Listo · al pase" avisa a la barra, que llama a la persona.
 *
 * Si hay más de las que entran a lo ancho, las nuevas esperan contadas en la
 * franja de abajo y van apareciendo a medida que salen las otras.
 * Las bebidas no pasan por la cocina: no se muestran.
 */

/** Ancho mínimo de una comanda: se lee de lejos en una notebook. */
const ANCHO_TICKET = 250
const SEPARACION = 12

export default function Cocina() {
  usePantallaEncendida()
  const { comandas, cargando, error, enVivo, mover } = useComandas()
  const ahora = useAhora()
  const [aviso, setAviso] = useState<Deshacer | null>(null)
  const cerrarAviso = useCallback(() => setAviso(null), [])
  const [tableroRef, tablero] = useTablero()

  const { abiertas, salieron } = useMemo(() => {
    const deCocina = comandas.filter((c) => c.lleva_cocina)
    const porTomado = (a: Comanda, b: Comanda) => (a.tomado_at ?? a.creado_at).localeCompare(b.tomado_at ?? b.creado_at)
    return {
      abiertas: deCocina.filter((c) => c.estado === 'preparando' || c.estado === 'cocinando').sort(porTomado),
      salieron: deCocina
        .filter((c) => c.estado === 'cocina_lista' || c.estado === 'listo')
        .sort((a, b) => (b.cocina_lista_at ?? '').localeCompare(a.cocina_lista_at ?? ''))
        .slice(0, 6),
    }
  }, [comandas])

  const entrando = abiertas.filter((c) => c.estado === 'preparando')
  useCampanaAlLlegar(entrando.map((c) => c.id))

  const lugares = Math.max(1, Math.floor((tablero.ancho + SEPARACION) / (ANCHO_TICKET + SEPARACION)))
  const visibles = abiertas.slice(0, lugares)
  const enEspera = abiertas.slice(lugares)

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
    const enFuego = c.estado === 'cocinando'
    return (
      <Ticket key={c.id} c={c} ahora={ahora} desde={c.tomado_at ?? c.creado_at} etiqueta={enFuego ? 'En el fuego' : 'Entrando'} derecha={c.nombre ?? ''} lleno>
        {/* Con muchos platos la letra baja un poco para que entren todos. */}
        <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          {comida.map((i) => <LineaItem key={i.id} i={i} grande={comida.length <= 5} />)}
        </ul>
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

  const enFuego = abiertas.length - entrando.length

  return (
    <div className="flex w-full flex-col gap-3 px-4 pt-3">
      <Cabecera titulo="Cocina" bajada="Lo más viejo a la izquierda." enVivo={enVivo}>
        <p className="font-mono text-sm font-bold uppercase tracking-[0.1em] text-white/70">
          {entrando.length} entrando · {enFuego} en el fuego
        </p>
      </Cabecera>
      {error && <p className="rounded-xl border border-red-400/40 bg-red-950/50 px-3 py-2 text-sm text-red-200">{error}</p>}

      <div ref={tableroRef} style={tablero.alto ? { height: tablero.alto } : undefined} className="flex min-h-0 flex-col gap-3">
        <div className="min-h-0 flex-1">
          {cargando ? (
            <p className="py-16 text-center text-sm text-white/60">Cargando comandas…</p>
          ) : visibles.length === 0 ? (
            <Vacio>No hay comida para hacer. Cuando la barra mande una comanda, suena y aparece acá.</Vacio>
          ) : (
            <div className="grid h-full gap-3" style={{ gridTemplateColumns: `repeat(${lugares}, minmax(0, 1fr))` }}>
              {visibles.map(tarjeta)}
            </div>
          )}
        </div>

        {/* Franja de abajo: lo que espera lugar y lo que ya salió. Una sola línea. */}
        {(enEspera.length > 0 || salieron.length > 0) && (
          <div className="flex shrink-0 items-center gap-4 overflow-hidden rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2">
            {enEspera.length > 0 && (
              <p className="flex shrink-0 items-center gap-2">
                <span className="bg-[#f65200] px-2 py-1 font-mono text-sm font-bold uppercase text-black">+{enEspera.length} en espera</span>
                <span className="font-mono text-lg font-bold tabular-nums text-white">{enEspera.map((c) => `#${c.numero}`).join('  ')}</span>
              </p>
            )}
            {salieron.length > 0 && (
              <ul className="ml-auto flex min-w-0 items-center gap-2 overflow-hidden">
                <li className="shrink-0 text-xs font-bold uppercase tracking-[0.1em] text-white/50">Salieron</li>
                {salieron.map((c) => (
                  <li key={c.id} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 py-1 pl-2 pr-1">
                    <span className="font-mono font-bold tabular-nums text-white">#{c.numero}</span>
                    {c.estado === 'cocina_lista' ? (
                      <button onClick={() => hacer(c, 'cocinando', 'volvió al fuego')} className="rounded-md border border-white/20 px-1.5 py-0.5 text-xs text-white/70">
                        Volver
                      </button>
                    ) : (
                      <span className="pr-1 text-xs text-white/50">avisado</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <AvisoDeshacer aviso={aviso} onCerrar={cerrarAviso} />
    </div>
  )
}
