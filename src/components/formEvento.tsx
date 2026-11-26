import { useId, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

/**
 * Piezas del formulario de evento que comparten EventCreator y EventEditor:
 * bloques numerados con ícono, opciones en tarjetas y un plegable para lo
 * que casi nunca se toca.
 */

export const inputEvento =
  'w-full px-4 py-3 bg-neutral-900/80 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-terra-500 focus:border-transparent'

/** Bloque del formulario: número, ícono y título arriba; los campos abajo. */
export function Seccion({ numero, icono, titulo, children }: {
  numero: number
  icono: ReactNode
  titulo: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="pt-5 first:pt-0 border-t border-white/10 first:border-t-0 space-y-4">
      <header className="flex items-center gap-3">
        <span className="flex items-center justify-center w-9 h-9 rounded-xl bg-terra-600/15 text-terra-400 shrink-0" aria-hidden>
          {icono}
        </span>
        <div>
          <p className="font-mono text-[10px] tracking-[0.3em] text-terra-400">{String(numero).padStart(2, '0')}</p>
          <h3 id={id} className="text-h3 italic text-white">{titulo}</h3>
        </div>
      </header>
      {children}
    </section>
  )
}

export interface Opcion<T extends string> {
  valor: T
  icono: ReactNode
  titulo: string
  ayuda: string
}

/**
 * Elegir una opción entre 2 o 3, como tarjetas con ícono y una línea que
 * explica qué hace cada una. La explicación se ve siempre, no recién al
 * elegir: es lo que ayuda a decidir.
 */
export function OpcionTarjetas<T extends string>({ etiqueta, valor, onChange, opciones }: {
  etiqueta: string
  valor: T
  onChange: (v: T) => void
  opciones: Opcion<T>[]
}) {
  const id = useId()
  return (
    <div>
      <p id={id} className="block text-sm font-medium text-gray-300 mb-2">{etiqueta}</p>
      <div role="radiogroup" aria-labelledby={id}
        className={`grid gap-2 ${opciones.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'}`}>
        {opciones.map(o => {
          const activa = o.valor === valor
          return (
            <button key={o.valor} type="button" role="radio" aria-checked={activa}
              onClick={() => onChange(o.valor)}
              className={`text-left rounded-xl border px-3 py-3 min-h-16 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-500 ${
                activa
                  ? 'border-terra-500 bg-terra-600/20 text-white'
                  : 'border-white/15 bg-neutral-900/80 text-gray-400 hover:text-white hover:border-white/30'
              }`}>
              <span className={`flex items-center gap-2 text-sm font-semibold ${activa ? 'text-white' : ''}`}>
                <span className={activa ? 'text-terra-300' : ''} aria-hidden>{o.icono}</span>
                {o.titulo}
              </span>
              <span className="block text-xs text-gray-400 mt-1 leading-snug">{o.ayuda}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Plegable para campos opcionales. `resumen` muestra lo cargado sin abrirlo. */
export function MasOpciones({ titulo, resumen, children }: { titulo: string; resumen?: string; children: ReactNode }) {
  return (
    <details className="group rounded-xl border border-white/10 bg-neutral-900/40">
      <summary className="flex items-center gap-2 px-4 py-3 min-h-12 cursor-pointer list-none text-sm text-gray-300 hover:text-white [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="transition-transform group-open:rotate-90 shrink-0" aria-hidden />
        <span className="font-medium">{titulo}</span>
        {resumen && <span className="ml-auto text-xs text-gray-500 truncate min-w-0">{resumen}</span>}
      </summary>
      <div className="px-4 pb-4 pt-1 space-y-4">{children}</div>
    </details>
  )
}

/** Fila con interruptor. Toda la fila es el botón, no solo la perilla. */
export function FilaInterruptor({ texto, activo, onChange }: { texto: string; activo: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={activo} onClick={() => onChange(!activo)}
      className="w-full flex items-center justify-between gap-3 bg-neutral-900/80 border border-white/20 rounded-xl px-4 py-3 min-h-12 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-500">
      <span className="text-sm text-gray-300">{texto}</span>
      <span className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${activo ? 'bg-terra-600' : 'bg-white/20'}`} aria-hidden>
        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${activo ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}
