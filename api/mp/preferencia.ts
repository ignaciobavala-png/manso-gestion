/// <reference types="node" />
import { json, registrarTickets, adminClient, resolverBaseUrl, prorratear, type RegistroInput, type TicketResult } from '../_lib/registro'
import { createPreference, type PreferenceItem } from '../_lib/mp'

export const config = {
  runtime: 'edge'
}

// Minutos que la preference queda vigente. Pasado ese plazo MP no deja pagar
// y el ticket queda como pendiente hasta que alguien del staff lo resuelva.
const EXPIRA_EN_MINUTOS = 30

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  if (!process.env.MP_ACCESS_TOKEN) {
    return json({ error: 'Mercado Pago no está configurado' }, 503)
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Body inválido' }, 400)
  }

  const input = body as RegistroInput
  const externalReference = `manso-${crypto.randomUUID()}`
  const expiresAt = new Date(Date.now() + EXPIRA_EN_MINUTOS * 60_000)

  // Las filas se crean antes de ir a MP, pero como RESERVA, no como venta: hasta
  // que el pago se acredita no cuentan como vendidas (ver migración 020) y este
  // endpoint no devuelve los tokens. Sin fila no habría dónde reconciliar el
  // pago cuando vuelve el webhook, ni forma de sostener el cupo durante el
  // checkout; con fila-pero-sin-token el QR sólo aparece si la plata entró.
  const result = await registrarTickets({
    ...input,
    payment_provider: 'mercadopago',
    mp_external_reference: externalReference,
    mp_expires_at: expiresAt.toISOString(),
    // MP cobra en pesos: el pago desde el exterior es sólo por transferencia.
    moneda: undefined,
  })

  if (!result.ok) {
    return json({ error: result.error }, result.status)
  }

  const { event, tickets, tipo } = result

  if (event.payment_mode !== 'mercadopago' && event.payment_mode !== 'ambos') {
    return json({ error: 'Este evento no acepta pagos con Mercado Pago' }, 409)
  }

  // Con tipos de entrada (039) el precio es el del tipo; sin tipos, el de siempre.
  const precioBase = tipo ? tipo.precio : event.regular_ticket_price
  if (!event.is_paid || precioBase <= 0) {
    return json({ error: 'Este evento no tiene un precio configurado' }, 409)
  }

  // registrarTickets ya guardó el precio base desde la DB. Acá se recalcula
  // con el recargo, que sólo aplica al pagar con MP. En un pack el recargo va
  // sobre el precio del pack, y después se reparte entre sus entradas.
  const surcharge = Number(event.mp_surcharge_pct) || 0
  const unitPrice = redondear(precioBase * (1 + surcharge / 100))
  const porUnidad = tipo?.entradas_por_unidad ?? 1
  const preciosFila = prorratear(unitPrice, porUnidad)

  const admin = adminClient()

  // registrarTickets es idempotente: si estos nombres ya estaban registrados
  // devuelve los tokens existentes SIN tocarles el mp_external_reference. Sin
  // este paso, un segundo intento de pago (volver atrás, reintentar, doble
  // click) creaba una preference con un external_reference que no apuntaba a
  // ningún ticket: MP cobraba, mp_apply_payment no encontraba filas y devolvía
  // 0 sin error. Plata cobrada, entrada sin acreditar, nadie se entera.
  // Por eso la orden se arma acá por token, que sí cubre nuevos y existentes.
  const { data: filas, error: filasError } = await admin
    .from('ticket_registrations')
    .select('token, payment_verified')
    .in('token', tickets.map(t => t.token))

  if (filasError || !filas) {
    return json({ error: 'No se pudo preparar la orden' }, 500)
  }

  const yaPagos = new Set(filas.filter(f => f.payment_verified).map(f => f.token))
  const pendientes = tickets.filter(t => !yaPagos.has(t.token))

  // Cobrar de nuevo una entrada ya acreditada sería un cobro duplicado.
  if (pendientes.length === 0) {
    return json({ error: 'Estas entradas ya están pagadas', tickets }, 409)
  }

  const baseUrl = resolverBaseUrl(req)

  // Las filas de un pack llevan su parte del precio con recargo; la última
  // absorbe el redondeo. Un update por precio distinto (a lo sumo dos).
  const porPrecio = new Map<number, string[]>()
  for (const t of pendientes) {
    const precio = preciosFila[(t.pack_pos ?? 1) - 1]
    porPrecio.set(precio, [...(porPrecio.get(precio) ?? []), t.token])
  }

  for (const [precio, tokens] of porPrecio) {
    const { error: updateError } = await admin
      .from('ticket_registrations')
      .update({
        mp_external_reference: externalReference,
        payment_provider: 'mercadopago',
        // price_per_ticket guarda el precio realmente cobrado (con recargo), para
        // que los reportes de ingresos cierren contra lo que pasó por MP.
        price_per_ticket: precio,
        // Mientras esta fecha esté en el futuro la entrada ocupa cupo; después
        // deja de contar para cualquier cosa. Es el mismo plazo que la preference:
        // vencida la preference nadie puede pagar esa orden, así que reservarle
        // un lugar sería regalar capacidad.
        mp_expires_at: expiresAt.toISOString(),
      })
      .in('token', tokens)

    if (updateError) {
      return json({ error: 'No se pudo preparar la orden' }, 500)
    }
  }

  // Un ítem por unidad: una entrada suelta, o un pack entero (las N filas
  // del pack se cobran como un solo ítem al precio del pack).
  const unidades = agruparEnUnidades(pendientes)
  if (!unidades) {
    return json({ error: 'Error de consistencia en el pack' }, 500)
  }

  const items: PreferenceItem[] = unidades.map(u => ({
    id: u[0].token,
    title: [event.name, u[0].tipo_nombre, u[0].name].filter(Boolean).join(' — '),
    quantity: 1,
    unit_price: unitPrice,
    currency_id: 'ARS',
  }))

  const totalPreference = redondear(items.reduce((acc, i) => acc + i.unit_price * i.quantity, 0))
  const totalEsperado = redondear(pendientes.reduce((acc, t) => acc + preciosFila[(t.pack_pos ?? 1) - 1], 0))

  // Guardarraíl: lo que MP va a cobrar tiene que ser exactamente lo que
  // queda guardado en la DB. Si esto se desalinea no falla nada visible —
  // simplemente se cobra de más o de menos, y sólo se descubre conciliando.
  if (totalPreference !== totalEsperado) {
    return json({ error: 'Error de consistencia en el monto' }, 500)
  }

  let preference
  try {
    preference = await createPreference({
      items,
      externalReference,
      payerEmail: input.email.trim().toLowerCase(),
      baseUrl,
      expiresAt,
      metadata: { event_id: event.id, event_name: event.name },
    })
  } catch (err) {
    return json({
      error: 'No se pudo iniciar el pago. Probá de nuevo.',
      detail: err instanceof Error ? err.message : String(err),
    }, 502)
  }

  await admin
    .from('ticket_registrations')
    .update({ mp_preference_id: preference.id })
    .eq('mp_external_reference', externalReference)

  // Deliberadamente NO se devuelven los tokens. Si el navegador los tuviera
  // podría guardarse el QR y abandonar el checkout: es el caso que reportó Ana.
  // Los tokens los entrega /api/mp/estado, y sólo con el pago acreditado.
  return json({
    init_point: preference.init_point,
    preference_id: preference.id,
    external_reference: externalReference,
    unit_price: unitPrice,
    total: totalPreference,
    cantidad: pendientes.length,
    unidades: unidades.length,
    expires_at: expiresAt.toISOString(),
  }, 201)
}

function redondear(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Agrupa las entradas en unidades de cobro. Sin pack, cada entrada es una
 * unidad. Un pack son sus filas 1..N consecutivas; si falta alguna (no
 * debería: todas las filas de una orden comparten estado) devuelve null.
 */
function agruparEnUnidades(tickets: TicketResult[]): TicketResult[][] | null {
  const unidades: TicketResult[][] = []
  for (const t of tickets) {
    if (!t.pack_size || t.pack_pos === 1) unidades.push([t])
    else if (unidades.length > 0) unidades[unidades.length - 1].push(t)
    else return null
  }
  const completas = unidades.every(u => !u[0].pack_size || u.length === u[0].pack_size)
  return completas ? unidades : null
}
