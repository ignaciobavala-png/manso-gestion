/// <reference types="node" />
/**
 * Cotización para el pago desde el exterior: el precio en USD/EUR sale del
 * precio en pesos del evento cuando nadie cargó uno a mano.
 *
 *   USD = pesos / dólar blue (venta)       — misma fuente que Manso Club
 *   EUR = USD × (EUR por 1 USD)            — frankfurter.dev (BCE)
 *
 * Siempre se resuelve en el servidor: el que manda el precio es el que
 * guarda la fila, el cliente sólo lo muestra (api/cotizacion.ts).
 *
 * Si ninguna fuente responde y no hay una cotización vieja en memoria,
 * devuelve null y la entrada no se vende en esa moneda: mejor no vender que
 * cobrar un número inventado.
 */

const DOLAR_API = 'https://dolarapi.com/v1/dolares/blue'
const EURO_API = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR'
const VIGENCIA_MS = 5 * 60 * 1000

export interface Cotizacion {
  /** Pesos por 1 USD (dólar blue, venta). */
  usdArs: number
  /** Euros por 1 USD. */
  eurPorUsd: number
  /** ISO del momento en que se consultó. */
  actualizadaAt: string
}

let cache: { valor: Cotizacion; at: number } | null = null

async function pedirNumero(url: string, sacar: (j: unknown) => unknown): Promise<number | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) })
    if (!res.ok) return null
    const n = Number(sacar(await res.json()))
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/** Cotización vigente. null = no hay ninguna (ni fresca ni vieja). */
export async function getCotizacion(): Promise<Cotizacion | null> {
  if (cache && Date.now() - cache.at < VIGENCIA_MS) return cache.valor

  const [usdArs, eurPorUsd] = await Promise.all([
    pedirNumero(DOLAR_API, j => (j as { venta?: unknown })?.venta),
    pedirNumero(EURO_API, j => (j as { rates?: { EUR?: unknown } })?.rates?.EUR),
  ])

  // Cada fuente cae a lo último que se supo de ella, para que una sola caída
  // no apague las dos monedas.
  const usd = usdArs ?? cache?.valor.usdArs ?? null
  const eur = eurPorUsd ?? cache?.valor.eurPorUsd ?? null
  if (usd === null || eur === null) return null

  const valor: Cotizacion = { usdArs: usd, eurPorUsd: eur, actualizadaAt: new Date().toISOString() }
  // Si alguna fuente falló, se guarda con la hora vieja para reintentar pronto.
  cache = { valor, at: usdArs !== null && eurPorUsd !== null ? Date.now() : Date.now() - VIGENCIA_MS + 30_000 }
  return valor
}

/**
 * Pesos → USD/EUR, redondeado al entero hacia arriba (US$ 28,57 → 29): un
 * monto limpio para transferir y nunca de menos por el redondeo. Es la misma
 * cuenta que src/pages/public/RegistroEntrada.tsx usa para mostrar el precio.
 * null = precio en pesos sin valor o sin cotización.
 */
export function pesosAExterior(pesos: number, moneda: 'USD' | 'EUR', cot: Cotizacion | null): number | null {
  if (!cot || !Number.isFinite(pesos) || pesos <= 0) return null
  const usd = pesos / cot.usdArs
  const n = Math.ceil(moneda === 'USD' ? usd : usd * cot.eurPorUsd)
  return n > 0 ? n : null
}
