import { useCallback, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import NuevaComanda from '../../../components/NuevaComanda'
import EditarComanda from '../../../components/EditarComanda'
import { AvisoDeshacer, Cabecera, Vacio, type Deshacer } from '../../../components/Comanda'
import { textoFallo, useComandas, usePantallaEncendida, useTablero, type Comanda } from '../../../lib/comandas'

/**
 * Pantalla de la CAJA. La persona pide y paga en la caja; la caja carga la
 * comanda ("+ Nueva comanda") y la comida va directo a la cocina.
 *
 * La caja no sigue el proceso: de avisar en la TV de Retirar y de entregar se
 * encarga la cocina. Acá solo queda el registro de lo que se cargó en la
 * noche (lo último arriba), para consultar, corregir número/nombre o anular.
 */

const pesos = (n: number) => '$' + n.toLocaleString('es-AR')
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

export default function Comandas() {
  usePantallaEncendida()
  const { comandas, cargando, error, enVivo, mover, recargar } = useComandas()
  const [nueva, setNueva] = useState(false)
  const [aviso, setAviso] = useState<Deshacer | null>(null)
  const [editando, setEditando] = useState<Comanda | null>(null)
  const cerrarAviso = useCallback(() => setAviso(null), [])
  const [tableroRef, tablero] = useTablero()

  // Solo comandas con comida: las de antes que eran solo bebida no son de este canal.
  const registro = useMemo(
    () => comandas.filter((c) => c.lleva_cocina).sort((a, b) => b.creado_at.localeCompare(a.creado_at)),
    [comandas],
  )
  const validas = registro.filter((c) => c.estado !== 'cancelado')
  const recaudado = validas.reduce((t, c) => t + c.total, 0)

  const anular = async (c: Comanda) => {
    if (!window.confirm(`¿Anular la comanda #${c.numero}? Se saca de la cocina.`)) return
    const desde = c.estado
    const r = await mover(c, 'cancelado')
    if (r !== 'ok') {
      setAviso({ texto: textoFallo(c.numero, r) })
      return
    }
    setAviso({
      texto: `#${c.numero} anulada`,
      accion: async () => {
        const vuelta = await mover({ ...c, estado: 'cancelado' }, desde)
        if (vuelta !== 'ok') setAviso({ texto: `No se pudo deshacer: ${textoFallo(c.numero, vuelta)}` })
      },
    })
  }

  const platos = (c: Comanda) =>
    c.items.filter((i) => i.cocina).map((i) => `${i.cantidad} ${i.nombre}`).join(' · ')

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 pt-3">
      <Cabecera titulo="Caja" bajada="Cobrá, cargá la comanda y la comida va a la cocina." enVivo={enVivo}>
        <button onClick={() => setNueva(true)} className="hidden items-center gap-2 bg-[#f65200] px-4 py-2.5 font-bold uppercase text-black md:flex">
          <Plus size={20} aria-hidden /> Nueva comanda
        </button>
      </Cabecera>
      {error && <p className="rounded-xl border border-red-400/40 bg-red-950/50 px-3 py-2 text-sm text-red-200">{error}</p>}

      {/* Teléfono: cargar es lo único que se hace en el apuro, arriba y grande. */}
      <button onClick={() => setNueva(true)} className="flex min-h-14 items-center justify-center gap-2 bg-[#f65200] text-lg font-bold uppercase text-black md:hidden">
        <Plus size={22} aria-hidden /> Nueva comanda
      </button>

      <section ref={tableroRef} style={tablero.alto ? { height: tablero.alto } : undefined} className="flex min-h-0 flex-col">
        <h2 className="flex h-10 shrink-0 items-center justify-between border-b border-white/15">
          <span className="text-lg font-black uppercase tracking-tight text-white">Registro de la noche</span>
          <span className="font-mono text-sm font-bold tabular-nums text-white/70">
            {validas.length} {validas.length === 1 ? 'comanda' : 'comandas'} · {pesos(recaudado)}
          </span>
        </h2>
        {/* El registro se consulta de vez en cuando: es lo único que scrollea. */}
        <div className="min-h-0 flex-1 overflow-y-auto pt-2">
          {cargando ? (
            <p className="py-16 text-center text-sm text-white/60">Cargando comandas…</p>
          ) : registro.length === 0 ? (
            <Vacio>Todavía no se cargó ninguna comanda. Empezá con “Nueva comanda”.</Vacio>
          ) : (
            <ul className="divide-y divide-white/10">
              {registro.map((c) => {
                const anulada = c.estado === 'cancelado'
                return (
                  <li key={c.id} className={`flex items-center gap-3 py-2.5 ${anulada ? 'opacity-45' : ''}`}>
                    <span className="w-16 shrink-0 font-mono text-xl font-bold tabular-nums text-white">#{c.numero}</span>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-[15px] font-semibold text-white ${anulada ? 'line-through' : ''}`}>
                        {c.nombre ? `${c.nombre} · ` : ''}
                        {platos(c)}
                      </p>
                      <p className="text-xs text-white/50">
                        {hora(c.creado_at)} · {pesos(c.total)}
                        {anulada && ' · Anulada'}
                      </p>
                    </div>
                    {!anulada && (
                      <button onClick={() => setEditando(c)} className="shrink-0 border border-white/25 px-2.5 py-1.5 text-xs font-bold uppercase text-white/70">
                        Editar
                      </button>
                    )}
                    {/* Anular solo mientras no se entregó: una vez retirada, queda en el registro. */}
                    {!anulada && c.estado !== 'entregado' && (
                      <button onClick={() => void anular(c)} className="shrink-0 border border-white/25 px-2.5 py-1.5 text-xs font-bold uppercase text-white/70">
                        Anular
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      <AvisoDeshacer aviso={aviso} onCerrar={cerrarAviso} />
      {nueva && <NuevaComanda onCerrar={() => setNueva(false)} />}
      {editando && (
        <EditarComanda
          c={editando}
          onCerrar={() => setEditando(null)}
          onGuardada={(texto) => {
            setEditando(null)
            setAviso({ texto })
            void recargar()
          }}
        />
      )}
    </div>
  )
}
