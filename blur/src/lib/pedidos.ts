import { useEffect } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clic, vibrar } from './sonido'

/**
 * Pedidos reales de la Barra (migración 055 de Gestión, tabla blur_pedidos).
 *
 * El teléfono guarda solo el token de cada pedido: con él pregunta el estado a
 * blur_pedidos_por_token(). La barra y la cocina lo mueven desde Gestión
 * (/admin/blur/comandas y /admin/blur/cocina). El cobro no pasa por acá.
 */

const URL_BASE = (import.meta.env.VITE_GESTION_URL ?? import.meta.env.VITE_SUPABASE_URL) as string | undefined
const KEY = (import.meta.env.VITE_GESTION_ANON_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

export type Estado = 'nuevo' | 'preparando' | 'cocinando' | 'cocina_lista' | 'listo' | 'entregado' | 'cancelado'

export interface Item {
  id: string
  nombre: string
  cantidad: number
  precio: number
  cocina: boolean
}

export interface Pedido {
  token: string
  numero: number
  nombre: string | null
  items: Item[]
  total: number
  lleva_cocina: boolean
  estado: Estado
  creado_at: string
  listo_at: string | null
}

/** Sigue cambiando: hay que seguir preguntando. */
export const abierto = (p: Pedido) => p.estado !== 'entregado' && p.estado !== 'cancelado'

/** Los pasos que ve la persona. Con comida suma la cocina. */
export function pasos(p: Pedido): { textos: string[]; actual: number } {
  if (p.lleva_cocina) {
    const textos = ['Recibido', 'Va a cocina', 'Cocinando', 'Listo']
    const actual = { nuevo: 0, preparando: 1, cocinando: 2, cocina_lista: 2, listo: 3, entregado: 3, cancelado: 0 }[p.estado]
    return { textos, actual }
  }
  const textos = ['Recibido', 'Preparando', 'Listo']
  const actual = { nuevo: 0, preparando: 1, cocinando: 1, cocina_lista: 1, listo: 2, entregado: 2, cancelado: 0 }[p.estado]
  return { textos, actual }
}

/** Una línea que dice qué está pasando, en palabras de la barra. */
export function leyenda(p: Pedido): string {
  switch (p.estado) {
    case 'nuevo':
      return 'Esperando que la barra lo tome'
    case 'preparando':
      return p.lleva_cocina ? 'La barra lo pasó a la cocina' : 'Lo están preparando'
    case 'cocinando':
      return 'Tu comida está en el fuego'
    case 'cocina_lista':
      return 'La comida salió de la cocina, ya casi'
    case 'listo':
      return 'Está listo: pasá a buscarlo por la barra'
    case 'entregado':
      return 'Retirado'
    case 'cancelado':
      return 'Se anuló. Si no sabés por qué, preguntá en la barra'
  }
}

async function rpc<T>(fn: string, body: unknown): Promise<T> {
  if (!URL_BASE || !KEY) throw new Error('sin_base')
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { message?: string } | null
    throw new Error(err?.message ?? `rpc ${res.status}`)
  }
  return (await res.json()) as T
}

/** Hay una consulta de estado en camino. */
let enCurso = false

interface PedidosState {
  /** Tokens de los pedidos de este teléfono, el más nuevo primero. Lo único que se guarda. */
  tokens: string[]
  pedidos: Pedido[]
  /** Pedido que acaba de quedar listo (o que se anuló): la pantalla lo anuncia hasta que lo cierran. */
  aviso: { numero: number; tipo: 'listo' | 'cancelado' } | null
  cerrarAviso: () => void
  crear: (carrito: Record<string, number>, nombre: string) => Promise<Pedido>
  actualizar: () => Promise<void>
}

export const usePedidos = create<PedidosState>()(
  persist(
    (set, get) => ({
      tokens: [],
      pedidos: [],
      aviso: null,
      cerrarAviso: () => set({ aviso: null }),

      crear: async (carrito, nombre) => {
        const items = Object.entries(carrito).map(([id, cantidad]) => ({ id, cantidad }))
        const [fila] = await rpc<{ token: string; numero: number }[]>('blur_pedido_crear', { p_items: items, p_nombre: nombre || null })
        set((s) => ({ tokens: [fila.token, ...s.tokens].slice(0, 20) }))
        await get().actualizar()
        const p = get().pedidos.find((x) => x.token === fila.token)
        if (!p) throw new Error('sin_respuesta')
        return p
      },

      actualizar: async () => {
        // Con señal mala una consulta puede tardar más que el intervalo: no se
        // larga otra encima, así una respuesta vieja no pisa a una nueva (y no
        // vuelve a avisar "listo" dos veces).
        if (enCurso) return
        enCurso = true
        try {
          const { tokens, pedidos: antes } = get()
          if (tokens.length === 0) return
          const filas = await rpc<Pedido[]>('blur_pedidos_por_token', { p_tokens: tokens })
          const pedidos = filas.map((f) => ({ ...f, total: Number(f.total) }))
          // Si uno cambió a "listo" o "anulado" desde la última vez, se avisa fuerte.
          const cambio = (estado: Estado) =>
            pedidos.find((p) => p.estado === estado && antes.some((a) => a.token === p.token && a.estado !== estado))
          const listo = cambio('listo')
          const anulado = listo ? undefined : cambio('cancelado')
          const aviso = listo ? { numero: listo.numero, tipo: 'listo' as const } : anulado ? { numero: anulado.numero, tipo: 'cancelado' as const } : null
          set({ pedidos, ...(aviso ? { aviso } : {}) })
          if (aviso) {
            vibrar(aviso.tipo === 'listo' ? [250, 120, 250, 120, 400] : [500])
            clic()
          }
        } finally {
          enCurso = false
        }
      },
    }),
    {
      name: 'blur-pedidos',
      partialize: (s) => ({ tokens: s.tokens, pedidos: s.pedidos }),
    },
  ),
)

/**
 * Pregunta el estado cada pocos segundos mientras haya algún pedido abierto y la
 * pantalla esté a la vista. Va montado en el Shell: el aviso de "listo" llega
 * aunque la persona esté mirando el line up.
 */
export function useSeguirPedidos() {
  const hayAbiertos = usePedidos((s) => s.tokens.length > 0 && (s.pedidos.length === 0 || s.pedidos.some(abierto)))
  const actualizar = usePedidos((s) => s.actualizar)

  useEffect(() => {
    if (!hayAbiertos) return
    let t: ReturnType<typeof setInterval> | undefined
    const tick = () => void actualizar().catch(() => {})
    const arrancar = () => {
      clearInterval(t)
      if (document.visibilityState !== 'visible') return
      tick()
      t = setInterval(tick, 4000)
    }
    arrancar()
    document.addEventListener('visibilitychange', arrancar)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', arrancar)
    }
  }, [hayAbiertos, actualizar])
}
