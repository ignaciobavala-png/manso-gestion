import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

/**
 * Comandas de BLUR (migración 055, tabla blur_pedidos): lo que usan la pantalla
 * de la barra (/admin/blur/comandas) y la de la cocina (/admin/blur/cocina).
 *
 * Los pedidos llegan por realtime; además se relee cada 15 s por si el teléfono
 * perdió la conexión un rato (en una isla pasa). Mover un pedido es
 * blur_pedido_mover(id, desde, hacia): si otro ya lo movió, no pisa nada.
 */

export type Estado = 'nuevo' | 'preparando' | 'cocinando' | 'cocina_lista' | 'listo' | 'entregado' | 'cancelado'

export interface ItemComanda {
  id: string
  nombre: string
  cantidad: number
  precio: number
  cocina: boolean
}

export interface Comanda {
  id: string
  numero: number
  nombre: string | null
  items: ItemComanda[]
  total: number
  lleva_cocina: boolean
  estado: Estado
  creado_at: string
  tomado_at: string | null
  cocinando_at: string | null
  cocina_lista_at: string | null
  listo_at: string | null
  entregado_at: string | null
  actualizado_at: string
}

export type ResultadoMover = 'ok' | 'movido' | 'error'

/** Lo que dice el cartel de abajo cuando un toque no se pudo aplicar. */
export const textoFallo = (numero: number, r: ResultadoMover) =>
  r === 'movido' ? `#${numero} ya lo había movido otra persona.` : `No se pudo mover #${numero}: revisá la señal y probá de nuevo.`

const COLUMNAS =
  'id, numero, nombre, items, total, lleva_cocina, estado, creado_at, tomado_at, cocinando_at, cocina_lista_at, listo_at, entregado_at, actualizado_at'

/** Una noche de festival entra holgada en 14 h; lo de ayer no ensucia la pantalla. */
const VENTANA_MS = 14 * 60 * 60 * 1000

