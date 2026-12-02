/**
 * Pago desde el exterior (migración 058): transferencia en USD (ACH) o EUR
 * (SEPA) con comprobante, igual que una transferencia local.
 *
 * price_per_ticket de esas entradas queda en la moneda de la fila
 * (ticket_registrations.moneda): todo lo que muestre o sume plata de
 * entradas tiene que mirar la moneda.
 */

export type Moneda = 'ARS' | 'USD' | 'EUR'
export type MonedaExterior = 'USD' | 'EUR'

export const MONEDAS_EXTERIOR: MonedaExterior[] = ['USD', 'EUR']

/** Cómo se llama cada cuenta en la página pública (va en inglés: la lee un extranjero). */
export const RED_EXTERIOR: Record<MonedaExterior, { titulo: string; aclaracion: string }> = {
  USD: {
    titulo: 'USD · ACH',
    aclaracion: 'US domestic transfer (ACH) only: from a US bank account, Wise or Revolut. International SWIFT wires are not accepted.',
  },
  EUR: {
    titulo: 'EUR · SEPA',
    aclaracion: 'SEPA transfer from any bank in the euro area. Usually arrives in minutes.',
  },
}

/** "$40.000", "US$ 25", "€ 23,50". */
export function formatearPlata(monto: number, moneda: Moneda = 'ARS'): string {
  const n = monto.toLocaleString('es-AR', { maximumFractionDigits: 2 })
  if (moneda === 'USD') return `US$ ${n}`
  if (moneda === 'EUR') return `€ ${n}`
  return `$${n}`
}

export interface DatoCuenta {
  etiqueta: string
  valor: string
}

/**
 * Los datos de la cuenta se cargan como texto, una línea por dato:
 * "IBAN: MT23…". Una línea sin ":" queda como valor sin etiqueta.
 */
export function parsearDatosCuenta(texto: string | null | undefined): DatoCuenta[] {
  return (texto ?? '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => {
      const i = l.indexOf(':')
      return i > 0
        ? { etiqueta: l.slice(0, i).trim(), valor: l.slice(i + 1).trim() }
        : { etiqueta: '', valor: l }
    })
    .filter(d => d.valor)
}

/**
 * Lo que se copia al portapapeles: un IBAN o un número de cuenta, sin espacios.
 * No alcanza con "account" en la etiqueta: "Account holder" y "Account type"
 * llevan espacios que hay que respetar.
 */
export function valorParaCopiar(d: DatoCuenta): string {
  return /iban|number|n[uú]mero|ruta|routing|bic|swift|cbu/i.test(d.etiqueta) ? d.valor.replace(/\s+/g, '') : d.valor
}

/** Parseo de un precio en USD/EUR del form: vacío o ≤ 0 = no se vende en esa moneda. */
export function precioExteriorDeInput(v: string): number | null {
  const n = Number(v.trim().replace(',', '.'))
  return v.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}
