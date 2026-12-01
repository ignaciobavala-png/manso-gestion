import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ID_LLEGADA, MAPA_H, MAPA_SRC, MAPA_W, type Punto } from '../lib/mapa'

/**
 * Mapa recorrible del predio: se arrastra con el dedo, se acerca con pellizco (o rueda), los
 * lugares son tocables y "Ir acá" marca un destino con una ruta punteada.
 *
 * El dibujo es el del equipo de diseño (una imagen con los rótulos ya puestos). Encima van solo
 * zonas tocables, invisibles, sobre cada rótulo; la que se elige se resalta. La geometría de los
 * lugares sale de lib/mapa.ts: este componente no sabe cómo es el predio.
 */

interface Vista { s: number; x: number; y: number }

/** Zoom mínimo: el mapa entero a la vista (el diseño completo, como lo pensaron). */
const minimo = (w: number, h: number) => Math.min(w / MAPA_W, h / MAPA_H)

const ZOOM_MAX = 4 // veces el zoom mínimo
const ENFOQUE = 1.8 // al elegir un lugar se acerca hasta, como mínimo, este múltiplo del zoom mínimo
const TOQUE = 44 // px: lado mínimo de una zona tocable

interface Props {
  puntos: Punto[]
  seleccionado: string | null
  onSelect: (id: string | null) => void
  destino: string | null
  /** Se dibuja encima del mapa (la ficha del punto, avisos). Debe llevar `data-ignora`. */
  children?: ReactNode
}

