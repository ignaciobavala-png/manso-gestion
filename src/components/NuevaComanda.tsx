import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Minus, Plus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

/**
 * Cargar una comanda desde la barra: la persona pide en persona, la barra toca
 * los productos, pone un nombre o seña para llamarla y la manda. La comida va
 * directo a la cocina (blur_comanda_crear, migración 057). Se cobra antes de
 * cargarla: la comanda que llega a la cocina ya está paga.
 *
 * Se carga toda la carta, comida y bebida: la cuenta que se cobra es una sola.
 * La cocina y la pantalla de retiro solo ven lo que va a la cocina
 * (va_a_cocina); una comanda de pura bebida queda en el registro de la caja y
 * se entrega en el momento.
 *
 * El número es el del talonario de papel que se le da a la persona (migración
 * 061): así se la llama cuando la comida está lista. Si se deja vacío, sale
 * uno automático. Al mandarla muestra el número en grande.
 */

interface ProductoCarta {
  id: string
  nombre: string
  categoria: string
  precio: number | null
  va_a_cocina: boolean
}

const pesos = (n: number) => '$' + n.toLocaleString('es-AR')

const ERRORES: Record<string, string> = {
  producto_no_disponible: 'Algo de la comanda ya no está en la carta. Sacalo y probá de nuevo.',
  cantidad_invalida: 'Hasta 50 de cada cosa por comanda.',
  pedido_vacio: 'La comanda está vacía.',
  numero_invalido: 'El número tiene que ser entre 1 y 999999.',
  numero_repetido: 'Ese número ya lo tiene otra comanda que no se entregó. Revisá el talonario.',
}

