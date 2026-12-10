/// <reference types="node" />
import { json, registrarTickets, adminClient, resolverBaseUrl, type RegistroInput } from './_lib/registro'
import { enviarMailEntradas } from './_lib/mailEntradas'

export const config = {
  runtime: 'edge'
}

// Flujo de transferencia + comprobante. La validación y el alta de tickets
// viven en _lib/registro.ts, compartidas con el flujo de Mercado Pago.

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Body inválido' }, 400)
  }

  const input = body as RegistroInput
  const result = await registrarTickets({
    ...input,
    payment_provider: 'transferencia',
    // Campos de MP: los pone sólo api/mp/preferencia.ts. Si vinieran del
    // body, una transferencia podía colgarse del external_reference de la
    // orden de otra persona y quedar acreditada cuando esa persona pagara.
    mp_external_reference: undefined,
    mp_expires_at: undefined,
  })

  if (!result.ok) {
    return json({ error: result.error }, result.status)
  }

  // En un evento pago el QR NO sale acá: la transferencia queda pendiente y
  // el mail con la entrada sale cuando el staff verifica el comprobante
  // ("Verificar pago", api/admin-enviar-entradas con soloNuevas).
  // En un evento gratis no hay pago que verificar, así que sale ya. Se espera
  // la respuesta (en edge, lo que queda corriendo después de responder se
  // puede cortar), pero un error de mail no cambia la respuesta.
  if (!result.event.is_paid) {
    await enviarMailEntradas(
      adminClient(),
      { eventId: input.event_id, email: input.email },
      resolverBaseUrl(req)
    )
  }

  // En un evento pago el token tampoco sale acá: el token ES el QR, y quien
  // lo tiene entra. Antes la respuesta lo traía, el front lo guardaba y
  // /mi-entrada lo mostraba como válido con sólo subir una imagen cualquiera
  // como comprobante. Ahora el QR llega únicamente por el mail que sale al
  // verificar (daQr en mailEntradas.ts).
  if (result.event.is_paid) {
    return json({
      tickets: result.tickets.map(t => ({ name: t.name })),
      pendiente_verificacion: true,
    }, result.status)
  }

  return json({ tickets: result.tickets }, result.status)
}
