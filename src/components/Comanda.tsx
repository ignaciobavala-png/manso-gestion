import { useEffect, useState, type ReactNode } from 'react'
import { ChefHat, GlassWater, Volume2, VolumeX } from 'lucide-react'
import { activarSonido, minutosDesde, sonidoActivo, type Comanda, type Estado, type ItemComanda } from '../lib/comandas'

/**
 * Piezas comunes de las pantallas de comandas (barra y cocina).
 *
 * Una comanda es un ticket de papel: crema con tinta negra, que se lee de lejos y
 * con poca luz. Arriba, una franja de color dice en qué está. El número es lo más
 * grande: es lo que se canta.
 */

const TONO: Record<Estado, { franja: string; texto: string }> = {
  nuevo:        { franja: 'bg-[#f65200] text-black', texto: 'Nuevo' },
  preparando:   { franja: 'bg-[#1a1a1a] text-[#fffcdc]', texto: 'Preparando' },
  cocinando:    { franja: 'bg-[#f2b705] text-black', texto: 'Cocinando' },
  cocina_lista: { franja: 'bg-[#2fbf5b] text-black', texto: 'Comida en el pase' },
  listo:        { franja: 'bg-[#2fbf5b] text-black', texto: 'Para retirar' },
  entregado:    { franja: 'bg-neutral-500 text-white', texto: 'Entregado' },
  cancelado:    { franja: 'bg-neutral-700 text-white/80', texto: 'Anulado' },
}

/** Minutos de espera: verde, ámbar a los 8, rojo a los 15. */
export function Espera({ desde, ahora, grande = false }: { desde: string | null; ahora: number; grande?: boolean }) {
  const m = minutosDesde(desde, ahora)
  const color = m >= 15 ? 'bg-red-600 text-white' : m >= 8 ? 'bg-[#f2b705] text-black' : 'bg-black/10 text-black'
  return (
    <span className={`inline-flex items-baseline gap-0.5 rounded-md px-2 py-1 font-mono font-bold tabular-nums ${color} ${grande ? 'text-2xl' : 'text-lg'}`}>
      {m}
      <span className="text-[0.6em] font-bold">min</span>
    </span>
  )
}

export function LineaItem({ i, apagada = false, grande = false }: { i: ItemComanda; apagada?: boolean; grande?: boolean }) {
  return (
    <li className={`flex items-start gap-3 ${apagada ? 'opacity-40' : ''}`}>
      <span
        className={`shrink-0 rounded-md bg-[#1a1a1a] text-center font-mono font-bold tabular-nums text-[#fffcdc] ${
          grande ? 'min-w-12 px-2 py-1 text-2xl' : 'min-w-10 px-1.5 py-0.5 text-xl'
        }`}
      >
        {i.cantidad}
      </span>
      <span className={`min-w-0 break-words font-bold leading-tight tracking-tight ${grande ? 'pt-1 text-2xl' : 'pt-0.5 text-xl'}`}>{i.nombre}</span>
    </li>
  )
}

/** Título de un grupo de líneas dentro de la comanda: "Barra" o "Cocina". */
export function Grupo({ cocina, estado, children }: { cocina: boolean; estado?: ReactNode; children: ReactNode }) {
  const Icono = cocina ? ChefHat : GlassWater
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-black/55">
        <Icono size={14} strokeWidth={2.2} aria-hidden />
        {cocina ? 'Cocina' : 'Barra'}
        {estado && <span className="ml-auto normal-case tracking-normal">{estado}</span>}
      </p>
      <ul className="space-y-2">{children}</ul>
    </div>
  )
}

/** El ticket: franja de estado, número, nombre, espera y lo que se le pase adentro. */
export function Ticket({
  c, ahora, desde, etiqueta, derecha, resaltado = false, lleno = false, children,
}: {
  c: Comanda
  ahora: number
  /** Desde cuándo cuenta la espera que se muestra. */
  desde: string | null
  etiqueta?: string
  /** Lo de la derecha de la franja. Por defecto, el total (a la cocina no le sirve). */
  derecha?: string
  /** Pide acción de quien mira: borde grueso del color de la franja. */
  resaltado?: boolean
  /** Ocupa todo el alto de su lugar en el tablero (pantalla de la cocina). */
  lleno?: boolean
  children: ReactNode
}) {
  const tono = TONO[c.estado]
  return (
    <article
      className={`comanda-entra overflow-hidden rounded-2xl bg-[#fffcdc] text-[#1a1a1a] shadow-xl shadow-black/40 ${
        resaltado ? 'ring-4 ring-[#2fbf5b]' : ''
      } ${lleno ? 'flex h-full flex-col' : ''}`}
    >
      <div className={`flex items-center justify-between px-4 py-2 font-mono text-[12px] font-bold uppercase tracking-[0.16em] ${tono.franja}`}>
        <span>{etiqueta ?? tono.texto}</span>
        <span className="opacity-80">{derecha ?? `$${c.total.toLocaleString('es-AR')}`}</span>
      </div>
      <div className="flex items-start justify-between gap-3 px-4 pt-3">
        <div className="min-w-0">
          <p className="text-6xl font-black leading-none tracking-tighter tabular-nums">#{c.numero}</p>
          {c.nombre && <p className="mt-1 truncate text-xl font-bold tracking-tight">{c.nombre}</p>}
        </div>
        <Espera desde={desde} ahora={ahora} />
      </div>
      <div className={lleno ? 'flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-4' : 'space-y-4 px-4 pb-4 pt-4'}>{children}</div>
    </article>
  )
}

