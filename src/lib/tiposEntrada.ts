import { supabase } from './supabase'
import { parsearDecimal } from './mercadopago'
import { limpiarOpciones, type OpcionesVales } from './vales'
import { precioExteriorDeInput } from './pagoExterior'

/**
 * ABM de tipos de entrada de un evento (migración 039): Early Bird, General,
 * Pack x3… Sin tipos, el evento se vende como siempre con un solo precio.
 *
 * La UI está en components/TiposEntradaEditor.tsx. Es controlada: EventCreator y EventEditor tienen la lista en su estado y la
 * guardan con guardarTipos() junto con el evento. El creador todavía no tiene
 * event_id cuando se arma la lista, por eso no se guarda fila por fila.
 */

export type EstadoTipo = 'en_venta' | 'proximamente' | 'agotado' | 'finalizado'

export interface TipoDraft {
  /** Clave local para React; las filas nuevas no tienen id hasta guardarse. */
  key: string
  id?: string
  nombre: string
  descripcion: string
  precio: string
  /** Precio desde el exterior (migración 058). Vacío = no se vende en esa moneda. */
  precioUsd: string
  precioEur: string
  entradasPorUnidad: string
  cupo: string
  maxPorCompra: string
  estado: EstadoTipo
  activo: boolean
  /** Vales que trae cada entrada (cada QR) de este tipo (migración 052). */
  valesComida: string
  valesBebida: string
  valesTrago: string
  /** Opciones para elegir de cada vale, una por línea (migración 053). */
  opcionesComida: string
  opcionesBebida: string
  opcionesTrago: string
  /** Vendidas + reservadas: con ventas no se borra, se desactiva. */
  ocupadas: number
}

export const ESTADOS_TIPO: [EstadoTipo, string][] = [
  ['en_venta', 'En venta'],
  ['proximamente', 'Próximamente'],
  ['agotado', 'Agotado'],
  ['finalizado', 'Finalizado'],
]

const nuevoKey = () => crypto.randomUUID()

export function tipoVacio(): TipoDraft {
  return {
    key: nuevoKey(),
    nombre: '',
    descripcion: '',
    precio: '',
    precioUsd: '',
    precioEur: '',
    entradasPorUnidad: '1',
    cupo: '',
    maxPorCompra: '',
    estado: 'en_venta',
    activo: true,
    valesComida: '0',
    valesBebida: '0',
    valesTrago: '0',
    opcionesComida: '',
    opcionesBebida: '',
    opcionesTrago: '',
    ocupadas: 0,
  }
}

export async function cargarTipos(eventId: string): Promise<TipoDraft[]> {
  const [{ data: tipos }, { data: conteos }] = await Promise.all([
    supabase
      .from('event_ticket_types')
      .select('id, nombre, descripcion, precio, entradas_por_unidad, cupo, max_por_compra, estado, activo, orden, vales_comida, vales_bebida, vales_trago, opciones_vales, precio_usd, precio_eur')
      .eq('event_id', eventId)
      .order('orden')
      .order('created_at'),
    supabase
      .from('event_ticket_type_counts')
      .select('ticket_type_id, vendidas, reservadas')
      .eq('event_id', eventId),
  ])

  const ocupadas = new Map((conteos ?? []).map(c => [c.ticket_type_id, c.vendidas + c.reservadas]))
  return (tipos ?? []).map(t => {
    const opciones = limpiarOpciones(t.opciones_vales)
    return {
      key: t.id,
      id: t.id,
      nombre: t.nombre,
      descripcion: t.descripcion ?? '',
      precio: String(Number(t.precio)),
      precioUsd: t.precio_usd === null ? '' : String(Number(t.precio_usd)),
      precioEur: t.precio_eur === null ? '' : String(Number(t.precio_eur)),
      entradasPorUnidad: String(t.entradas_por_unidad),
      cupo: t.cupo === null ? '' : String(t.cupo),
      maxPorCompra: t.max_por_compra === null ? '' : String(t.max_por_compra),
      estado: t.estado as EstadoTipo,
      activo: t.activo,
      valesComida: String(t.vales_comida ?? 0),
      valesBebida: String(t.vales_bebida ?? 0),
      valesTrago: String(t.vales_trago ?? 0),
      opcionesComida: (opciones.comida ?? []).join('\n'),
      opcionesBebida: (opciones.bebida ?? []).join('\n'),
      opcionesTrago: (opciones.trago ?? []).join('\n'),
      ocupadas: ocupadas.get(t.id) ?? 0,
    }
  })
}

/** Las opciones del borrador al formato de la columna. Una lista por vale
 *  que trae al menos uno; las de un vale en 0 no se guardan. */