export function MapaIsla({ puntos, seleccionado, onSelect, destino, children }: Props) {
  const caja = useRef<HTMLDivElement>(null)
  const [tam, setTam] = useState({ w: 0, h: 0 })
  const [vista, setVista] = useState<Vista>({ s: 0.5, x: 0, y: 0 })
  const iniciado = useRef(false)
  const punteros = useRef(new Map<number, { x: number; y: number }>())
  const arrastro = useRef(false)

  /** Sin zoom fuera de rango; si el mapa es más chico que la caja en un eje, se centra. */
  const acotar = useCallback((v: Vista, w: number, h: number): Vista => {
    const min = minimo(w, h)
    const s = Math.min(Math.max(v.s, min), min * ZOOM_MAX)
    return {
      s,
      x: MAPA_W * s <= w ? (w - MAPA_W * s) / 2 : Math.min(0, Math.max(w - MAPA_W * s, v.x)),
      // Abajo sobra media caja de margen: los lugares del fondo tienen que poder subir por encima de la ficha.
      y: MAPA_H * s <= h ? (h - MAPA_H * s) / 2 : Math.min(0, Math.max(h - MAPA_H * s - h * 0.5, v.y)),
    }
  }, [])

  /** Vista inicial: el mapa entero, centrado. */
  const centrada = useCallback((w: number, h: number) => acotar({ s: minimo(w, h), x: 0, y: 0 }, w, h), [acotar])

  useEffect(() => {
    const el = caja.current
    if (!el) return
    const medir = () => {
      const { width: w, height: h } = el.getBoundingClientRect()
      setTam({ w, h })
      // Se lee antes: el updater corre después y vería la marca ya cambiada.
      const primera = !iniciado.current
      setVista((v) => (primera ? centrada(w, h) : acotar(v, w, h)))
      if (w && h) iniciado.current = true
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [acotar, centrada])

  /** Acerca/aleja conservando fijo el punto (cx, cy) de la caja. */
  const zoomEn = useCallback((v: Vista, factor: number, cx: number, cy: number, w: number, h: number): Vista => {
    const min = minimo(w, h)
    const s = Math.min(Math.max(v.s * factor, min), min * ZOOM_MAX)
    const f = s / v.s
    return acotar({ s, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f }, w, h)
  }, [acotar])

  // Elegir un lugar (tocándolo o desde la lista) lo trae a la vista, en la parte de arriba:
  // la ficha ocupa la de abajo.
  useEffect(() => {
    const el = caja.current
    const p = puntos.find((q) => q.id === seleccionado)
    if (!el || !p) return
    const { width: w, height: h } = el.getBoundingClientRect()
    if (!w || !h) return
    setVista((v) => {
      const s = Math.max(v.s, minimo(w, h) * ENFOQUE)
      return acotar({ s, x: w / 2 - p.x * s, y: h * 0.3 - p.y * s }, w, h)
    })
    // Solo cuando cambia la elección: mover el mapa a mano no tiene que volver a centrarlo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionado])

  // La rueda necesita un listener no pasivo para poder frenar el scroll de la página.
  useEffect(() => {
    const el = caja.current
    if (!el) return
    const rueda = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      setVista((v) => zoomEn(v, Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top, r.width, r.height))
    }
    el.addEventListener('wheel', rueda, { passive: false })
    return () => el.removeEventListener('wheel', rueda)
  }, [zoomEn])

  const bajar = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-ignora]')) return
    caja.current?.setPointerCapture(e.pointerId)
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    arrastro.current = false
  }

  const mover = (e: React.PointerEvent) => {
    const previo = punteros.current.get(e.pointerId)
    if (!previo) return
    const antes = [...punteros.current.values()].map((p) => ({ ...p }))
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const ahora = [...punteros.current.values()]
    const r = caja.current!.getBoundingClientRect()

    if (ahora.length === 1) {
      const dx = e.clientX - previo.x
      const dy = e.clientY - previo.y
      if (Math.abs(dx) + Math.abs(dy) > 0) arrastro.current = arrastro.current || Math.abs(dx) + Math.abs(dy) > 2
      setVista((v) => acotar({ ...v, x: v.x + dx, y: v.y + dy }, r.width, r.height))
    } else {
      const [a0, b0] = antes
      const [a1, b1] = ahora
      const d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y) || 1
      const d1 = Math.hypot(a1.x - b1.x, a1.y - b1.y)
      const c0 = { x: (a0.x + b0.x) / 2 - r.left, y: (a0.y + b0.y) / 2 - r.top }
      const c1 = { x: (a1.x + b1.x) / 2 - r.left, y: (a1.y + b1.y) / 2 - r.top }
      arrastro.current = true
      setVista((v) => {
        const z = zoomEn(v, d1 / d0, c0.x, c0.y, r.width, r.height)
        return acotar({ ...z, x: z.x + (c1.x - c0.x), y: z.y + (c1.y - c0.y) }, r.width, r.height)
      })
    }
  }

  const soltar = (e: React.PointerEvent) => {
    if (!punteros.current.delete(e.pointerId)) return
    // Un toque sobre el mapa vacío cierra la ficha.
    if (punteros.current.size === 0 && !arrastro.current) onSelect(null)
  }

  const llegada = puntos.find((p) => p.id === ID_LLEGADA)
  const meta = destino ? puntos.find((p) => p.id === destino) : undefined
  const hayRuta = !!(llegada && meta && meta.id !== ID_LLEGADA && meta.tipo !== 'muelle')

  const zoomBoton = (factor: number) =>
    setVista((v) => zoomEn(v, factor, tam.w / 2, tam.h / 2, tam.w, tam.h))

  const CTL =
    'flex h-9 w-9 items-center justify-center border border-[#1a1a1a] bg-[#eaeaea] font-mono text-lg font-bold text-[#1a1a1a] active:bg-[#fffcdc]'

  return (
    <div
      ref={caja}
      onPointerDown={bajar}
      onPointerMove={mover}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      className="relative aspect-[5/4] max-h-[82svh] w-full cursor-grab touch-none select-none overflow-hidden border border-linea bg-[#e1532b] active:cursor-grabbing"
      role="application"
      aria-label="Mapa del predio. Arrastrá para recorrerlo y pellizcá para acercar."
    >
      <div
        style={{
          position: 'absolute', left: 0, top: 0, width: MAPA_W, height: MAPA_H,
          transformOrigin: '0 0', transform: `translate3d(${vista.x}px, ${vista.y}px, 0) scale(${vista.s})`,
        }}
      >
        <img
          src={`${import.meta.env.BASE_URL}${MAPA_SRC}`}
          width={MAPA_W}
          height={MAPA_H}
          alt="Vista aérea del predio con los lugares del festival"
          draggable={false}
          style={{ display: 'block', maxWidth: 'none' }}
        />
        {hayRuta && llegada && meta && (
          <svg width={MAPA_W} height={MAPA_H} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }} aria-hidden>
            <line
              x1={llegada.x} y1={llegada.y} x2={meta.x} y2={meta.y}
              stroke="#1a1a1a" strokeWidth="9" strokeLinecap="round" vectorEffect="non-scaling-stroke"
            />
            <line
              x1={llegada.x} y1={llegada.y} x2={meta.x} y2={meta.y}
              stroke="#ffa7fe" strokeWidth="5" strokeDasharray="10 9" strokeLinecap="round"
              vectorEffect="non-scaling-stroke" className="mapa-ruta"
            />
          </svg>
        )}
      </div>

      {/* Zonas tocables sobre cada rótulo: HTML encima, para que midan lo suficiente con cualquier zoom. */}
      {tam.w > 0 &&
        puntos.map((p) => {
          const px = p.x * vista.s + vista.x
          const py = p.y * vista.s + vista.y
          if (px < -80 || py < -40 || px > tam.w + 80 || py > tam.h + 40) return null
          const ancho = Math.max(p.w * vista.s, TOQUE)
          const alto = Math.max(34 * vista.s, TOQUE)
          const activo = seleccionado === p.id
          const esMeta = destino === p.id
          return (
            <button
              key={p.id}
              data-ignora
              onClick={() => onSelect(activo ? null : p.id)}
              aria-label={p.nombre}
              aria-pressed={activo}
              style={{ left: px - ancho / 2, top: py - alto / 2, width: ancho, height: alto }}
              className={`absolute z-10 border-2 ${
                activo ? 'z-20 border-[#fffcdc] bg-[#f65200]/30 shadow-[0_0_0_2px_#1a1a1a]' : 'border-transparent'
              } ${esMeta ? 'mapa-meta' : ''}`}
            />
          )
        })}

      <div data-ignora className="absolute bottom-3 left-3 z-20 flex gap-1.5">
        <button type="button" className={CTL} onClick={() => zoomBoton(1.5)} aria-label="Acercar">+</button>
        <button type="button" className={CTL} onClick={() => zoomBoton(1 / 1.5)} aria-label="Alejar">−</button>
        <button type="button" className={`${CTL} text-[11px]`} onClick={() => setVista(centrada(tam.w, tam.h))} aria-label="Volver a centrar">◎</button>
      </div>

      {children}
    </div>
  )
}
