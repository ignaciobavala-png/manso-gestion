/// <reference types="node" />
import { getCotizacion } from './_lib/cotizacion'
import { json } from './_lib/registro'

export const config = {
  runtime: 'edge'
}

// Cotización para MOSTRAR el precio en USD/EUR en el formulario de entradas.
// El que cobra es el servidor (api/_lib/registro.ts), que vuelve a calcularlo.
export default async function handler(): Promise<Response> {
  const cot = await getCotizacion()
  if (!cot) return json({ error: 'Sin cotización' }, 503)
  return json({ usdArs: cot.usdArs, eurPorUsd: cot.eurPorUsd, actualizadaAt: cot.actualizadaAt }, 200)
}