export function opcionesDeTipo(t: TipoDraft): OpcionesVales {
  const lineas = (v: string) => v.split('\n')
  const raw: Record<string, string[]> = {}
  if ((entero(t.valesComida) ?? 0) > 0) raw.comida = lineas(t.opcionesComida)
  if ((entero(t.valesBebida) ?? 0) > 0) raw.bebida = lineas(t.opcionesBebida)
  if ((entero(t.valesTrago) ?? 0) > 0) raw.trago = lineas(t.opcionesTrago)
  return limpiarOpciones(raw)
}

export const entero = (v: string): number | null => {
  if (!v.trim()) return null
  const n = Number(v.trim())
  return Number.isInteger(n) ? n : NaN
}

/** null si está todo bien; si no, el mensaje para el AlertModal. */
export function validarTipos(tipos: TipoDraft[], esPago: boolean): string | null {
  for (const t of tipos) {
    const nombre = t.nombre.trim() || 'Un tipo de entrada'
    if (!t.nombre.trim()) return 'Cada tipo de entrada necesita un nombre'
    const precio = parsearDecimal(t.precio)
    if (isNaN(precio) || precio < 0) return `${nombre}: el precio no es válido`
    if (esPago && t.activo && precio <= 0) return `${nombre}: el precio tiene que ser mayor a 0`
    for (const [v, m] of [[t.precioUsd, 'USD'], [t.precioEur, 'EUR']] as const) {
      if (v.trim() && precioExteriorDeInput(v) === null) return `${nombre}: el precio en ${m} no es válido`
    }
    const porUnidad = entero(t.entradasPorUnidad)
    if (porUnidad === null || isNaN(porUnidad) || porUnidad < 1) return `${nombre}: las entradas por unidad tienen que ser 1 o más`
    const cupo = entero(t.cupo)
    if (cupo !== null && (isNaN(cupo) || cupo < 0)) return `${nombre}: el cupo tiene que ser un número entero`
    const max = entero(t.maxPorCompra)
    if (max !== null && (isNaN(max) || max < 1)) return `${nombre}: el máximo por compra tiene que ser 1 o más`
    for (const v of [t.valesComida, t.valesBebida, t.valesTrago]) {
      const n = entero(v)
      if (n !== null && (isNaN(n) || n < 0 || n > 20)) return `${nombre}: los vales tienen que ser un número entre 0 y 20`
    }
  }
  return null
}

/** Precio más bajo de los tipos activos: queda como regular_ticket_price de referencia. */
export function precioDesde(tipos: TipoDraft[]): number | null {
  const precios = tipos.filter(t => t.activo).map(t => parsearDecimal(t.precio)).filter(p => p > 0)
  return precios.length ? Math.min(...precios) : null
}

/**
 * Sincroniza la lista con la tabla: inserta las nuevas, actualiza las que ya
 * estaban y borra las que se sacaron (sólo puede sacarse una sin ventas; ver
 * el botón en el editor).
 */
export async function guardarTipos(eventId: string, tipos: TipoDraft[], idsOriginales: string[]): Promise<void> {
  const quedan = new Set(tipos.filter(t => t.id).map(t => t.id))
  const borrar = idsOriginales.filter(id => !quedan.has(id))
  if (borrar.length) {
    const { error } = await supabase.from('event_ticket_types').delete().in('id', borrar)
    if (error) throw error
  }

  const filas = tipos.map((t, i) => ({
    ...(t.id ? { id: t.id } : {}),
    event_id: eventId,
    nombre: t.nombre.trim(),
    descripcion: t.descripcion.trim() || null,
    precio: parsearDecimal(t.precio) || 0,
    precio_usd: precioExteriorDeInput(t.precioUsd),
    precio_eur: precioExteriorDeInput(t.precioEur),
    entradas_por_unidad: entero(t.entradasPorUnidad) ?? 1,
    cupo: entero(t.cupo),
    max_por_compra: entero(t.maxPorCompra),
    estado: t.estado,
    activo: t.activo,
    vales_comida: entero(t.valesComida) ?? 0,
    vales_bebida: entero(t.valesBebida) ?? 0,
    vales_trago: entero(t.valesTrago) ?? 0,
    opciones_vales: opcionesDeTipo(t),
    orden: i,
  }))

  const existentes = filas.filter(f => 'id' in f)
  const nuevas = filas.filter(f => !('id' in f))
  if (existentes.length) {
    const { error } = await supabase.from('event_ticket_types').upsert(existentes)
    if (error) throw error
  }
  if (nuevas.length) {
    const { error } = await supabase.from('event_ticket_types').insert(nuevas)
    if (error) throw error
  }
}
