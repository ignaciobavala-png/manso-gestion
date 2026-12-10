/// <reference types="node" />
import type { SupabaseClient } from '@supabase/supabase-js'
import { Resend } from 'resend'
import { qrPngBase64 } from './qrPng'
import { asuntoMail, htmlMailEntradas } from './mailEntradaHtml'

// Mail con el QR de cada entrada. Única puerta de envío: la usan el registro
// por transferencia (al emitir la entrada) y los dos caminos de Mercado
// Pago (webhook y pantalla de retorno, cuando el pago queda aprobado).
//
// Nunca hace fallar a quien la llama: el mail es un respaldo, no la entrega.
// La entrada ya está en la base y en el dispositivo, así que un Resend caído
// no puede convertirse en "no pude registrarme" ni en un webhook que MP
// reintente para siempre.

/** Qué entradas mandar: las de una persona en un evento, o las de una orden de MP. */
export type AlcanceMail =
  /** soloVerificadas: sólo las de pago confirmado (el botón de Invitados lo usa). */
  | { eventId: string; email: string; soloVerificadas?: boolean }
  | { mpExternalReference: string }

/**
 * Filtro PostgREST espejo de public.entrada_vendida (039), sin la parte de
 * is_banned (va aparte): sin provider, de transferencia, o pagada. MP y la
 * web sin pagar quedan afuera.
 */
export const FILTRO_VENDIDA =
  'payment_provider.is.null,payment_provider.not.in.(mercadopago,web),payment_verified.eq.true'

/**
 * Si el comprador puede tener el QR (mail, reenvío, recordatorio, "Mi
 * entrada"). Más estricto que FILTRO_VENDIDA: en un evento pago hace falta
 * el pago verificado, sea cual sea el medio. Una transferencia sin revisar
 * ocupa cupo (entrada_vendida) pero no da QR: si no, cualquiera sube una
 * imagen cualquiera como comprobante y entra.
 *
 * Espejo de public.entrada_con_qr (migración 060).
 */
export function daQr(eventoPago: boolean | null, pagoVerificado: boolean | null): boolean {
  return eventoPago !== true || pagoVerificado === true
}

export interface FilaReclamada {
  id: string
  name: string
  token: string
  email: string
  event_id: string
}

export async function enviarMailEntradas(
  supabase: SupabaseClient,
  alcance: AlcanceMail,
  baseUrl: string
): Promise<{ enviadas: number } | { error: string }> {
  try {
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) return { error: 'Falta RESEND_API_KEY' }

    const filas = await reclamar(supabase, alcance)
    if (filas.length === 0) return { enviadas: 0 }

    // Tope de espera: el registro por transferencia espera este envío, y un
    // Resend colgado no puede colgar la emisión de la entrada. Si vence, la
    // marca queda puesta: el mail puede haber salido igual.
    let vencio = false
    const tope = new Promise<never>((_, rechazar) =>
      setTimeout(() => { vencio = true; rechazar(new Error('resend: sin respuesta en 8 s')) }, 8000)
    )

    try {
      await Promise.race([mandar(supabase, filas, apiKey, baseUrl), tope])
      return { enviadas: filas.length }
    } catch (err) {
      if (vencio) throw err
      // Se suelta la marca para que el próximo intento (otra notificación de
      // MP, la pantalla de retorno, un nuevo registro) lo vuelva a probar.
      await supabase
        .from('ticket_registrations')
        .update({ qr_mail_enviado_at: null })
        .in('id', filas.map(f => f.id))
      throw err
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[mail-entradas]', msg)
    return { error: msg }
  }
}

/**
 * Marca como enviadas las filas pendientes y las devuelve, en un solo
 * UPDATE ... RETURNING. Si dos llamadas compiten (webhook y retorno a la
 * vez), Postgres serializa por fila y la segunda no encuentra nada.
 *
 * Sólo entradas que valen: no rechazadas, y si son de MP, con el pago
 * aprobado (espejo de public.entrada_vendida). Una reserva de checkout
 * abierta no tiene que recibir un QR.
 *
 * Y sólo las de Gestión: las vendidas por la web (origen 'web', migración
 * 039) reciben el mail de la web, con la identidad del festival. Sin este
 * filtro, el registro por transferencia —que reclama por evento + email—
 * le mandaría también las de la web a quien compró en los dos lados.
 */
async function reclamar(supabase: SupabaseClient, alcance: AlcanceMail): Promise<FilaReclamada[]> {
  let q = supabase
    .from('ticket_registrations')
    .update({ qr_mail_enviado_at: new Date().toISOString() })
    .is('qr_mail_enviado_at', null)
    .not('is_banned', 'is', true)
    .eq('origen', 'gestion')
    .or(FILTRO_VENDIDA)

  // Una transferencia sin verificar cuenta como vendida, pero no recibe QR a
  // mano: el QR sale cuando alguien confirma el pago.
  if ('eventId' in alcance && alcance.soloVerificadas) q = q.eq('payment_verified', true)

  q = 'mpExternalReference' in alcance
    ? q.eq('mp_external_reference', alcance.mpExternalReference)
    : q.eq('event_id', alcance.eventId).eq('email', alcance.email.toLowerCase().trim())

  const { data, error } = await q.select('id, name, token, email, event_id')
  if (error) throw new Error(`reclamar: ${error.message}`)
  return (data ?? []) as FilaReclamada[]
}

