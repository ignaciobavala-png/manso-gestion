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
  vales: Record<TipoVale, { total: number; usados: number }>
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
  return data as EstadoVales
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

export type ValesDeEntrada = Record<TipoVale, { total: number; usados: number }>

/** Vales de las entradas de estos tokens (público, para Mi entrada). Las que
 *  no traen vales no aparecen. null si falló la consulta. */
export async function valesPorToken(tokens: string[]): Promise<Map<string, ValesDeEntrada> | null> {
  if (tokens.length === 0) return new Map()
  const { data, error } = await supabase.rpc('vales_por_token', { p_tokens: tokens.slice(0, 50) })
  if (error) return null
  type Fila = { token: string } & Record<`${TipoVale}_total` | `${TipoVale}_usados`, number>
  return new Map(((data ?? []) as Fila[]).map(f => [f.token, {
    comida: { total: f.comida_total, usados: f.comida_usados },
    bebida: { total: f.bebida_total, usados: f.bebida_usados },
    trago: { total: f.trago_total, usados: f.trago_usados },
  }]))
}
