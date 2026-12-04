import { supabase } from './supabase'

/**
 * Credenciales del staff (panel BLUR › Staff): entradas a $0 con un tipo de
 * entrada propio por grupo. Son entradas de verdad para la puerta (el lector
 * las valida como cualquier otra), pero no son ventas: Ana pidió que no
 * aparezcan en la venta de entradas para no confundir.
 *
 * Se reconocen por el nombre del tipo. Estos nombres quedan reservados: un
 * tipo que se venda no puede llamarse así, o desaparece de las listas.
 */
export const TIPOS_STAFF = ['ORGANIZACIÓN', 'ARTISTA'] as const

const NOMBRES = new Set<string>(TIPOS_STAFF)

export const esStaff = (r: { ticket_type_nombre?: string | null }) =>
  !!r.ticket_type_nombre && NOMBRES.has(r.ticket_type_nombre)

/**
 * Credenciales del staff vigentes por evento, para descontarlas de las
 * "vendidas" de event_ticket_counts (que las cuenta: para el cupo del evento
 * siguen ocupando lugar).
 */
export async function staffPorEvento(eventIds: string[]): Promise<Record<string, number>> {
  if (eventIds.length === 0) return {}
  const { data } = await supabase
    .from('event_ticket_type_counts')
    .select('event_id, vendidas')
    .in('event_id', eventIds)
    .in('ticket_type_nombre', [...TIPOS_STAFF])
  const out: Record<string, number> = {}
  for (const d of data ?? []) out[d.event_id] = (out[d.event_id] ?? 0) + d.vendidas
  return out
}
