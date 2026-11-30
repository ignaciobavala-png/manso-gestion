import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { IconoProducto } from '../components/barra/IconoProducto'
import { Mock, Pagina, Rotulo, Titulo } from '../components/Mock'
import { Textura } from '../components/Textura'
import { useCarta } from '../lib/carta'
import { type Producto } from '../lib/mock'
import { abierto, leyenda, pasos, usePedidos, type Pedido } from '../lib/pedidos'
import { pesos, useBlur } from '../lib/store'
import '../barra.css'

const TINTA = '#1a1a1a'
const CREMA = '#fffcdc'

/** Mismo formato que las entradas de Gestión (`manso-ticket|<token>`), con otro prefijo. */
const qrDe = (p: Pedido) => `blur-pedido|${p.token}`

const resumen = (p: Pedido) => p.items.map((i) => `${i.cantidad}× ${i.nombre}`).join(' · ')

function Cantidad({ valor, onMas, onMenos, nombre, grande = false }: { valor: number; onMas: () => void; onMenos: () => void; nombre: string; grande?: boolean }) {
  const caja = grande ? 'h-11 w-11 text-xl' : 'h-9 w-9 text-lg'
  return (
    <div className="flex items-center gap-1 font-mono">
      <button onClick={onMenos} aria-label={`Quitar ${nombre}`} className={`${caja} border-2 border-[#1a1a1a] font-bold leading-none active:bg-[#1a1a1a] active:text-[#fffcdc]`}>−</button>
      <span key={valor} className="barra-pop w-8 text-center text-base font-bold">{valor}</span>
      <button onClick={onMas} aria-label={`Agregar ${nombre}`} className={`${caja} border-2 border-[#1a1a1a] bg-[#1a1a1a] font-bold leading-none text-[#fffcdc] active:opacity-70`}>＋</button>
    </div>
  )
}