/** La dirección de un evento: la suya si la tiene, si no la de Manso. Es la
 *  misma regla que direccionDelEvento en src/lib/entradasStorage.ts. */
function direccionDelEvento(propia: string | null | undefined, general: string | null | undefined): string | null {
  return propia?.trim() || general?.trim() || null
}

/**
 * El botón "Ver en la app" lleva los tokens de este mail: abierto en otro
 * celular, /mi-entrada las carga sin pedir el email. Son los mismos tokens
 * de los QR adjuntos, así que el link no expone nada que el mail no tuviera.
 *
 * Van en el fragmento (#t=), no en la query: lo que sigue al # el navegador
 * no lo manda nunca al servidor, así que los tokens no quedan en los logs de
 * requests de Vercel cada vez que alguien abre el link.
 */
export function urlMisEntradas(baseUrl: string, tokens: string[]): string {
  return `${baseUrl}/mi-entrada#t=${tokens.map(encodeURIComponent).join(',')}`
}

/** Dominio de la app de BLUR (vercel.json lo redirige a /blur/ de este mismo deploy). */
const BLUR_BASE_URL = (process.env.BLUR_PUBLIC_URL ?? 'https://blur.mansoclub.com.ar').replace(/\/$/, '')

/** Las entradas de un evento BLUR se abren en la app de BLUR ("Mi cuenta"), no en /mi-entrada de Gestión. */
export function urlCuentaBlur(tokens: string[]): string {
  return `${BLUR_BASE_URL}/cuenta#t=${tokens.map(encodeURIComponent).join(',')}`
}

/** 'reenvio' es el mismo mail que 'entrada', pedido desde "Buscar por email";
 *  va aparte sólo en el tag de Resend. */
export type TipoMail = 'entrada' | 'recordatorio' | 'reenvio'

/**
 * Manda un mail con estas entradas. Todas tienen que ser del mismo evento y
 * el mismo email (una orden, un registro, o el grupo de un recordatorio).
 */
export async function mandar(
  supabase: SupabaseClient,
  filas: FilaReclamada[],
  apiKey: string,
  baseUrl: string,
  tipo: TipoMail = 'entrada'
): Promise<void> {
  const { email, event_id } = filas[0]

  const [{ data: evento }, { data: venue }, { data: vales }] = await Promise.all([
    supabase
      .from('events')
      .select('name, start_date, direccion')
      .eq('id', event_id)
      .single<{ name: string; start_date: string | null; direccion: string | null }>(),
    supabase
      .from('venue_config')
      .select('direccion')
      .eq('id', 1)
      .single<{ direccion: string }>(),
    // Aparte y por id, no en el select de cada llamador: así los tres caminos
    // (emisión, reenvío, recordatorio) muestran los vales sin tocarlos. Si
    // falla (p. ej. sin la migración 052) el mail sale igual, sin vales.
    supabase
      .from('ticket_registrations')
      .select('id, vales_comida, vales_bebida, vales_trago, eleccion_vales')
      .in('id', filas.map(f => f.id))
      .returns<{ id: string; vales_comida: number; vales_bebida: number; vales_trago: number; eleccion_vales: Record<string, string> | null }[]>(),
  ])
  const valesPorId = new Map((vales ?? []).map(v => [v.id, { comida: v.vales_comida, bebida: v.vales_bebida, trago: v.vales_trago, eleccion: v.eleccion_vales ?? {} }]))

  const qrs = await Promise.all(filas.map(f => qrPngBase64(`manso-ticket|${f.token}`)))

  // Mismo criterio que src/lib/marcaEntrada.ts (y que la lista de Invitados).
  const esBlur = /^blur/i.test((evento?.name ?? '').trim())

  const datos = {
    eventoNombre: evento?.name ?? 'Manso',
    eventoInicio: evento?.start_date ?? null,
    direccion: direccionDelEvento(evento?.direccion, venue?.direccion),
    tipo,
    // BLUR: el botón "Ver en la app" abre la app de BLUR.
    urlMisEntradas: esBlur ? urlCuentaBlur(filas.map(f => f.token)) : urlMisEntradas(baseUrl, filas.map(f => f.token)),
    marca: esBlur ? 'blur' as const : 'manso' as const,
    entradas: filas.map((f, i) => ({ name: f.name, qrSrc: `cid:qr-${i}`, vales: valesPorId.get(f.id) })),
  }

  const resend = new Resend(apiKey)
  const { error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL ?? 'Manso Club <entradas@mansoclub.com.ar>',
    to: email,
    subject: asuntoMail(datos),
    html: htmlMailEntradas(datos),
    attachments: filas.map((f, i) => ({
      content: qrs[i],
      filename: `entrada-${f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
      contentType: 'image/png',
      contentId: `qr-${i}`,
    })),
    tags: [{ name: 'tipo', value: tipo }],
  })

  if (error) throw new Error(`resend: ${error.message}`)
}
