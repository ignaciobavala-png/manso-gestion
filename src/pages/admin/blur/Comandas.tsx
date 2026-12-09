import { useCallback, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import NuevaComanda from '../../../components/NuevaComanda'
import { AvisoDeshacer, Accion, Cabecera, Espera, Vacio, type Deshacer } from '../../../components/Comanda'
import {
  textoFallo, useAhora, useCampanaAlLlegar, useComandas, usePantallaEncendida, useTablero, type Comanda, type Estado,
} from '../../../lib/comandas'

/**
 * Pantalla de la BARRA. El sistema es interno: la persona pide en persona, la
 * barra carga la comanda ("+ Nueva comanda") y la comida va directo a la
 * cocina. Es el canal barra ↔ cocina: solo comida. Las bebidas las despacha la
 * barra en el momento y no se muestran. Se cobra al pedir: la comanda que se
 * carga ya está paga. Tres
 * columnas (en el teléfono, tres pestañas):
 *
 *   En preparación  la cocina la está haciendo.
 *   En el pase      la cocina la sacó: suena la campana. La barra llama a la
 *                   persona ("Listo · llamar").
 *   Para entregar   llamada, esperando que venga. "Entregado" la cierra.
 *
 * Tablero fijo, sin scroll: cada columna muestra las que entran (las más
 * viejas primero) y cuenta las demás en su título. El historial de
 * entregadas y anuladas se abre con "Recientes" y tapa el tablero un rato.
 */

type Columna = 'prep' | 'pase' | 'entregar'

/** Alto fijo de cada comanda en el tablero: así se sabe cuántas entran sin scroll. */
const ALTO_FILA = 76
const ALTO_TICKET = 148
const SEPARACION = 8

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

  // Comandas sin comida (de antes de este cambio) no son de este canal.
  const deCocina = useMemo(() => comandas.filter((c) => c.lleva_cocina), [comandas])

  // Cada columna, por orden de llegada a esa columna: lo que espera hace más, arriba.
  const porColumna = useMemo(() => {
    const llegada = (c: Comanda) =>
      (c.estado === 'listo' ? c.listo_at : c.estado === 'cocina_lista' ? c.cocina_lista_at : (c.tomado_at ?? c.creado_at)) ?? c.creado_at
    const m: Record<Columna, Comanda[]> = { prep: [], pase: [], entregar: [] }
    for (const col of COLUMNAS) {
      m[col.id] = deCocina.filter((c) => col.estados.includes(c.estado)).sort((a, b) => llegada(a).localeCompare(llegada(b)))
    }
    return m
  }, [deCocina])

  const cerradas = useMemo(
    () =>
      deCocina
        .filter((c) => c.estado === 'entregado' || c.estado === 'cancelado')
        .sort((a, b) => b.actualizado_at.localeCompare(a.actualizado_at))
        .slice(0, 12),
    [deCocina],
  )

  const [tableroRef, tablero] = useTablero()
  /** Cuántas entran en una columna: el título ocupa ~40 px y cada comanda, su alto fijo. */
  const caben = (col: Columna) => Math.max(1, Math.floor((tablero.alto - 40 + SEPARACION) / ((col === 'prep' ? ALTO_FILA : ALTO_TICKET) + SEPARACION)))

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

  const resumen = (c: Comanda) =>
    c.items.filter((i) => i.cocina).map((i) => `${i.cantidad} ${i.nombre}`).join(' · ')

  /** En preparación: fila chica. La barra no tiene nada que hacer salvo que la cocina no responda. */
  const fila = (c: Comanda) => {
    const cocina = estadoCocina(c) ?? 'En cocina'
    return (
      <article key={c.id} style={{ height: ALTO_FILA }} className="comanda-entra flex items-center gap-3 overflow-hidden rounded-xl bg-[#fffcdc] px-3 text-[#1a1a1a]">
        <p className="w-20 shrink-0 text-3xl font-black leading-none tracking-tighter tabular-nums">#{c.numero}</p>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold leading-tight">{c.nombre ?? cocina}</p>
          <p className="truncate text-xs text-black/60">{c.nombre ? `${cocina} · ` : ''}{resumen(c)}</p>
        </div>
        <Espera desde={c.tomado_at ?? c.creado_at} ahora={ahora} />
        <div className="flex shrink-0 flex-col gap-1">
          <button onClick={() => saltearCocina(c)} className="rounded-md border border-black/25 px-2 py-0.5 text-[11px] font-bold uppercase text-black/70">Listo</button>
          <button onClick={() => anular(c)} className="rounded-md border border-black/25 px-2 py-0.5 text-[11px] font-bold uppercase text-black/70">Anular</button>
        </div>
      </article>
    )
  }

  /** En el pase y para entregar: la barra tiene que hacer algo, botón grande. */
  const tarjeta = (c: Comanda) => {
    const pase = c.estado === 'cocina_lista'
    const desde = pase ? c.cocina_lista_at : c.listo_at
    return (
      <article
        key={c.id}
        style={{ height: ALTO_TICKET }}
        className={`comanda-entra flex flex-col overflow-hidden rounded-2xl bg-[#fffcdc] text-[#1a1a1a] ${pase ? 'ring-4 ring-inset ring-[#2fbf5b]' : ''}`}
      >
        <div className={`flex items-center justify-between px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] bg-[#2fbf5b] text-black`}>
          <span>{pase ? 'Comida en el pase' : 'Llamado · para entregar'}</span>
          <span className="opacity-80">${c.total.toLocaleString('es-AR')}</span>
        </div>
        <div className="flex min-h-0 flex-1 items-center gap-3 px-3">
          <p className="shrink-0 text-5xl font-black leading-none tracking-tighter tabular-nums">#{c.numero}</p>
          <div className="min-w-0 flex-1">
            {c.nombre && <p className="truncate text-lg font-bold leading-tight">{c.nombre}</p>}
            <p className="line-clamp-2 text-sm leading-snug text-black/70">{resumen(c)}</p>
          </div>
          <Espera desde={desde} ahora={ahora} />
        </div>
        <div className="px-3 pb-2.5">
          {pase ? (
            <Accion tono="verde" chico onClick={() => hacer(c, 'listo')}>Listo · llamar</Accion>
          ) : (
            <Accion chico onClick={() => hacer(c, 'entregado')}>Entregado</Accion>
          )}
        </div>
      </article>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 pt-3">
      <Cabecera titulo="Comandas · Barra" bajada="Cobrá, cargá la comanda y la comida va a la cocina." enVivo={enVivo}>
        {(cerradas.length > 0 || verCerradas) && (
          <button
            onClick={() => setVerCerradas(!verCerradas)}
            aria-pressed={verCerradas}
            className={`rounded-xl border px-3 py-2 text-sm font-bold ${verCerradas ? 'border-white bg-white text-black' : 'border-white/30 text-white/80'}`}
          >
            {verCerradas ? 'Volver al tablero' : 'Recientes'}
          </button>
        )}
        <button onClick={() => setNueva(true)} className="hidden items-center gap-2 bg-[#f65200] px-4 py-2.5 font-bold uppercase text-black md:flex">
          <Plus size={20} aria-hidden /> Nueva comanda
        </button>
      </Cabecera>
      {error && <p className="rounded-xl border border-red-400/40 bg-red-950/50 px-3 py-2 text-sm text-red-200">{error}</p>}

      {/* Teléfono: una columna por vez, con el conteo de cada una siempre a la vista. */}
      <nav className="grid grid-cols-3 gap-1.5 md:hidden" aria-label="Columnas">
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
              className={`relative rounded-xl px-2 py-2 text-center ${activa ? 'bg-white text-black' : 'bg-white/10 text-white/75'}`}
            >
              <span className="block text-2xl font-black leading-none tabular-nums">{n}</span>
              <span className="mt-1 block text-[11px] font-bold uppercase tracking-[0.06em]">{col.titulo}</span>
              {urge && !activa && <span className="comanda-vivo absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-[#f65200]" aria-hidden />}
            </button>
          )
        })}
      </nav>

      <div ref={tableroRef} style={tablero.alto ? { height: tablero.alto } : undefined} className="min-h-0">
        {verCerradas ? (
          /* El historial es lo único que puede scrollear: se mira de vez en cuando, no en el apuro. */
          <section className="h-full overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.03]">
            <ul className="divide-y divide-white/10">
              {cerradas.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-16 font-mono text-lg font-bold tabular-nums text-white">#{c.numero}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-white/60">
                    {c.nombre ? `${c.nombre} · ` : ''}
                    {resumen(c)}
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
          </section>
        ) : cargando ? (
          <p className="py-16 text-center text-sm text-white/60">Cargando comandas…</p>
        ) : (
          <div className="grid h-full gap-4 md:grid-cols-3">
            {COLUMNAS.map((col) => {
              const lista = porColumna[col.id]
              const n = caben(col.id)
              const ocultas = Math.max(0, lista.length - n)
              return (
                <section key={col.id} className={`${pestana === col.id ? 'flex' : 'hidden'} min-h-0 flex-col md:flex`}>
                  <h2 className="flex h-10 shrink-0 items-center justify-between border-b border-white/15">
                    <span className="text-lg font-black uppercase tracking-tight text-white">{col.titulo}</span>
                    <span className="flex items-center gap-2">
                      {ocultas > 0 && <span className="bg-[#f65200] px-2 py-0.5 font-mono text-xs font-bold uppercase text-black">+{ocultas} más</span>}
                      <span className="font-mono text-2xl font-bold tabular-nums text-white/70">{lista.length}</span>
                    </span>
                  </h2>
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden pt-3" style={{ gap: SEPARACION }}>
                    {lista.length === 0 ? (
                      <Vacio>
                        {col.id === 'prep' ? 'Nada en preparación. Cargá una con “Nueva comanda”.' : col.id === 'pase' ? 'Nada en el pase.' : 'Nadie esperando para retirar.'}
                      </Vacio>
                    ) : (
                      lista.slice(0, n).map(col.id === 'prep' ? fila : tarjeta)
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </div>

      <AvisoDeshacer aviso={aviso} onCerrar={cerrarAviso} />
      {nueva && <NuevaComanda onCerrar={() => setNueva(false)} />}
    </div>
  )
}