/** Barra de avance: en un pedido listo se pinta en crema sobre tinta. */
function Pasos({ p, claro = false }: { p: Pedido; claro?: boolean }) {
  const { textos, actual } = pasos(p)
  const lleno = claro ? 'bg-[#fffcdc]' : 'bg-[#1a1a1a]'
  const vacio = claro ? 'bg-[#fffcdc]/25' : 'bg-[#1a1a1a]/20'
  const enCurso = abierto(p) && actual < textos.length - 1
  return (
    <div>
      <div className="flex gap-1">
        {textos.map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 ${i < actual ? lleno : i === actual ? `${lleno} ${enCurso ? 'barra-titila' : ''}` : vacio}`} />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between gap-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
        {textos.map((t, i) => (
          <span key={t} className={i === actual ? '' : 'opacity-40'}>{t}</span>
        ))}
      </div>
    </div>
  )
}

/** Un pedido como ticket: datos a la izquierda, borde perforado y el estado a la derecha. Listo, se da vuelta: tinta sobre crema. */
function Ticket({ p, onVer }: { p: Pedido; onVer: () => void }) {
  const listo = p.estado === 'listo'
  const cerrado = !abierto(p)
  return (
    <li
      className={`relative flex ${listo ? 'barra-listo bg-[#1a1a1a] text-[#fffcdc]' : 'bg-[#fffcdc] text-[#1a1a1a]'} ${cerrado ? 'opacity-55' : ''}`}
    >
      <div className="min-w-0 flex-1 p-4">
        <p className={`font-mono text-[11px] font-bold uppercase tracking-[0.2em] ${listo ? 'text-[#f65200]' : 'text-[#1a1a1a]/70'}`}>
          {listo ? 'Listo · retiralo en la barra' : p.estado === 'entregado' ? 'Retirado' : p.estado === 'cancelado' ? 'Anulado' : 'Pedido'}
        </p>
        <p className="titulo text-5xl">#{p.numero}</p>
        <p className="mt-2 text-[14px] leading-snug">{resumen(p)}</p>
        {abierto(p) && <p className="mt-2 text-[14px] font-bold leading-snug">{leyenda(p)}</p>}
        {abierto(p) && <div className="mt-3"><Pasos p={p} claro={listo} /></div>}
      </div>
      <div className={`relative flex w-24 shrink-0 flex-col items-center justify-center gap-2 border-l-2 border-dashed p-3 ${listo ? 'border-[#fffcdc]/40' : 'border-[#1a1a1a]/40'}`}>
        <span aria-hidden className="absolute -left-2 -top-2 h-4 w-4 rounded-full bg-[#f65200]" />
        <span aria-hidden className="absolute -bottom-2 -left-2 h-4 w-4 rounded-full bg-[#f65200]" />
        {!cerrado && (
          <button onClick={onVer} className={`btn !px-2 !py-3 !text-[12px] ${listo ? '!bg-[#f65200] !text-[#1a1a1a]' : '!bg-[#1a1a1a] !text-[#fffcdc]'}`}>
            {listo ? 'Retirar' : 'Ver'}
          </button>
        )}
      </div>
    </li>
  )
}

function Tarjeta({ p, cantidad, onMas, onMenos }: { p: Producto; cantidad: number; onMas: () => void; onMenos: () => void }) {
  const pedible = p.precio !== undefined && !p.vacante
  return (
    <li className={`flex flex-col p-3 text-[#1a1a1a] ${p.vacante ? 'border-2 border-dashed border-[#1a1a1a]/40 opacity-70' : 'border-2 border-[#1a1a1a] bg-[#fffcdc]'}`}>
      <IconoProducto producto={p} className="h-14 w-14" />
      <p className="mt-3 text-[17px] font-bold leading-tight tracking-tight">{p.nombre}</p>
      {p.etiqueta && <p className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#f65200]">{p.etiqueta}</p>}
      {p.descripcion && <p className="mt-1 text-[13px] leading-snug text-[#1a1a1a]/70">{p.descripcion}</p>}
      {p.precio !== undefined && <p className="mt-0.5 font-mono text-sm">{pesos(p.precio)}</p>}
      {pedible && (
        <div className="mt-3">
          {cantidad === 0 ? (
            <button onClick={onMas} className="btn w-full !bg-[#1a1a1a] !text-[#fffcdc]">Agregar</button>
          ) : (
            <Cantidad valor={cantidad} onMas={onMas} onMenos={onMenos} nombre={p.nombre} grande />
          )}
        </div>
      )}
    </li>
  )
}

export default function Barra() {
  const { carrito, sumar, totalCarrito } = useBlur()
  const total = totalCarrito()
  const cuenta = Object.values(carrito).reduce((a, n) => a + n, 0)

  const pedidos = usePedidos((s) => s.pedidos)
  const crear = usePedidos((s) => s.crear)
  // Los abiertos, y de los cerrados solo los dos últimos: la lista no crece toda la noche.
  const visiblesPedidos = [...pedidos.filter(abierto), ...pedidos.filter((p) => !abierto(p)).slice(0, 2)]

  const [cat, setCat] = useState<'Todo' | Producto['categoria']>('Todo')
  const [abiertoPanel, setAbiertoPanel] = useState(false)
  const [verToken, setVerToken] = useState<string | null>(null)

  const productos = useCarta((s) => s.productos)
  const cargada = useCarta((s) => s.cargada)
  const errorCarta = useCarta((s) => s.error)
  const cargarCarta = useCarta((s) => s.cargar)
  useEffect(() => {
    void cargarCarta()
  }, [cargarCarta])
  const sePide = productos.some((p) => p.precio !== undefined)
  const estadoCarta = !cargada ? 'Cargando la carta…' : errorCarta ? 'No se pudo cargar la carta' : productos.length === 0 ? 'La carta todavía está vacía' : !sePide ? 'Carta borrador · todavía sin precios' : null

  const categorias = ['Todo', ...new Set(productos.map((p) => p.categoria))] as const
  const visibles = productos.filter((p) => cat === 'Todo' || p.categoria === cat)
  const verPedido = pedidos.find((p) => p.token === verToken) ?? null

  // Con el panel vacío no tiene sentido tenerlo abierto.
  useEffect(() => {
    if (cuenta === 0) setAbiertoPanel(false)
  }, [cuenta])

  const mandar = async (nombre: string) => {
    const p = await crear(carrito, nombre)
    useBlur.setState({ carrito: {} })
    setAbiertoPanel(false)
    setVerToken(p.token)
  }

  return (
    <>
    <div className="textura barra">
      <Textura tipo="pasto" suave />
      <Pagina className={cuenta > 0 ? '!pb-44' : ''}>
        <Rotulo>Pedidos</Rotulo>
        <Titulo className="mt-5">Barra</Titulo>
        {estadoCarta && <div className="mt-3"><Mock>{estadoCarta}</Mock></div>}

        {visiblesPedidos.length > 0 && (
          <section className="mt-8">
            <Rotulo>Tus pedidos</Rotulo>
            <ul className="mt-4 space-y-4">
              {visiblesPedidos.map((p) => <Ticket key={p.token} p={p} onVer={() => setVerToken(p.token)} />)}
            </ul>
          </section>
        )}

        <section className="mt-10">
          <Rotulo>Carta</Rotulo>
          {!cargada || productos.length === 0 ? null : (
          <>
          {/* Categorías fijas debajo de la barra de arriba (h-14): la carta se recorre sin perderlas. */}
          <div role="tablist" aria-label="Categorías" className="sticky top-14 z-30 -mx-4 mt-3 flex gap-2 overflow-x-auto bg-fondo px-4 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {categorias.map((c) => (
              <button
                key={c}
                role="tab"
                aria-selected={cat === c}
                onClick={() => setCat(c)}
                className={`shrink-0 border-2 border-[#1a1a1a] px-4 py-2.5 font-mono text-[12px] font-bold uppercase tracking-[0.06em] ${
                  cat === c ? 'bg-[#1a1a1a] text-[#fffcdc]' : 'text-[#1a1a1a]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          {categorias.slice(1).filter((c) => cat === 'Todo' || c === cat).map((c) => (
            <div key={c} className="mt-4">
              {cat === 'Todo' && <h3 className="mb-2 border-b-2 border-[#1a1a1a] pb-1 font-mono text-[12px] font-bold uppercase tracking-[0.2em] text-[#1a1a1a]">{c}</h3>}
              <ul className="grid grid-cols-2 gap-3">
                {visibles.filter((p) => p.categoria === c).map((p) => (
                  <Tarjeta key={p.id} p={p} cantidad={carrito[p.id] ?? 0} onMas={() => sumar(p.id, 1)} onMenos={() => sumar(p.id, -1)} />
                ))}
              </ul>
            </div>
          ))}
          </>
          )}
        </section>
      </Pagina>
    </div>

    {/* Fuera del contenedor con trazos: ese contenedor crea su propio contexto de apilamiento y
        dejaría el panel y el modal (z-50) por debajo de la barra de navegación (z-40). */}
      {cuenta > 0 && !abiertoPanel && (
        <div className="fixed inset-x-0 bottom-[calc(3rem+env(safe-area-inset-bottom,0px))] z-30 p-3">
          <button
            onClick={() => setAbiertoPanel(true)}
            style={{ background: TINTA, color: CREMA }}
            className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3 shadow-[0_6px_0_0_rgba(0,0,0,0.25)] active:translate-y-px"
          >
            <span className="flex items-center gap-3">
              <span key={cuenta} className="barra-pop flex h-8 min-w-8 items-center justify-center rounded-full bg-[#f65200] px-2 font-mono text-sm font-bold text-[#1a1a1a]">{cuenta}</span>
              <span className="font-mono text-[13px] font-bold uppercase tracking-[0.06em]">Ver pedido</span>
            </span>
            <span className="titulo text-2xl">{pesos(total)}</span>
          </button>
        </div>
      )}

      {abiertoPanel && (
        <PanelPedido carrito={carrito} total={total} onSumar={sumar} onMandar={mandar} onCerrar={() => setAbiertoPanel(false)} />
      )}

      {verPedido && <ModalPedido pedido={verPedido} onCerrar={() => setVerToken(null)} />}
    </>
  )
}

function useEscape(onCerrar: () => void) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onCerrar])
}

const ERRORES: Record<string, string> = {
  producto_no_disponible: 'Algo de tu pedido se terminó. Sacalo y probá de nuevo.',
  cantidad_invalida: 'Hasta 20 de cada cosa por pedido.',
  pedido_vacio: 'El pedido está vacío.',
}

function PanelPedido({
  carrito, total, onSumar, onMandar, onCerrar,
}: {
  carrito: Record<string, number>; total: number
  onSumar: (id: string, d: number) => void; onMandar: (nombre: string) => Promise<void>; onCerrar: () => void
}) {
  useEscape(onCerrar)
  const [nombre, setNombre] = useState(() => localStorage.getItem('blur-nombre-pedido') ?? '')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const productos = useCarta((s) => s.productos)
  const llevaCocina = Object.keys(carrito).some((id) => productos.find((p) => p.id === id)?.cocina)

  const mandar = async () => {
    setEnviando(true)
    setError('')
    try {
      localStorage.setItem('blur-nombre-pedido', nombre.trim())
      await onMandar(nombre.trim())
    } catch (e) {
      const m = e instanceof Error ? e.message : ''
      setError(ERRORES[m] ?? 'No se pudo mandar. Revisá la señal y probá de nuevo.')
      setEnviando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Tu pedido">
      <button aria-label="Cerrar" onClick={onCerrar} className="barra-vela absolute inset-0 bg-black/55" />
      <div className="barra-sube absolute inset-x-0 bottom-0 max-h-[88svh] overflow-y-auto border-t-2 border-[#1a1a1a] bg-[#fffcdc] p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] text-[#1a1a1a]">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-start justify-between">
            <p className="titulo text-4xl">Tu pedido</p>
            <button onClick={onCerrar} aria-label="Cerrar" className="h-10 w-10 border-2 border-[#1a1a1a] text-xl leading-none">×</button>
          </div>

          <ul className="mt-4">
            {Object.entries(carrito).map(([id, n]) => {
              const p = productos.find((x) => x.id === id)
              if (!p) return null
              return (
                <li key={id} className="flex items-center gap-3 border-t border-[#1a1a1a]/25 py-3">
                  <IconoProducto producto={p} className="h-10 w-10 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold tracking-tight">{p.nombre}</p>
                    <p className="font-mono text-xs">{pesos((p.precio ?? 0) * n)}</p>
                  </div>
                  <Cantidad valor={n} onMas={() => onSumar(id, 1)} onMenos={() => onSumar(id, -1)} nombre={p.nombre} />
                </li>
              )
            })}
          </ul>

          <div className="mt-2 flex items-baseline justify-between border-t-2 border-[#1a1a1a] pt-3">
            <span className="font-mono text-[12px] uppercase tracking-[0.2em]">Total</span>
            <span className="titulo text-4xl">{pesos(total)}</span>
          </div>

          <label className="mt-5 block">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.2em]">Tu nombre · para llamarte</span>
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value.slice(0, 40))}
              placeholder="Opcional"
              autoComplete="given-name"
              className="mt-1.5 w-full border-2 border-[#1a1a1a] bg-transparent px-3 py-3 text-[16px] outline-none placeholder:text-[#1a1a1a]/40"
            />
          </label>

          <p className="mt-4 text-[14px] leading-snug">
            {llevaCocina
              ? 'La barra toma tu pedido y pasa la comida a la cocina. Te avisamos acá cuando esté listo para retirar.'
              : 'La barra toma tu pedido y te avisamos acá cuando esté listo para retirar.'}
          </p>
          {error && <p role="alert" className="mt-3 border-2 border-[#1a1a1a] bg-[#f65200] p-3 font-bold">{error}</p>}

          <button onClick={mandar} disabled={enviando} className="btn mt-4 w-full !bg-[#1a1a1a] !py-4 !text-[#fffcdc]">
            {enviando ? 'Mandando…' : 'Mandar pedido'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ModalPedido({ pedido, onCerrar }: { pedido: Pedido; onCerrar: () => void }) {
  useEscape(onCerrar)
  const [src, setSrc] = useState('')
  const listo = pedido.estado === 'listo'
  useEffect(() => {
    QRCode.toDataURL(qrDe(pedido), { margin: 1, width: 480, color: { dark: TINTA, light: CREMA } }).then(setSrc)
  }, [pedido])

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-label={`Pedido ${pedido.numero}`}>
      <button aria-label="Cerrar" onClick={onCerrar} className="barra-vela fixed inset-0 bg-black/60" />
      <div className="relative flex min-h-full items-center justify-center p-5">
        <div className="barra-sube relative w-full max-w-xs bg-[#fffcdc] p-5 text-[#1a1a1a]">
          <span aria-hidden className="absolute -left-2 top-[57%] h-4 w-4 rounded-full bg-[#f65200]" />
          <span aria-hidden className="absolute -right-2 top-[57%] h-4 w-4 rounded-full bg-[#f65200]" />
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#1a1a1a]/70">
            {listo ? 'Mostralo en la barra' : 'Tu pedido'}
          </p>
          {/* El número es lo que se canta en la barra: lo más grande de la pantalla. */}
          <p className="titulo mt-1 text-7xl">#{pedido.numero}</p>
          {pedido.nombre && <p className="mt-1 text-lg font-bold">{pedido.nombre}</p>}
          {src ? <img src={src} alt="QR del pedido" className="mt-4 w-full" /> : <div className="mt-4 aspect-square bg-[#1a1a1a]/10" />}
          <div className="mt-4 border-t-2 border-dashed border-[#1a1a1a]/40 pt-4">
            <p className="text-[14px] leading-snug">{resumen(pedido)}</p>
            <p className="mt-1 font-mono text-sm font-bold">{pesos(pedido.total)}</p>
            <p className="mt-3 text-[14px] font-bold">{leyenda(pedido)}</p>
            {abierto(pedido) && <div className="mt-3"><Pasos p={pedido} /></div>}
          </div>
          <button onClick={onCerrar} className="btn mt-5 w-full !bg-[#1a1a1a] !text-[#fffcdc]">Cerrar</button>
        </div>
      </div>
    </div>
  )
}