/** Botón grande de la comanda. `tono` elige el color según la acción. */
export function Accion({
  onClick, children, tono = 'tinta', chico = false,
}: {
  onClick: () => void
  children: ReactNode
  tono?: 'tinta' | 'verde' | 'naranja' | 'borde'
  chico?: boolean
}) {
  const estilos = {
    tinta: 'bg-[#1a1a1a] text-[#fffcdc]',
    verde: 'bg-[#2fbf5b] text-black',
    naranja: 'bg-[#f65200] text-black',
    borde: 'border-2 border-[#1a1a1a]/30 text-[#1a1a1a]/70',
  }[tono]
  return (
    <button
      onClick={onClick}
      className={`w-full rounded-xl font-bold uppercase tracking-[0.04em] transition-transform active:scale-[0.98] ${estilos} ${
        chico ? 'py-2.5 text-sm' : 'min-h-14 py-3.5 text-lg'
      }`}
    >
      {children}
    </button>
  )
}

/** Cabecera de la pantalla: título, si está en vivo y el botón de sonido. */
export function Cabecera({ titulo, bajada, enVivo, children }: { titulo: string; bajada?: string; enVivo: boolean; children?: ReactNode }) {
  const [sonido, setSonido] = useState(sonidoActivo)
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      {/* Una sola línea: el alto de la pantalla es para las comandas. */}
      <div className="flex min-w-0 items-baseline gap-3">
        <h1 className="text-3xl font-black tracking-tighter text-white">{titulo}</h1>
        <p className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
          <span className={`h-2.5 w-2.5 rounded-full ${enVivo ? 'comanda-vivo bg-[#2fbf5b]' : 'bg-red-500'}`} aria-hidden />
          <span className={enVivo ? 'text-[#2fbf5b]' : 'text-red-300'}>{enVivo ? 'En vivo' : 'Reconectando…'}</span>
        </p>
        {bajada && <p className="hidden truncate text-sm text-white/60 xl:block">{bajada}</p>}
      </div>
      <div className="flex items-center gap-2">
        {children}
        <button
          onClick={() => setSonido(sonido ? false : activarSonido())}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${
            sonido ? 'border-[#2fbf5b]/60 text-[#2fbf5b]' : 'border-[#f65200] bg-[#f65200] text-black'
          }`}
        >
          {sonido ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
          {sonido ? 'Sonido activo' : 'Activar sonido'}
        </button>
      </div>
    </header>
  )
}

export interface Deshacer {
  texto: string
  /** Sin acción, el cartel solo informa. */
  accion?: () => void
}

/** Cartel de abajo con "Deshacer", por si se tocó la comanda equivocada. */
export function AvisoDeshacer({ aviso, onCerrar }: { aviso: Deshacer | null; onCerrar: () => void }) {
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(onCerrar, 6000)
    return () => clearTimeout(t)
  }, [aviso, onCerrar])
  if (!aviso) return null
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] z-50 flex justify-center px-3" role="status">
      <div className="comanda-entra flex w-full max-w-md items-center gap-3 rounded-2xl border border-white/20 bg-neutral-900 px-4 py-3 shadow-2xl shadow-black">
        <p className="min-w-0 flex-1 text-[15px] font-semibold text-white">{aviso.texto}</p>
        {aviso.accion && (
          <button
            onClick={() => {
              aviso.accion?.()
              onCerrar()
            }}
            className="shrink-0 rounded-lg bg-white px-3 py-2 text-sm font-bold text-black"
          >
            Deshacer
          </button>
        )}
      </div>
    </div>
  )
}

/** Lista vacía de una columna, sin que parezca un error. */
export function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-white/15 px-4 py-10 text-center text-sm text-white/45">{children}</p>
}
