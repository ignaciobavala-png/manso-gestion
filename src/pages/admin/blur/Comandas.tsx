import { useCallback, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import NuevaComanda from '../../../components/NuevaComanda'
import { AvisoDeshacer, Accion, Cabecera, Grupo, LineaItem, Ticket, Vacio, type Deshacer } from '../../../components/Comanda'
import {
  textoFallo, useAhora, useCampanaAlLlegar, useComandas, usePantallaEncendida, type Comanda, type Estado,
} from '../../../lib/comandas'

/**
 * Pantalla de la BARRA. El sistema es interno: la persona pide en persona, la
 * barra carga la comanda ("+ Nueva comanda") y la comida va directo a la
 * cocina. Se cobra al entregar. Tres columnas (en el teléfono, tres pestañas):
 *
 *   En preparación  la cocina la está haciendo (o la barra, si es solo bebida).
 *   En el pase      la cocina la sacó: suena la campana. La barra junta las
 *                   bebidas y llama a la persona ("Listo · llamar").
 *   Para entregar   llamada, esperando que venga. Se cobra y "Cobrado · entregado".
 */

type Columna = 'prep' | 'pase' | 'entregar'

const COLUMNAS: { id: Columna; titulo: string; estados: Estado[] }[] = [
  { id: 'prep', titulo: 'En preparación', estados: ['nuevo', 'preparando', 'cocinando'] },
  { id: 'pase', titulo: 'En el pase', estados: ['cocina_lista'] },
  { id: 'entregar', titulo: 'Para entregar', estados: ['listo'] },
]

const NOMBRE_ESTADO: Record<Estado, string> = {
  nuevo: 'En preparación',
  preparando: 'En preparación',
  cocinando: 'Cocinando',
  cocina_lista: 'En el pase',
  listo: 'Para entregar',
  entregado: 'Entregado',
  cancelado: 'Anulado',
}

const pesos = (n: number) => '$' + n.toLocaleString('es-AR')

/** Qué dice la comanda sobre su comida, del lado de la barra. */
function estadoCocina(c: Comanda) {
  if (c.estado === 'preparando') return 'Todavía no empezó'
  if (c.estado === 'cocinando') return 'En el fuego'
  if (c.estado === 'cocina_lista') return '✓ En el pase'
  return null
}

export default function Comandas() {
  usePantallaEncendida()
  const { comandas, cargando, error, enVivo, mover } = useComandas()
  const ahora = useAhora()
  const [pestana, setPestana] = useState<Columna>('prep')
  const [nueva, setNueva] = useState(false)
  const [aviso, setAviso] = useState<Deshacer | null>(null)
  const [verCerradas, setVerCerradas] = useState(false)
  const cerrarAviso = useCallback(() => setAviso(null), [])

  const porColumna = useMemo(() => {
    const m: Record<Columna, Comanda[]> = { prep: [], pase: [], entregar: [] }
    for (const col of COLUMNAS) {
      m[col.id] = comandas.filter((c) => col.estados.includes(c.estado))
    }
    return m
  }, [comandas])

  const cerradas = useMemo(
    () =>
      comandas
        .filter((c) => c.estado === 'entregado' || c.estado === 'cancelado')
        .sort((a, b) => b.actualizado_at.localeCompare(a.actualizado_at))
        .slice(0, 12),
    [comandas],
  )

  // La barra levanta la vista cuando la cocina saca una comida al pase (la
  // clave incluye la hora: si vuelve al fuego y sale de nuevo, suena otra vez).
  useCampanaAlLlegar(porColumna.pase.map((c) => `${c.id}@${c.cocina_lista_at}`))

  const hacer = async (c: Comanda, hacia: Estado) => {
    const desde = c.estado
    const r = await mover(c, hacia)
    if (r !== 'ok') {
      setAviso({ texto: textoFallo(c.numero, r) })
      return
    }
    setAviso({
      texto: `#${c.numero} → ${NOMBRE_ESTADO[hacia]}`,
      accion: async () => {
        const vuelta = await mover({ ...c, estado: hacia }, desde)
        if (vuelta !== 'ok') setAviso({ texto: `No se pudo deshacer: ${textoFallo(c.numero, vuelta)}` })
      },
    })
  }

  /** Por si la cocina no responde (teléfono apagado, sin señal): la barra cierra igual. */
  const saltearCocina = (c: Comanda) =>
    window.confirm(`¿Marcar #${c.numero} listo sin esperar a la cocina? Hacelo solo si la comida ya está en el pase.`) && hacer(c, 'listo')

  const anular = (c: Comanda) => window.confirm(`¿Anular la comanda #${c.numero}?`) && hacer(c, 'cancelado')

  const acciones = (c: Comanda) => {
    switch (c.estado) {
      case 'nuevo':
      case 'preparando':
      case 'cocinando':
        return (
          <div className="space-y-2">
            {c.lleva_cocina ? (
              <Accion tono="borde" chico onClick={() => saltearCocina(c)}>
                La cocina no responde · marcar listo
              </Accion>
            ) : (
              <Accion tono="verde" onClick={() => hacer(c, 'listo')}>
                Listo · llamar
              </Accion>
            )}
            <Accion tono="borde" chico onClick={() => anular(c)}>
              Anular
            </Accion>
          </div>
        )
      case 'cocina_lista':
        return (
          <Accion tono="verde" onClick={() => hacer(c, 'listo')}>
            Listo · llamar
          </Accion>
        )
      case 'listo':
        return (
          <div className="space-y-3">
            {/* Se cobra al entregar: el monto es lo que más se tiene que ver. */}
            <div className="flex items-baseline justify-between border-2 border-[#1a1a1a] px-4 py-2">
              <span className="font-mono text-[12px] font-bold uppercase tracking-[0.18em]">Cobrar</span>
              <span className="text-4xl font-black tabular-nums tracking-tight">{pesos(c.total)}</span>
            </div>
            <Accion onClick={() => hacer(c, 'entregado')}>Cobrado · entregado</Accion>
          </div>
        )
      default:
        return null
    }
  }

  const tarjeta = (c: Comanda) => {
    const bebidas = c.items.filter((i) => !i.cocina)
    const comida = c.items.filter((i) => i.cocina)
    const desde = c.estado === 'listo' ? c.listo_at : c.estado === 'cocina_lista' ? c.cocina_lista_at : (c.tomado_at ?? c.creado_at)
    const etiqueta =
      c.estado === 'preparando' && c.lleva_cocina ? 'En cocina' : c.estado === 'preparando' ? 'Solo barra' : c.estado === 'listo' ? 'Llamado · para entregar' : undefined
    return (
      <Ticket key={c.id} c={c} ahora={ahora} desde={desde} etiqueta={etiqueta} resaltado={c.estado === 'cocina_lista'}>
        {bebidas.length > 0 && (
          <Grupo cocina={false}>
            {bebidas.map((i) => <LineaItem key={i.id} i={i} />)}
          </Grupo>
        )}
        {comida.length > 0 && (
          <Grupo cocina estado={estadoCocina(c)}>
            {comida.map((i) => <LineaItem key={i.id} i={i} apagada={c.estado !== 'cocina_lista' && c.estado !== 'listo'} />)}
          </Grupo>
        )}
        {acciones(c)}
      </Ticket>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 pb-32 pt-4">
      <Cabecera titulo="Comandas · Barra" bajada="Cargá la comanda: la comida va a la cocina y suena cuando sale al pase. Se cobra al entregar." enVivo={enVivo}>
        <button onClick={() => setNueva(true)} className="hidden items-center gap-2 bg-[#f65200] px-4 py-2.5 font-bold uppercase text-black md:flex">
          <Plus size={20} aria-hidden /> Nueva comanda
        </button>
      </Cabecera>
      {error && <p className="rounded-xl border border-red-400/40 bg-red-950/50 px-3 py-2 text-sm text-red-200">{error}</p>}

      {/* Teléfono: una columna por vez, con el conteo de cada una siempre a la vista. */}
      <nav className="sticky top-0 z-20 -mx-4 grid grid-cols-3 gap-1.5 bg-[#003009]/95 px-4 py-2 backdrop-blur md:hidden" aria-label="Columnas">
        {/* Cargar es lo que más se hace: arriba de todo, siempre a mano. */}
        <button onClick={() => setNueva(true)} className="col-span-3 flex min-h-14 items-center justify-center gap-2 bg-[#f65200] text-lg font-bold uppercase text-black">
          <Plus size={22} aria-hidden /> Nueva comanda
        </button>
        {COLUMNAS.map((col) => {
          const n = porColumna[col.id].length
          const activa = pestana === col.id
          const urge = col.id === 'pase' && n > 0
          return (
            <button
              key={col.id}
              onClick={() => setPestana(col.id)}
              aria-pressed={activa}
              className={`relative rounded-xl px-2 py-2.5 text-center ${activa ? 'bg-white text-black' : 'bg-white/10 text-white/75'}`}
            >
              <span className="block text-2xl font-black leading-none tabular-nums">{n}</span>
              <span className="mt-1 block text-[11px] font-bold uppercase tracking-[0.06em]">{col.titulo}</span>
              {urge && !activa && <span className="comanda-vivo absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-[#f65200]" aria-hidden />}
            </button>
          )
        })}
      </nav>

      {cargando ? (
        <p className="py-16 text-center text-sm text-white/60">Cargando comandas…</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {COLUMNAS.map((col) => (
            <section key={col.id} className={`${pestana === col.id ? '' : 'hidden'} space-y-4 md:block`}>
              <h2 className="hidden items-baseline justify-between border-b border-white/15 pb-2 md:flex">
                <span className="text-lg font-black uppercase tracking-tight text-white">{col.titulo}</span>
                <span className="font-mono text-2xl font-bold tabular-nums text-white/70">{porColumna[col.id].length}</span>
              </h2>
              {porColumna[col.id].length === 0 ? (
                <Vacio>
                  {col.id === 'prep' ? 'Nada en preparación. Cargá una con “Nueva comanda”.' : col.id === 'pase' ? 'Nada en el pase.' : 'Nadie esperando para retirar.'}
                </Vacio>
              ) : (
                porColumna[col.id].map(tarjeta)
              )}
            </section>
          ))}
        </div>
      )}

      {cerradas.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03]">
          <button onClick={() => setVerCerradas(!verCerradas)} aria-expanded={verCerradas} className="flex w-full items-center justify-between px-4 py-3 text-left">
            <span className="text-sm font-bold text-white/80">Entregados y anulados recién</span>
            <span className="text-xs text-white/50">{verCerradas ? 'Ocultar' : `Ver ${cerradas.length}`}</span>
          </button>
          {verCerradas && (
            <ul className="divide-y divide-white/10 border-t border-white/10">
              {cerradas.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-16 font-mono text-lg font-bold tabular-nums text-white">#{c.numero}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-white/60">
                    {c.nombre ? `${c.nombre} · ` : ''}
                    {c.items.map((i) => `${i.cantidad} ${i.nombre}`).join(', ')}
                  </span>
                  <span className={`text-xs ${c.estado === 'cancelado' ? 'text-red-300' : 'text-white/50'}`}>{NOMBRE_ESTADO[c.estado]}</span>
                  <button
                    onClick={() => hacer(c, c.estado === 'cancelado' ? 'preparando' : 'listo')}
                    className="rounded-lg border border-white/20 px-2.5 py-1 text-xs text-white/70"
                  >
                    Volver
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <AvisoDeshacer aviso={aviso} onCerrar={cerrarAviso} />
      {nueva && <NuevaComanda onCerrar={() => setNueva(false)} />}
    </div>
  )
}