export default function NuevaComanda({ onCerrar }: { onCerrar: () => void }) {
  const [carta, setCarta] = useState<ProductoCarta[] | null>(null)
  const [errorCarta, setErrorCarta] = useState('')
  const [cat, setCat] = useState<string>('Todo')
  const [cant, setCant] = useState<Record<string, number>>({})
  const [nombre, setNombre] = useState('')
  const [numero, setNumero] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [hecha, setHecha] = useState<{ numero: number; cocina: boolean } | null>(null)

  useEffect(() => {
    void supabase
      .from('blur_carta_productos')
      .select('id, nombre, categoria, precio, va_a_cocina')
      .eq('activo', true)
      .eq('vacante', false)
      // `orden` es global: las categorías salen en el orden de la carta, no el alfabético.
      .order('orden')
      .order('nombre')
      .then(({ data, error: e }) => {
        if (e) setErrorCarta('No se pudo leer la carta.')
        else setCarta(((data ?? []) as ProductoCarta[]).map((p) => ({ ...p, precio: p.precio === null ? null : Number(p.precio) })))
      })
  }, [])

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onCerrar])

  const categorias = useMemo(() => ['Todo', ...new Set((carta ?? []).map((p) => p.categoria))], [carta])
  const visibles = (carta ?? []).filter((p) => cat === 'Todo' || p.categoria === cat)
  const lineas = (carta ?? []).filter((p) => cant[p.id])
  const total = lineas.reduce((t, p) => t + (p.precio ?? 0) * cant[p.id], 0)
  const unidades = lineas.reduce((n, p) => n + cant[p.id], 0)
  // Solo si hay algo de cocina la comanda "va a la cocina"; la pura bebida se entrega en el momento.
  const llevaCocina = lineas.some((p) => p.va_a_cocina)

  const sumar = (id: string, d: number) =>
    setCant((c) => {
      const n = Math.max(0, (c[id] ?? 0) + d)
      const sig = { ...c }
      if (n === 0) delete sig[id]
      else sig[id] = n
      return sig
    })

  const mandar = async () => {
    setEnviando(true)
    setError('')
    const items = lineas.map((p) => ({ id: p.id, cantidad: cant[p.id] }))
    const { data, error: e } = await supabase.rpc('blur_comanda_crear', {
      p_items: items,
      p_nombre: nombre.trim() || null,
      p_numero: numero ? Number(numero) : null,
    })
    setEnviando(false)
    if (e) {
      const clave = Object.keys(ERRORES).find((k) => e.message.includes(k))
      setError(clave ? ERRORES[clave] : 'No se pudo mandar. Revisá la señal y probá de nuevo.')
      return
    }
    const fila = (data as { numero: number }[] | null)?.[0]
    setHecha({ numero: fila?.numero ?? 0, cocina: llevaCocina })
  }

  const otra = () => {
    setCant({})
    setNombre('')
    setNumero('')
    setHecha(null)
    setError('')
  }

  // Va al body con un portal: adentro del panel BLUR (que arma su propia capa
  // con z-10) el z-[60] no le ganaba a la barra de abajo, que tapaba "Mandar a cocina".
  return createPortal(
    <div className="panel-blur fixed inset-0 z-[60] flex flex-col bg-[#00260a]" role="dialog" aria-modal="true" aria-label="Nueva comanda">
      <header className="flex items-center justify-between gap-3 border-b-2 border-white/15 px-4 py-3">
        <p className="text-2xl font-black tracking-tight text-white">Nueva comanda</p>
        <button onClick={onCerrar} aria-label="Cerrar" className="flex h-11 w-11 items-center justify-center border-2 border-white/30 text-white">
          <X size={22} aria-hidden />
        </button>
      </header>

      {hecha ? (
        /* Confirmación: el número es lo que se le dice a la persona. */
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
          <p className="font-mono text-sm font-bold uppercase tracking-[0.25em] text-[#f65200]">Decile su número</p>
          <p className="comanda-entra text-[clamp(96px,30vw,220px)] font-black leading-none tracking-tighter text-white tabular-nums">#{hecha.numero}</p>
          {nombre.trim() && <p className="text-3xl font-bold text-white">{nombre.trim()}</p>}
          <p className="max-w-sm text-base text-white/70">
            {hecha.cocina ? 'La comida ya está en la pantalla de la cocina.' : 'Son solo bebidas: entregáselas ahora.'}
          </p>
          <div className="flex w-full max-w-sm flex-col gap-3">
            <button onClick={otra} className="min-h-14 bg-[#f65200] text-lg font-bold uppercase text-black">+ Otra comanda</button>
            <button onClick={onCerrar} className="min-h-12 border-2 border-white/30 font-bold uppercase text-white">Volver a las comandas</button>
          </div>
        </div>
      ) : (
        <>
          {/* Categorías */}
          <nav className="flex gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none]" aria-label="Categorías">
            {categorias.map((c) => (
              <button
                key={c}
                onClick={() => setCat(c)}
                aria-pressed={cat === c}
                className={`shrink-0 border-2 px-3.5 py-2 font-mono text-[12px] font-bold uppercase tracking-[0.06em] ${
                  cat === c ? 'border-[#f65200] bg-[#f65200] text-black' : 'border-white/25 text-white/80'
                }`}
              >
                {c}
              </button>
            ))}
          </nav>

          {/* Carta: un toque suma uno */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {errorCarta && <p className="text-sm text-red-200">{errorCarta}</p>}
            {carta === null && !errorCarta && <p className="py-10 text-center text-sm text-white/60">Cargando la carta…</p>}
            {carta?.length === 0 && <p className="py-10 text-center text-sm text-white/60">No hay productos en la carta. Cargalos en BLUR → Carta.</p>}
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {visibles.map((p) => {
                const n = cant[p.id] ?? 0
                return (
                  <li key={p.id}>
                    <button
                      onClick={() => sumar(p.id, 1)}
                      className={`relative flex min-h-24 w-full flex-col justify-between p-3 text-left transition-transform active:scale-[0.97] ${
                        n ? 'bg-[#fffcdc] text-[#1a1a1a] ring-4 ring-[#f65200]' : 'bg-[#fffcdc] text-[#1a1a1a]'
                      }`}
                    >
                      <span className="pr-9 text-[17px] font-bold leading-tight tracking-tight">{p.nombre}</span>
                      <span className="mt-2 flex items-center gap-2 font-mono text-[13px]">
                        {p.precio === null ? 'sin precio' : pesos(p.precio)}
                      </span>
                      {n > 0 && (
                        <span className="absolute right-2 top-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-[#f65200] px-2 font-mono text-sm font-bold text-black">
                          {n}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          {/* La comanda armada */}
          <div className="border-t-2 border-white/15 bg-[#001f06] px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3">
            {lineas.length > 0 && (
              <ul className="mb-3 max-h-36 space-y-1.5 overflow-y-auto">
                {lineas.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 text-white">
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                      {p.nombre}
                    </span>
                    <button onClick={() => sumar(p.id, -1)} aria-label={`Quitar ${p.nombre}`} className="flex h-9 w-9 items-center justify-center border-2 border-white/30">
                      <Minus size={16} aria-hidden />
                    </button>
                    <span className="w-7 text-center font-mono text-lg font-bold tabular-nums">{cant[p.id]}</span>
                    <button onClick={() => sumar(p.id, 1)} aria-label={`Agregar ${p.nombre}`} className="flex h-9 w-9 items-center justify-center bg-white text-black">
                      <Plus size={16} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-stretch gap-2">
              <input
                value={numero}
                onChange={(e) => setNumero(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                placeholder="N°"
                aria-label="Número del talonario (vacío: automático)"
                title="Número del talonario. Vacío: automático"
                className="w-20 shrink-0 border-2 border-white/30 bg-transparent px-2 text-center font-mono text-lg font-bold text-white outline-none placeholder:text-white/40 focus:border-white/70"
              />
              <input
                value={nombre}
                onChange={(e) => setNombre(e.target.value.slice(0, 40))}
                placeholder="Nombre o seña para llamar"
                aria-label="Nombre o seña para llamar"
                className="min-w-0 flex-1 border-2 border-white/30 bg-transparent px-3 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-white/70"
              />
              <div className="flex flex-col items-end justify-center px-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">{unidades} {unidades === 1 ? 'cosa' : 'cosas'}</span>
                <span className="text-xl font-black tabular-nums text-white">{pesos(total)}</span>
              </div>
            </div>
            {error && <p role="alert" className="mt-2 bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</p>}
            {lineas.length > 0 && (
              <p className="mt-2 font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-white/60">Cobrá {pesos(total)} antes de mandarla</p>
            )}
            <button
              onClick={mandar}
              disabled={lineas.length === 0 || enviando}
              className="mt-3 min-h-14 w-full bg-[#f65200] text-lg font-bold uppercase tracking-[0.04em] text-black disabled:opacity-35"
            >
              {enviando ? 'Mandando…' : llevaCocina || lineas.length === 0 ? 'Mandar a cocina' : 'Registrar comanda'}
            </button>
          </div>
        </>
      )}
    </div>,
    document.body,
  )
}
