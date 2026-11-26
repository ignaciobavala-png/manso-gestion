import { supabase } from './supabase'

/**
 * Vales de comida, bebida y trago que trae una entrada (migración 052).
 * El tipo de entrada dice cuántos; cada QR recibe los suyos y en la barra se
 * canjean de a uno con canjear_vale().
 */

export type TipoVale = 'comida' | 'bebida' | 'trago'

export const TIPOS_VALE: { tipo: TipoVale; emoji: string; singular: string; plural: string; ayuda: string }[] = [
  { tipo: 'trago', emoji: '🍸', singular: 'trago', plural: 'tragos', ayuda: 'con alcohol' },
  { tipo: 'bebida', emoji: '🥤', singular: 'bebida', plural: 'bebidas', ayuda: 'agua o gaseosa' },
  { tipo: 'comida', emoji: '🍔', singular: 'comida', plural: 'comidas', ayuda: '' },
]

export interface ValesCantidad {
  comida: number
  bebida: number
  trago: number
}

/** "1 trago · 1 bebida". Vacío si no trae vales. */
export function textoVales(v: ValesCantidad): string {
  return TIPOS_VALE
    .filter(t => v[t.tipo] > 0)
    .map(t => `${v[t.tipo]} ${v[t.tipo] === 1 ? t.singular : t.plural}`)
    .join(' · ')
}

export interface EstadoVales {
  registration_id: string
  nombre: string
  tipo_nombre: string | null
  pack_pos: number | null
  pack_size: number | null
  event_id: string
  evento: string | null
  used_at: string | null
  vendida: boolean
  is_banned: boolean
  /** Lo que eligió al sacar la entrada (migración 053). Vacío si no había opciones. */
  eleccion: EleccionVales
  vales: Record<TipoVale, { total: number; usados: number }>
}

/** Opciones de un vale para elegir al sacar la entrada: {"comida": ["Tacos…"]}. */
export type OpcionesVales = Partial<Record<TipoVale, string[]>>
/** Lo que eligió cada QR: {"comida": "Tacos…", "bebida": "Vino"}. */
export type EleccionVales = Partial<Record<TipoVale, string>>

/** Sólo las listas con algo para elegir (2 o más), sin vacíos ni repetidos. */
export function limpiarOpciones(raw: unknown): OpcionesVales {
  const out: OpcionesVales = {}
  if (!raw || typeof raw !== 'object') return out
  for (const { tipo } of TIPOS_VALE) {
    const lista = (raw as Record<string, unknown>)[tipo]
    if (!Array.isArray(lista)) continue
    const limpia = [...new Set(lista.map(o => String(o).trim()).filter(Boolean))]
    if (limpia.length >= 2) out[tipo] = limpia
  }
  return out
}

/** Mensaje legible de un error de las RPC de vales ('codigo: detalle'). */
export function mensajeErrorVale(error: { message?: string } | null): string {
  const msg = error?.message ?? ''
  const detalle = msg.includes(': ') ? msg.slice(msg.indexOf(': ') + 2) : msg
  return detalle ? detalle.charAt(0).toUpperCase() + detalle.slice(1) : 'No se pudo conectar. Probá de nuevo.'
}

export async function estadoVales(token: string): Promise<EstadoVales> {
  const { data, error } = await supabase.rpc('vales_estado', { p_token: token })
  if (error) throw new Error(mensajeErrorVale(error))
  const estado = data as EstadoVales
  return { ...estado, eleccion: estado.eleccion ?? {} }
}

export async function canjearVale(token: string, tipo: TipoVale): Promise<{ canje_id: string; quedan: number }> {
  const { data, error } = await supabase.rpc('canjear_vale', { p_token: token, p_tipo: tipo })
  if (error) throw new Error(mensajeErrorVale(error))
  return data as { canje_id: string; quedan: number }
}

export async function deshacerCanje(canjeId: string): Promise<void> {
  const { error } = await supabase.rpc('deshacer_canje_vale', { p_canje_id: canjeId })
  if (error) throw new Error(mensajeErrorVale(error))
}

export type ValesDeEntrada = Record<TipoVale, { total: number; usados: number }> & { eleccion: EleccionVales }

/** Vales de las entradas de estos tokens (público, para Mi entrada). Las que
 *  no traen vales no aparecen. null si falló la consulta. */
export async function valesPorToken(tokens: string[]): Promise<Map<string, ValesDeEntrada> | null> {
  if (tokens.length === 0) return new Map()
  const lote = tokens.slice(0, 50)
  const [{ data, error }, { data: elegidas }] = await Promise.all([
    supabase.rpc('vales_por_token', { p_tokens: lote }),
    // Aparte (migración 053): si falla, los vales se muestran igual sin la elección.
    supabase.rpc('eleccion_por_token', { p_tokens: lote }),
  ])
  if (error) return null
  const eleccionPorToken = new Map(((elegidas ?? []) as { token: string; eleccion: EleccionVales }[]).map(e => [e.token, e.eleccion]))
  type Fila = { token: string } & Record<`${TipoVale}_total` | `${TipoVale}_usados`, number>
  return new Map(((data ?? []) as Fila[]).map(f => [f.token, {
    comida: { total: f.comida_total, usados: f.comida_usados },
    bebida: { total: f.bebida_total, usados: f.bebida_usados },
    trago: { total: f.trago_total, usados: f.trago_usados },
    eleccion: eleccionPorToken.get(f.token) ?? {},
  }]))
}

export interface PedidoVale {
  tipo: TipoVale
  opcion: string
  pedidos: number
  entregados: number
}

/** Cuántos de cada opción se pidieron en el evento y cuántos ya salieron. */
export async function pedidosVales(eventId: string): Promise<PedidoVale[]> {
  const { data, error } = await supabase.rpc('vales_pedidos', { p_event_id: eventId })
  if (error) throw new Error(mensajeErrorVale(error))
  return (data ?? []) as PedidoVale[]
}