export function useComandas() {
  const [comandas, setComandas] = useState<Comanda[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [enVivo, setEnVivo] = useState(false)
  // Cada lectura lleva un número: si una vieja contesta después de una nueva
  // (señal mala, ráfaga de realtime), se descarta y no pisa datos más frescos.
  const turno = useRef(0)

  const cargar = useCallback(async () => {
    const mio = ++turno.current
    const desde = new Date(Date.now() - VENTANA_MS).toISOString()
    const { data, error: e } = await supabase
      .from('blur_pedidos')
      .select(COLUMNAS)
      .gte('creado_at', desde)
      // Las MÁS NUEVAS primero: si la noche pasa el tope, lo que se corta son las
      // viejas, nunca las que la cocina todavía tiene que atender. Con el tope
      // en orden ascendente (y la caja cargando bebidas) las últimas quedaban
      // afuera de todas las pantallas.
      .order('creado_at', { ascending: false })
      .limit(1000)
    if (mio !== turno.current) return
    if (e) {
      setError('No se pudieron leer los pedidos. Reintentando…')
    } else {
      setError('')
      setComandas(((data ?? []) as Comanda[]).reverse().map((c) => ({ ...c, total: Number(c.total) })))
    }
    setCargando(false)
  }, [])

  useEffect(() => {
    // Primera lectura fuera del cuerpo del efecto: el resultado llega por callback.
    const t0 = setTimeout(() => void cargar(), 0)
    const canal = supabase
      .channel(`blur_pedidos_${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'blur_pedidos' }, () => void cargar())
      .subscribe((estado) => setEnVivo(estado === 'SUBSCRIBED'))
    const t = setInterval(() => void cargar(), 15000)
    const alVolver = () => document.visibilityState === 'visible' && void cargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearTimeout(t0)
      clearInterval(t)
      document.removeEventListener('visibilitychange', alVolver)
      void supabase.removeChannel(canal)
    }
  }, [cargar])

  /**
   * Mueve el pedido. Cambia la pantalla al toque y después confirma con la base.
   * 'movido': otra persona lo cambió antes; 'error': no hubo respuesta (señal).
   */
  const mover = useCallback(
    async (c: Comanda, hacia: Estado): Promise<ResultadoMover> => {
      const antes = c.estado
      // Una lectura que ya estaba en camino traería el estado viejo: se descarta.
      turno.current++
      setComandas((prev) => prev.map((x) => (x.id === c.id ? { ...x, estado: hacia, actualizado_at: new Date().toISOString() } : x)))
      const { data, error: e } = await supabase.rpc('blur_pedido_mover', { p_id: c.id, p_desde: antes, p_hacia: hacia })
      if (e || data !== true) {
        await cargar()
        return e ? 'error' : 'movido'
      }
      return 'ok'
    },
    [cargar],
  )

  return { comandas, cargando, error, enVivo, mover, recargar: cargar }
}

/**
 * Tablero de pantalla fija: en la cocina y en la barra nadie scrollea (manos
 * ocupadas). Mide el lugar que queda desde donde empieza el tablero hasta la
 * barra de navegación de abajo; cada pantalla decide cuántas comandas entran
 * y las que no, las cuenta en vez de apilarlas hacia abajo.
 */
export function useTablero() {
  // Callback ref (setEl): el efecto vuelve a medir si el elemento cambia.
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [caja, setCaja] = useState({ ancho: 0, alto: 0 })
  useEffect(() => {
    if (!el) return
    const medir = () => {
      const r = el.getBoundingClientRect()
      const barra = document.querySelector('[data-barra-abajo]')
      const abajo = barra ? barra.getBoundingClientRect().height : 0
      const alto = Math.max(220, Math.floor(window.innerHeight - (r.top + window.scrollY) - abajo - 12))
      const ancho = Math.floor(r.width)
      setCaja((c) => (c.ancho === ancho && c.alto === alto ? c : { ancho, alto }))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    ro.observe(document.body)
    window.addEventListener('resize', medir)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', medir)
    }
  }, [el])
  return [setEl, caja] as const
}

/** Reloj que avanza cada `ms`: para los minutos de espera de cada comanda. */
export function useAhora(ms = 15000) {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return ahora
}

export const minutosDesde = (iso: string | null, ahora: number) =>
  iso ? Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000)) : 0

/** La pantalla no se apaga mientras está abierta (si el navegador deja). */
export function usePantallaEncendida() {
  useEffect(() => {
    type Lock = { release: () => Promise<void> }
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock
    if (!wl) return
    let lock: Lock | null = null
    const pedir = () => {
      if (document.visibilityState === 'visible') wl.request('screen').then((l) => (lock = l)).catch(() => {})
    }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => {
      document.removeEventListener('visibilitychange', pedir)
      void lock?.release().catch(() => {})
    }
  }, [])
}

let audio: AudioContext | null = null

/** El sonido ya se habilitó en esta pestaña (sigue valiendo al pasar de Comandas a Cocina). */
export const sonidoActivo = () => audio?.state === 'running'

/** Habilita el sonido: el navegador lo exige después de un toque. */
export function activarSonido() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return false
  audio ??= new AC()
  void audio.resume()
  return true
}

/** "Ding-ding" de comanda nueva, más vibración. Sin sonido habilitado, solo vibra. */
export function campana() {
  try {
    navigator.vibrate?.([180, 90, 180])
  } catch {
    // sin vibración
  }
  if (!audio || audio.state !== 'running') return
  const t0 = audio.currentTime
  for (const [i, f] of [1318.5, 1760].entries()) {
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.type = 'sine'
    o.frequency.value = f
    const t = t0 + i * 0.16
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
    o.connect(g).connect(audio.destination)
    o.start(t)
    o.stop(t + 0.65)
  }
}

/**
 * Suena cuando aparece un id nuevo en la lista (no en la primera carga).
 * Sirve para "entró una comanda" en la barra y en la cocina.
 */
export function useCampanaAlLlegar(ids: string[]) {
  const vistos = useRef<Set<string> | null>(null)
  const clave = ids.join(',')
  useEffect(() => {
    const actuales = new Set(clave ? clave.split(',') : [])
    if (vistos.current && [...actuales].some((id) => !vistos.current!.has(id))) campana()
    vistos.current = new Set([...(vistos.current ?? []), ...actuales])
  }, [clave])
}
