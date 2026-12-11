import Cargando from '../../components/Cargando'
import { CalendarDays, Music, Check, X, Users, Lock, Paperclip, Maximize2, Copy, Globe } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import PublicLayout from '../../components/PublicLayout'
import { guardarTickets, tieneTickets, finDelEvento, direccionDelEvento, LS_EMAIL, LS_TOKEN_PRIVADO } from '../../lib/entradasStorage'
import { useCoworkLanding } from '../../hooks/useSeccionPublica'
import { textoVales, TIPOS_VALE, limpiarOpciones, type EleccionVales, type OpcionesVales, type TipoVale } from '../../lib/vales'
import { formatearPlata, parsearDatosCuenta, valorParaCopiar, MONEDAS_EXTERIOR, RED_EXTERIOR, type MonedaExterior } from '../../lib/pagoExterior'

interface EventCard {
  id: string
  name: string
  start_date: string | null
  flyer_url: string | null
  slug: string | null
}

interface ActiveEvent {
  id: string
  name: string
  is_paid: boolean
  is_private: boolean
  private_token: string
  one_ticket_per_email: boolean
  require_instagram: boolean
  require_phone: boolean
  regular_ticket_price: number
  start_date: string | null
  end_date: string | null
  ticket_alias_pago: string | null
  ticket_cbu_pago: string | null
  background_url: string | null
  flyer_url: string | null
  direccion: string | null
  payment_mode: PaymentMode
  mp_surcharge_pct: number
  cowork_day: boolean
  /** Pago desde el exterior (migración 058). */
  exterior_habilitado: boolean
  exterior_datos_usd: string | null
  exterior_datos_eur: string | null
  precio_usd: number | null
  precio_eur: number | null
}

type PaymentMode = 'transferencia' | 'mercadopago' | 'ambos'
type MetodoPago = 'transferencia' | 'mercadopago' | 'exterior'

/** Lo que devuelve web_tipos_entrada (migración 039). */
interface TipoPublico {
  id: string
  nombre: string
  descripcion: string | null
  precio: number
  entradas_por_unidad: number
  max_por_compra: number | null
  estado_efectivo: 'en_venta' | 'proximamente' | 'agotado' | 'finalizado'
  disponibles_unidades: number | null
  /** No vienen de la RPC: se suman leyendo event_ticket_types (migración 052). */
  vales_comida: number
  vales_bebida: number
  vales_trago: number
  /** Opciones para elegir de cada vale (migración 053). Vacío = nada que elegir. */
  opciones_vales: OpcionesVales
  /** Precio desde el exterior (migración 058). null = no se vende en esa moneda. */
  precio_usd: number | null
  precio_eur: number | null
}

const ETIQUETA_ESTADO: Record<TipoPublico['estado_efectivo'], string> = {
  en_venta: '',
  proximamente: 'Próximamente',
  agotado: 'Agotado',
  finalizado: 'Finalizado',
}

/** Tope del selector de cantidad cuando el tipo no tiene uno propio. */
const CANTIDAD_MAX_SIN_TOPE = 10

interface VenueConfig {
  alias_pago: string | null
  cbu_pago: string | null
  direccion: string
}

// ─── Cartelera (sin ?event=) ────────────────────────────────────────────────

function Cartelera() {
  const navigate = useNavigate()
  const [events, setEvents] = useState<EventCard[]>([])
  const [loading, setLoading] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const eventUrl = (event: EventCard) =>
    event.slug
      ? `${window.location.origin}/registro/${event.slug}`
      : `${window.location.origin}/registro?event=${event.id}`

  const copyLink = (event: EventCard) => {
    navigator.clipboard.writeText(eventUrl(event))
    setCopiedId(event.id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  useEffect(() => {
    supabase
      .from('events')
      .select('id, name, start_date, flyer_url, slug')
      .eq('registrations_open', true)
      .eq('is_private', false)
      // Los pases de cowork tienen su propia sección: un martes a las 9 de la
      // mañana no es "la próxima fecha" que viene a buscar acá.
      .eq('cowork_day', false)
      .is('closed_at', null)
      .order('start_date', { ascending: true })
      .then(({ data }) => {
        setEvents(data ?? [])
        setLoading(false)
      })
  }, [])

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString('es-AR', {
      weekday: 'long', day: 'numeric', month: 'long',
      hour: '2-digit', minute: '2-digit'
    })

  if (loading) {
    return (
      <PublicLayout>
        <div className="flex-1 flex items-center justify-center">
          <Cargando />
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout>
      <div className="flex-1 flex flex-col items-center px-5 pb-10">
        <div className="w-full max-w-lg mb-8 mt-4">
          <div className="flex items-center">
            <button
              onClick={() => navigate('/')}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all text-lg"
            >
              ←
            </button>
          </div>
          <h1 className="text-white font-bold text-2xl text-center -mt-10">Próximas fechas</h1>
        </div>

        {events.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 -mt-12">
            <CalendarDays className="text-manso-cream/40" size={40} strokeWidth={1.25} aria-hidden />
            <h2 className="text-xl font-bold text-white">No hay eventos próximos</h2>
            <p className="text-gray-400 text-sm max-w-xs">
              Seguinos en redes para enterarte de la próxima fecha.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 items-start gap-4 max-w-lg mx-auto w-full">
            {events.map(event => (
              <button
                key={event.id}
                onClick={() => navigate(event.slug ? `/registro/${event.slug}` : `/registro?event=${event.id}`)}
                className="group flex flex-col rounded-2xl overflow-hidden border border-white/20 bg-black/40 backdrop-blur-sm hover:border-terra-500/50 transition-all active:scale-95 text-left"
              >
                {event.flyer_url ? (
                  <img
                    src={event.flyer_url}
                    alt={event.name}
                    className="block w-full h-auto"
                  />
                ) : (
                  <div className="w-full relative" style={{ paddingBottom: '125%' }}>
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-800/80 gap-2">
                      <Music className="text-white/30" size={38} strokeWidth={1.25} aria-hidden />
                    </div>
                  </div>
                )}

                <div className="p-3 space-y-0.5">
                  <p className="text-white font-semibold text-sm leading-tight line-clamp-2 group-hover:text-terra-300 transition-colors">
                    {event.name}
                  </p>
                  {event.start_date && (
                    <p className="text-gray-400 text-xs leading-tight capitalize">
                      {formatDate(event.start_date)}
                    </p>
                  )}
                  <div className="flex items-center gap-1.5 mt-1">
                    <p className="text-terra-400 text-xs font-semibold">
                      Reservar lugar →
                    </p>
                    <span className="text-white/20 mx-0.5">·</span>
                    <button
                      onClick={e => { e.stopPropagation(); copyLink(event) }}
                      className="text-gray-400 hover:text-terra-300 text-xs transition-colors active:scale-90"
                    >
                      {copiedId === event.id
                        ? <span className="inline-flex items-center gap-1"><Check size={12} strokeWidth={2} aria-hidden /> Link copiado</span>
                        : 'Copiar link'}
                    </button>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  )
}

// ─── Formulario de registro ─────────────────────────────────────────────────

function EventoForm({ eventParam, isSlug = false, privateToken, permitirOtra = false, pagoExteriorInicial = false }: { eventParam: string; isSlug?: boolean; privateToken?: string; permitirOtra?: boolean; pagoExteriorInicial?: boolean }) {
  const navigate = useNavigate()
  const [activeEvent, setActiveEvent] = useState<ActiveEvent | null>(null)
  const [venueConfig, setVenueConfig] = useState<VenueConfig | null>(null)
  const [loadingEvent, setLoadingEvent] = useState(true)
  const [capacityInfo, setCapacityInfo] = useState<{ max: number; current: number } | null>(null)
  const [email, setEmail] = useState('')
  const [attendeeNames, setAttendeeNames] = useState<string[]>([''])
  /** Lo que elige cada QR de los vales con opciones, por índice de QR. */
  const [elecciones, setElecciones] = useState<EleccionVales[]>([])
  const [instagram, setInstagram] = useState('')
  const [phone, setPhone] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptUrl, setReceiptUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  // Transferencia en un evento pago: el QR no sale hasta que el staff
  // verifica el comprobante, y llega por mail (api/registro-entrada.ts).
  const [enRevision, setEnRevision] = useState(false)
  const [error, setError] = useState('')
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('transferencia')
  const [monedaExt, setMonedaExt] = useState<MonedaExterior>('USD')
  // Cotización para mostrar el precio en USD/EUR cuando nadie lo cargó a mano
  // (api/cotizacion.ts). Sin respuesta, esas monedas no se ofrecen.
  const [cotizacion, setCotizacion] = useState<{ usdArs: number; eurPorUsd: number } | null>(null)
  useEffect(() => {
    let vivo = true
    fetch('/api/cotizacion')
      .then(r => (r.ok ? r.json() : null))
      .then(c => { if (vivo && c && c.usdArs > 0 && c.eurPorUsd > 0) setCotizacion({ usdArs: c.usdArs, eurPorUsd: c.eurPorUsd }) })
      .catch(() => {})
    return () => { vivo = false }
  }, [])
  const [copiado, setCopiado] = useState<string | null>(null)
  // Tipos de entrada (039). Vacío = evento de un solo precio, como siempre.
  const [tipos, setTipos] = useState<TipoPublico[]>([])
  const [tipoId, setTipoId] = useState<string | null>(null)
  const [cantidad, setCantidad] = useState(1)
  // order_ref de la compra con tipo: el mismo mientras el pedido no cambie,
  // así un reintento (doble click, red caída) no duplica entradas.
  const orderRef = useRef<{ firma: string; ref: string } | null>(null)
  const submittingRef = useRef(false)
  // Misma nota que la landing del cowork: se edita en un solo lugar.
  const coworkLanding = useCoworkLanding()

  const handleReceiptUpload = async (file: File) => {
    if (!activeEvent) return
    setReceiptFile(file)
    setUploading(true)
    setUploadError('')
    try {
      const ext = file.name.split('.').pop()
      const path = `${activeEvent.id}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`
      const { error: storageError } = await supabase.storage
        .from('comprobantes')
        .upload(path, file, { upsert: false })
      if (storageError) throw storageError
      const { data: urlData } = supabase.storage
        .from('comprobantes')
        .getPublicUrl(path)
      setReceiptUrl(urlData.publicUrl)
    } catch {
      setUploadError('Error al subir el comprobante. Intentá de nuevo.')
      setReceiptFile(null)
    } finally {
      setUploading(false)
    }
  }

  useEffect(() => {
    async function load() {
      setLoadingEvent(true)
      const { data, error } = await supabase
        .from('events')
        .select('id, name, registrations_open, max_capacity, is_paid, regular_ticket_price, start_date, end_date, ticket_alias_pago, ticket_cbu_pago, is_private, private_token, one_ticket_per_email, require_instagram, require_phone, background_url, flyer_url, direccion, payment_mode, mp_surcharge_pct, cowork_day, exterior_habilitado, exterior_datos_usd, exterior_datos_eur, precio_usd, precio_eur')
        .eq(isSlug ? 'slug' : 'id', eventParam)
        .is('closed_at', null)
        .single()

      setLoadingEvent(false)
      if (error || !data || !data.registrations_open) return

      // Evento privado: verificar token en URL
      if (data.is_private && data.private_token !== privateToken) return
      if (data.is_private && privateToken) localStorage.setItem(LS_TOKEN_PRIVADO(data.id), privateToken)

      // Ya tiene entradas de este evento en este dispositivo: por defecto se
      // lo manda a su QR, que es lo que busca quien reabre el link compartido.
      // Con ?otra=1 no, porque ahí la intención es explícita: viene del botón
      // "Comprar otra entrada". Nada impide comprar de nuevo — el límite por
      // email es una opción por evento (one_ticket_per_email) y la valida el
      // servidor, no esta pantalla.
      // Evento gratis sin límite por email (FREE BLUR): siempre el formulario.
      // Quien ya sacó una y vuelve al link quiere otra, y el botón "Comprar
      // otra entrada" de /mi-entrada no lo encontraba nadie.
      const usoLibre = !data.is_paid && !data.one_ticket_per_email
      if (!permitirOtra && !usoLibre && tieneTickets(data.id)) {
        navigate('/mi-entrada')
        return
      }

      setActiveEvent({
        id: data.id,
        name: data.name,
        is_paid: data.is_paid,
        is_private: data.is_private,
        private_token: data.private_token,
        one_ticket_per_email: data.one_ticket_per_email,
        require_instagram: data.require_instagram,
        require_phone: data.require_phone,
        regular_ticket_price: data.regular_ticket_price,
        start_date: data.start_date,
        end_date: data.end_date,
        ticket_alias_pago: data.ticket_alias_pago,
        ticket_cbu_pago: data.ticket_cbu_pago,
        background_url: data.background_url ?? null,
        flyer_url: data.flyer_url ?? null,
        direccion: data.direccion ?? null,
        payment_mode: (data.payment_mode ?? 'transferencia') as PaymentMode,
        mp_surcharge_pct: Number(data.mp_surcharge_pct ?? 0),
        cowork_day: data.cowork_day === true,
        exterior_habilitado: data.exterior_habilitado === true,
        exterior_datos_usd: data.exterior_datos_usd ?? null,
        exterior_datos_eur: data.exterior_datos_eur ?? null,
        precio_usd: data.precio_usd == null ? null : Number(data.precio_usd),
        precio_eur: data.precio_eur == null ? null : Number(data.precio_eur),
      })

      // Con 'ambos' se arranca en transferencia, que es la primera opcion del
      // selector. Mercado Pago queda a un toque de distancia.
      if (data.payment_mode === 'mercadopago') {
        setMetodoPago('mercadopago')
      }

      const { data: tiposData } = await supabase.rpc('web_tipos_entrada', { p_event_id: data.id })
      // Los vales van aparte y no en web_tipos_entrada: cambiar lo que devuelve
      // esa RPC obliga a recrearla, y la usa también la web de Manso Club.
      const { data: valesData } = await supabase
        .from('event_ticket_types')
        .select('id, vales_comida, vales_bebida, vales_trago, opciones_vales, precio_usd, precio_eur')
        .eq('event_id', data.id)
      const valesPorTipo = new Map((valesData ?? []).map(v => [v.id, v]))
      const lista = ((tiposData ?? []) as TipoPublico[]).map(t => {
        const v = valesPorTipo.get(t.id)
        return {
          ...t,
          precio: Number(t.precio),
          vales_comida: v?.vales_comida ?? 0,
          vales_bebida: v?.vales_bebida ?? 0,
          vales_trago: v?.vales_trago ?? 0,
          precio_usd: v?.precio_usd == null ? null : Number(v.precio_usd),
          precio_eur: v?.precio_eur == null ? null : Number(v.precio_eur),
          // Sólo las de un vale que el tipo trae: mismo criterio que el servidor.
          opciones_vales: Object.fromEntries(
            Object.entries(limpiarOpciones(v?.opciones_vales)).filter(([tipo]) => (v?.[`vales_${tipo as TipoVale}`] ?? 0) > 0)
          ) as OpcionesVales,
        }
      })
      setTipos(lista)
      setTipoId(lista.find(t => t.estado_efectivo === 'en_venta')?.id ?? null)

      if (data.max_capacity !== null) {
        const { data: countData } = await supabase
          .rpc('get_event_registration_count', { p_event_id: data.id })

        if (countData !== null) {
          setCapacityInfo({ max: data.max_capacity, current: countData as number })
        }
      }
    }

    load()

    supabase
      .from('venue_config')
      .select('alias_pago, cbu_pago, direccion')
      .single()
      .then(({ data }) => {
        if (data) setVenueConfig(data)
      })
  }, [eventParam, permitirOtra])

  const attendeeCount = attendeeNames.filter(n => n.trim().length > 0).length
  const conTipos = tipos.length > 0
  const tipoSel = tipos.find(t => t.id === tipoId) ?? null
  const esPack = (tipoSel?.entradas_por_unidad ?? 1) > 1
  const cantidadMax = tipoSel
    ? Math.max(1, Math.min(
        tipoSel.max_por_compra ?? CANTIDAD_MAX_SIN_TOPE,
        tipoSel.disponibles_unidades ?? CANTIDAD_MAX_SIN_TOPE,
      ))
    : 1
  // Pago desde el exterior: una moneda se ofrece si el evento tiene la cuenta
  // cargada y alguna entrada a la venta tiene precio en esa moneda. Se mira
  // el evento entero y no el tipo elegido: si no, la opción aparecía y
  // desaparecía al cambiar de tipo y la página volvía sola a pesos. Es sólo
  // para mostrar: el servidor vuelve a validar todo y pone el precio.
  // Un precio cargado a mano manda; si no hay, el de pesos convertido (misma
  // cuenta que api/_lib/cotizacion.ts: entero hacia arriba).
  const precioEn = (
    m: MonedaExterior,
    fila: { precio_usd: number | null; precio_eur: number | null } | null | undefined,
    pesos: number | null | undefined,
  ): number | null => {
    const p = m === 'USD' ? fila?.precio_usd : fila?.precio_eur
    if (p && p > 0) return p
    if (!cotizacion || !pesos || pesos <= 0) return null
    const usd = pesos / cotizacion.usdArs
    return Math.ceil(m === 'USD' ? usd : usd * cotizacion.eurPorUsd) || null
  }
  const monedasExterior = activeEvent?.is_paid && activeEvent.exterior_habilitado
    ? MONEDAS_EXTERIOR.filter(m =>
        (m === 'USD' ? activeEvent.exterior_datos_usd : activeEvent.exterior_datos_eur)?.trim() &&
        (conTipos
          ? tipos.some(t => t.estado_efectivo === 'en_venta' && precioEn(m, t, t.precio) !== null)
          : precioEn(m, activeEvent, activeEvent.regular_ticket_price) !== null))
    : []
  const aceptaExterior = monedasExterior.length > 0
  const pagandoDesdeExterior = metodoPago === 'exterior' && aceptaExterior
  const monedaPago: MonedaExterior = monedasExterior.includes(monedaExt) ? monedaExt : monedasExterior[0] ?? 'USD'
  const monedaMostrada = pagandoDesdeExterior ? monedaPago : 'ARS'
  // El tipo elegido no se vende en esa moneda: se frena el envío (el tipo
  // aparece deshabilitado en la lista).
  // ?pago=exterior (el botón "Pay from abroad" de la web de BLUR): arranca con
  // Exterior elegido, una sola vez y sólo si el evento lo acepta.
  const exteriorInicialAplicado = useRef(false)
  useEffect(() => {
    if (pagoExteriorInicial && aceptaExterior && !exteriorInicialAplicado.current) {
      exteriorInicialAplicado.current = true
      setMetodoPago('exterior')
    }
  }, [pagoExteriorInicial, aceptaExterior])
  const tipoSinPrecioExterior = pagandoDesdeExterior && conTipos && !!tipoSel && precioEn(monedaPago, tipoSel, tipoSel.precio) === null
  const datosCuentaExt = parsearDatosCuenta(monedaPago === 'USD' ? activeEvent?.exterior_datos_usd : activeEvent?.exterior_datos_eur)

  // Con tipos, el precio es el del tipo (por unidad: un pack es una unidad).
  const basePrice = pagandoDesdeExterior
    ? (conTipos ? precioEn(monedaPago, tipoSel, tipoSel?.precio) : precioEn(monedaPago, activeEvent, activeEvent?.regular_ticket_price)) ?? 0
    : conTipos ? tipoSel?.precio ?? 0 : activeEvent?.regular_ticket_price ?? 0
  const surcharge = activeEvent?.mp_surcharge_pct ?? 0

  // El recargo sólo aplica al pagar con MP. Este cálculo es espejo del que
  // hace api/mp/preferencia.ts, que es el que manda: el precio real se
  // resuelve en el servidor y este número es sólo para mostrar.
  const ticketPrice = metodoPago === 'mercadopago' && surcharge > 0
    ? Math.round(basePrice * (1 + surcharge / 100) * 100) / 100
    : basePrice
  const unidades = conTipos ? cantidad : attendeeCount
  /** QR que salen de esta compra: un pack x3 son 3. */
  const totalEntradas = conTipos ? cantidad * (tipoSel?.entradas_por_unidad ?? 1) : attendeeCount
  const totalAmount = unidades * ticketPrice
  /** Vales del tipo elegido que tienen opciones, en el orden de TIPOS_VALE. */
  const valesAElegir = conTipos && tipoSel
    ? TIPOS_VALE.filter(v => (tipoSel.opciones_vales[v.tipo]?.length ?? 0) > 0)
    : []
  const eleccionesFaltantes = valesAElegir.length > 0 &&
    Array.from({ length: totalEntradas }, (_, i) => elecciones[i] ?? {})
      .some(e => valesAElegir.some(v => !e[v.tipo]))
  const elegir = (qr: number, tipo: TipoVale, opcion: string) =>
    setElecciones(prev => {
      const next = [...prev]
      next[qr] = { ...(next[qr] ?? {}), [tipo]: opcion }
      return next
    })
  const nombresFaltantes = conTipos
    ? attendeeNames.slice(0, esPack ? 1 : cantidad).some(n => !n.trim())
    : attendeeCount === 0

  const aceptaMp = activeEvent?.payment_mode === 'mercadopago' || activeEvent?.payment_mode === 'ambos'
  const aceptaTransferencia = activeEvent?.payment_mode === 'transferencia' || activeEvent?.payment_mode === 'ambos'
  const pagandoConMp = activeEvent?.is_paid === true && metodoPago === 'mercadopago' && aceptaMp
  // El comprobante sólo es obligatorio en el camino de transferencia.
  const requiereComprobante = activeEvent?.is_paid === true && !pagandoConMp

  const setAttendeeName = (index: number, value: string) => {
    setAttendeeNames(prev => {
      const next = [...prev]
      next[index] = value
      return next
    })
  }

  /** Un pack pide un nombre; un tipo común, uno por entrada. */
  const ajustarNombres = (n: number) =>
    setAttendeeNames(prev => Array.from({ length: n }, (_, i) => prev[i] ?? ''))

  const elegirTipo = (t: TipoPublico) => {
    setTipoId(t.id)
    setCantidad(1)
    ajustarNombres(1)
    setElecciones([])
  }

  const cambiarCantidad = (n: number) => {
    const c = Math.max(1, Math.min(cantidadMax, n))
    setCantidad(c)
    if (!esPack) ajustarNombres(c)
  }

  /** Campos extra del body cuando el evento tiene tipos. */
  const camposTipo = (validNames: string[]) => {
    if (!conTipos || !tipoSel) return {}
    const eleccionesQr = valesAElegir.length > 0
      ? Array.from({ length: totalEntradas }, (_, i) => elecciones[i] ?? {})
      : undefined
    // La moneda va en la firma: cambiarla es otro pedido, no un reintento.
    const firma = JSON.stringify([tipoSel.id, cantidad, email.trim().toLowerCase(), validNames, eleccionesQr, monedaMostrada])
    if (orderRef.current?.firma !== firma) {
      orderRef.current = { firma, ref: crypto.randomUUID() }
    }
    return { ticket_type_id: tipoSel.id, cantidad, order_ref: orderRef.current.ref, elecciones: eleccionesQr }
  }

  const addAttendee = () => {
    setAttendeeNames(prev => [...prev, ''])
  }

  const removeAttendee = (index: number) => {
    setAttendeeNames(prev => {
      if (prev.length <= 1) return prev
      return prev.filter((_, i) => i !== index)
    })
  }

  const persistirTickets = (tickets: { name: string; token: string }[]) => {
    if (!activeEvent) return
    guardarTickets({
      eventId: activeEvent.id,
      eventName: activeEvent.name,
      info: {
        start: activeEvent.start_date,
        end: activeEvent.end_date,
        direccion: direccionDelEvento(activeEvent.direccion, venueConfig?.direccion),
      },
      endDate: finDelEvento(activeEvent),
      email,
      tickets,
    })
  }

  const handleMercadoPago = async () => {
    if (!activeEvent) return
    if (submittingRef.current) return

    submittingRef.current = true
    setSubmitting(true)
    setError('')

    const validNames = attendeeNames.map(n => n.trim()).filter(n => n.length > 0)

    try {
      const res = await fetch('/api/mp/preferencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...camposTipo(validNames),
          attendees: validNames.map(name => ({ name })),
          email: email.trim(),
          event_id: activeEvent.id,
          private_token: activeEvent.is_private ? activeEvent.private_token : undefined,
          instagram: activeEvent.require_instagram ? instagram.trim() : undefined,
          phone: activeEvent.require_phone ? phone.trim() : undefined,
          // El precio no se manda: lo calcula el servidor desde la DB.
        })
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'No se pudo iniciar el pago. Intentá de nuevo.')
        submittingRef.current = false
        setSubmitting(false)
        return
      }

      // Nada de QR todavía: el servidor ni siquiera devuelve los tokens. Si el
      // pago no se acredita no hay entrada, que es el punto del cambio. Lo único
      // que se guarda es el email, para que /mi-entrada pueda recuperar las
      // entradas solo si el pago entra (aunque la persona vuelva más tarde).
      localStorage.setItem(LS_EMAIL, email.trim().toLowerCase())

      window.location.href = data.init_point
    } catch {
      setError('Sin conexión. Intentá de nuevo.')
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeEvent) return
    if (submittingRef.current) return

    if (conTipos && tipoSel?.estado_efectivo !== 'en_venta') {
      setError('Elegí un tipo de entrada')
      return
    }

    if (pagandoConMp) {
      handleMercadoPago()
      return
    }

    if (tipoSinPrecioExterior) {
      setError(`"${tipoSel?.nombre}" no se vende en ${monedaPago}. Elegí otra entrada.`)
      return
    }

    if (requiereComprobante && !receiptUrl) {
      setError('Subí el comprobante de pago para continuar')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError('')

    const validNames = attendeeNames.map(n => n.trim()).filter(n => n.length > 0)

    try {
      const res = await fetch('/api/registro-entrada', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...camposTipo(validNames),
          attendees: validNames.map(name => ({ name })),
          email: email.trim(),
          event_id: activeEvent.id,
          receipt_url: receiptUrl || undefined,
          private_token: activeEvent.is_private ? activeEvent.private_token : undefined,
          instagram: activeEvent.require_instagram ? instagram.trim() : undefined,
          phone: activeEvent.require_phone ? phone.trim() : undefined,
          moneda: pagandoDesdeExterior ? monedaPago : undefined,
          // El precio no se manda: lo resuelve el servidor desde la DB.
        })
      })

      const data = await res.json()

      if (res.status === 409) {
        setError(data.error || 'Conflicto al registrar. Intentá de nuevo.')
        submittingRef.current = false
        setSubmitting(false)
        return
      }

      if (!res.ok) {
        setError(data.error || 'Algo salió mal. Intentá de nuevo.')
        submittingRef.current = false
        setSubmitting(false)
        return
      }

      if (data.pendiente_verificacion) {
        localStorage.setItem(LS_EMAIL, email.trim().toLowerCase())
        setEnRevision(true)
        setSubmitted(true)
        return
      }

      persistirTickets(data.tickets)
      setSubmitted(true)
      setTimeout(() => navigate('/mi-entrada'), 1800)
    } catch {
      setError('Sin conexión. Intentá de nuevo.')
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  if (loadingEvent) {
    return <FormSkeleton />
  }

  const backgroundImage = activeEvent?.background_url ?? undefined

  if (!activeEvent) {
    return (
      <PublicLayout>
        <div className="flex-1 flex flex-col items-center px-5 pb-10 pt-2">
          <div className="w-full max-w-lg">
            <button onClick={() => navigate('/registro')} className="text-white/50 hover:text-white/80 transition-colors text-2xl leading-none">←</button>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 -mt-12">
            <CalendarDays className="text-manso-cream/40" size={40} strokeWidth={1.25} aria-hidden />
            <h2 className="text-2xl font-bold text-white">Este evento no está disponible</h2>
            <p className="text-gray-400 text-sm max-w-xs">El registro puede estar cerrado o el evento ya finalizó.</p>
            <button
              onClick={() => navigate('/registro')}
              className="text-terra-400 text-sm font-semibold hover:text-terra-300 transition-colors"
            >
              Ver otros eventos →
            </button>
          </div>
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout backgroundImage={backgroundImage} showHeader={!activeEvent.flyer_url}>
      <div className="flex-1 flex flex-col items-center px-5 pb-10">
        {activeEvent.flyer_url ? (
          // Con flyer, el flyer ocupa el lugar del logo: quien llega por el
          // link compartido ve a qué evento está entrando. Chico para que el
          // formulario siga a la vista; tocándolo se abre entero.
          <div className="relative w-full max-w-sm flex justify-center pt-12 mb-5">
            <button
              onClick={() => navigate(activeEvent.cowork_day ? '/cowork' : '/registro')}
              className="absolute left-0 top-12 text-white/50 hover:text-white/80 transition-colors text-2xl leading-none"
            >
              ←
            </button>
            <FlyerAmpliable src={activeEvent.flyer_url} alt={activeEvent.name} />
          </div>
        ) : (
          <div className="w-full max-w-sm mb-4 pt-2">
            <button
              onClick={() => navigate(activeEvent.cowork_day ? '/cowork' : '/registro')}
              className="text-white/50 hover:text-white/80 transition-colors text-2xl leading-none"
            >
              ←
            </button>
          </div>
        )}

        <div className="text-center mb-7">
          <p className="text-white/70 text-sm font-semibold uppercase mb-1">
            {activeEvent.start_date
              ? new Date(activeEvent.start_date).toLocaleString('es-AR', {
                  weekday: 'long', day: 'numeric', month: 'long',
                  hour: '2-digit', minute: '2-digit',
                })
              : 'Esta noche'}
          </p>
          <h2 className="text-3xl font-bold text-white">{activeEvent.name}</h2>
          {activeEvent.is_paid && activeEvent.regular_ticket_price > 0 && (
            <div className="mt-2 space-y-1">
              {!conTipos && (
                <p className="text-terra-400 text-sm font-medium">
                  Entrada general · {formatearPlata(ticketPrice, monedaMostrada)}
                </p>
              )}
              {!pagandoConMp && !pagandoDesdeExterior && (
                <div className="inline-block bg-white/5 border border-white/20 rounded-xl px-5 py-2.5">
                  <span className="text-white font-bold text-sm">Alias: </span>
                  <span className="text-white font-mono font-semibold tracking-wide">{activeEvent.ticket_alias_pago || venueConfig?.alias_pago || 'MANSO.CLUB'}</span>
                </div>
              )}
            </div>
          )}
          {!activeEvent.is_paid && (
            <p className="mt-2 text-terra-400/70 text-sm font-medium">
              Entrada gratuita
            </p>
          )}
          {capacityInfo && (
            <p className={`mt-3 text-xs font-medium ${capacityInfo.current >= capacityInfo.max ? 'text-red-400' : 'text-gray-400'}`}>
              {capacityInfo.current} / {capacityInfo.max} lugares reservados
            </p>
          )}
        </div>

        <div className="max-w-sm w-full mx-auto">
          <div className="bg-black/60 backdrop-blur-md border border-white/25 rounded-3xl p-6 space-y-5 shadow-2xl">
            <div>
              <h3 className="text-white font-bold text-xl">Reservá tu lugar</h3>
              <p className="text-gray-300 text-sm mt-1.5">
                Descargá el QR a continuación :)
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="text-white/70 text-xs font-medium mb-1.5 block">Tu email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  placeholder="email@ejemplo.com"
                  className="w-full bg-white/15 border border-white/25 rounded-2xl px-4 py-3.5 text-white placeholder-gray-400 focus:outline-none focus:border-terra-400 transition-colors text-sm"
                />
              </div>

              {conTipos && (
                <div className="space-y-2">
                  <label className="text-white/70 text-xs font-medium block">Tipo de entrada</label>
                  {tipos.map(t => {
                    const precioExt = pagandoDesdeExterior ? precioEn(monedaPago, t, t.precio) : null
                    const disponible = t.estado_efectivo === 'en_venta' && (!pagandoDesdeExterior || precioExt !== null)
                    const elegido = t.id === tipoId
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={!disponible}
                        onClick={() => elegirTipo(t)}
                        className={`w-full text-left rounded-2xl px-4 py-3 border transition-colors ${
                          elegido
                            ? 'bg-terra-600/30 border-terra-400 text-white'
                            : 'bg-white/5 border-white/25 text-gray-200 hover:bg-white/10'
                        } disabled:opacity-40 disabled:hover:bg-white/5`}
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="text-sm font-semibold">{t.nombre}</span>
                          <span className="text-sm font-medium whitespace-nowrap">
                            {t.estado_efectivo !== 'en_venta'
                              ? ETIQUETA_ESTADO[t.estado_efectivo]
                              : pagandoDesdeExterior
                                ? precioExt !== null ? formatearPlata(precioExt, monedaPago) : `No ${monedaPago}`
                                : `$${t.precio.toLocaleString('es-AR')}`}
                          </span>
                        </span>
                        {t.descripcion && <span className="block text-xs text-gray-400 mt-0.5">{t.descripcion}</span>}
                        {textoVales({ comida: t.vales_comida, bebida: t.vales_bebida, trago: t.vales_trago }) && (
                          <span className="flex flex-wrap gap-1.5 mt-1.5">
                            {TIPOS_VALE.filter(v => t[`vales_${v.tipo}`] > 0).map(v => (
                              <span key={v.tipo} className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-gray-200">
                                {v.emoji} {t[`vales_${v.tipo}`]} {t[`vales_${v.tipo}`] === 1 ? v.singular : v.plural}
                              </span>
                            ))}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              {conTipos && tipoSel && cantidadMax > 1 && (
                <div className="flex items-center justify-between">
                  <label className="text-white/70 text-xs font-medium">{esPack ? 'Cantidad de packs' : 'Cantidad'}</label>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => cambiarCantidad(cantidad - 1)} disabled={cantidad <= 1}
                      aria-label="Menos"
                      className="w-9 h-9 rounded-xl bg-white/10 text-white text-lg disabled:opacity-30">−</button>
                    <span className="text-white font-semibold w-6 text-center">{cantidad}</span>
                    <button type="button" onClick={() => cambiarCantidad(cantidad + 1)} disabled={cantidad >= cantidadMax}
                      aria-label="Más"
                      className="w-9 h-9 rounded-xl bg-white/10 text-white text-lg disabled:opacity-30">+</button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <label className="text-white/70 text-xs font-medium block">
                  {conTipos && esPack ? 'A nombre de' : 'Nombres de los asistentes'}
                </label>

                {(conTipos ? attendeeNames.slice(0, esPack ? 1 : cantidad) : attendeeNames).map((nameValue, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={nameValue}
                      onChange={e => setAttendeeName(i, e.target.value)}
                      required
                      autoComplete="name"
                      placeholder={conTipos && esPack ? 'Nombre y apellido' : `Asistente ${i + 1}`}
                      className="flex-1 bg-white/15 border border-white/25 rounded-2xl px-4 py-3.5 text-white placeholder-gray-400 focus:outline-none focus:border-terra-400 transition-colors text-sm"
                    />
                    {!conTipos && attendeeNames.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeAttendee(i)}
                        className="w-10 h-10 flex items-center justify-center rounded-xl bg-red-900/40 hover:bg-red-800/60 text-red-400 transition-colors flex-shrink-0"
                        aria-label="Quitar acompañante"
                      >
                        <X size={18} strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                ))}
                {conTipos && esPack && tipoSel && (
                  <p className="text-gray-400 text-xs">
                    Te llegan {tipoSel.entradas_por_unidad * cantidad} QR a este nombre, uno por persona.
                    {textoVales({ comida: tipoSel.vales_comida, bebida: tipoSel.vales_bebida, trago: tipoSel.vales_trago }) &&
                      ` Cada QR trae ${textoVales({ comida: tipoSel.vales_comida, bebida: tipoSel.vales_bebida, trago: tipoSel.vales_trago })}.`}
                  </p>
                )}
              </div>

              {valesAElegir.length > 0 && (
                <div className="space-y-3">
                  <div>
                    <p className="text-white/70 text-xs font-medium">
                      {totalEntradas > 1 ? 'Elegí para cada entrada' : 'Elegí lo que querés'}
                    </p>
                    <p className="text-gray-400 text-xs mt-0.5">Lo retirás en la barra mostrando tu QR.</p>
                  </div>
                  {Array.from({ length: totalEntradas }, (_, qr) => {
                    const nombre = esPack
                      ? `QR ${qr + 1} de ${totalEntradas}`
                      : attendeeNames[qr]?.trim() || `Entrada ${qr + 1}`
                    return (
                      <fieldset key={qr} className="rounded-2xl border border-white/15 bg-white/5 p-3 space-y-3">
                        {totalEntradas > 1 && <legend className="px-1 text-white text-sm font-semibold">{nombre}</legend>}
                        {valesAElegir.map(v => (
                          <div key={v.tipo} role="radiogroup" aria-label={`${v.singular} de ${nombre}`}>
                            <p className="text-xs text-gray-300 mb-1.5"><span aria-hidden>{v.emoji}</span> {v.singular.charAt(0).toUpperCase() + v.singular.slice(1)}</p>
                            <div className="flex flex-wrap gap-1.5">
                              {tipoSel!.opciones_vales[v.tipo]!.map(op => {
                                const activa = elecciones[qr]?.[v.tipo] === op
                                return (
                                  <button key={op} type="button" role="radio" aria-checked={activa}
                                    onClick={() => elegir(qr, v.tipo, op)}
                                    className={`text-left text-xs px-3 py-2 rounded-xl border transition-colors ${
                                      activa
                                        ? 'border-terra-400 bg-terra-600/30 text-white'
                                        : 'border-white/20 bg-white/5 text-gray-300 hover:text-white hover:border-white/40'
                                    }`}>
                                    {activa && <Check size={12} className="inline -mt-0.5 mr-1" aria-hidden />}{op}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        ))}
                      </fieldset>
                    )
                  })}
                </div>
              )}

              {!conTipos && !activeEvent.one_ticket_per_email && (
                <button
                  type="button"
                  onClick={addAttendee}
                  className="w-full flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-dashed border-white/20 rounded-2xl py-3 text-gray-400 hover:text-gray-200 transition-colors text-sm"
                >
                  <span className="text-lg">+</span> Agregar otra entrada
                </button>
              )}

              {activeEvent.cowork_day && (activeEvent.require_instagram || activeEvent.require_phone) && (
                <div className="flex items-start gap-3 p-3 bg-white/5 border border-white/25 rounded-2xl">
                  <Users className="text-gray-300 flex-shrink-0 mt-0.5" size={18} strokeWidth={1.5} aria-hidden />
                  <p className="text-gray-300 text-xs leading-relaxed">
                    {coworkLanding.notaDatos}
                  </p>
                </div>
              )}

              {activeEvent.require_instagram && (
                <div>
                  <label className="text-white/70 text-xs font-medium mb-1.5 block">Instagram <span className="text-red-400">*</span></label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-sm">@</span>
                    <input
                      type="text"
                      value={instagram}
                      onChange={e => setInstagram(e.target.value.replace(/^@/, ''))}
                      required
                      placeholder=""
                      className="w-full bg-white/15 border border-white/25 rounded-2xl pl-8 pr-4 py-3.5 text-white placeholder-gray-400 focus:outline-none focus:border-terra-400 transition-colors text-sm"
                    />
                  </div>
                </div>
              )}

              {activeEvent.require_phone && (
                <div>
                  <label className="text-white/70 text-xs font-medium mb-1.5 block">Teléfono <span className="text-red-400">*</span></label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    required
                    placeholder="Ej: 11 2345 6789"
                    className="w-full bg-white/15 border border-white/25 rounded-2xl px-4 py-3.5 text-white placeholder-gray-400 focus:outline-none focus:border-terra-400 transition-colors text-sm"
                  />
                </div>
              )}

              {activeEvent.is_paid && (
                <>
                  <div className="border-t border-white/20" />

                  {/* Selector visible sólo cuando el evento acepta más de una vía */}
                  {[aceptaMp, aceptaTransferencia, aceptaExterior].filter(Boolean).length > 1 && (
                    <div className="space-y-2">
                      <p className="text-white/70 text-xs font-medium">¿Cómo querés pagar?</p>
                      <div className={`grid gap-2 ${[aceptaMp, aceptaTransferencia, aceptaExterior].filter(Boolean).length > 2 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                        {aceptaTransferencia && (
                        <button
                          type="button"
                          onClick={() => setMetodoPago('transferencia')}
                          className={`rounded-2xl py-3 px-3 text-sm font-semibold transition-all active:scale-95 border ${
                            metodoPago === 'transferencia'
                              ? 'bg-terra-600 border-terra-500 text-white'
                              : 'bg-white/5 border-white/25 text-gray-300 hover:bg-white/10'
                          }`}
                        >
                          Transferencia
                        </button>
                        )}
                        {aceptaMp && (
                        <button
                          type="button"
                          onClick={() => setMetodoPago('mercadopago')}
                          className={`rounded-2xl py-3 px-3 text-sm font-semibold transition-all active:scale-95 border ${
                            metodoPago === 'mercadopago'
                              ? 'bg-terra-600 border-terra-500 text-white'
                              : 'bg-white/5 border-white/25 text-gray-300 hover:bg-white/10'
                          }`}
                        >
                          Mercado Pago
                        </button>
                        )}
                        {aceptaExterior && (
                          <button
                            type="button"
                            onClick={() => setMetodoPago('exterior')}
                            className={`rounded-2xl py-3 px-3 text-sm font-semibold transition-all active:scale-95 border leading-tight ${
                              metodoPago === 'exterior'
                                ? 'bg-terra-600 border-terra-500 text-white'
                                : 'bg-white/5 border-white/25 text-gray-300 hover:bg-white/10'
                            }`}
                          >
                            <span className="flex items-center justify-center gap-1.5">
                              <Globe size={14} aria-hidden /> Exterior
                            </span>
                            <span className="block text-[10px] font-normal opacity-80">From abroad</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {pagandoDesdeExterior && (
                    <div className="space-y-3">
                      {monedasExterior.length > 1 && (
                        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Moneda / Currency">
                          {monedasExterior.map(m => (
                            <button
                              key={m}
                              type="button"
                              role="radio"
                              aria-checked={monedaPago === m}
                              onClick={() => setMonedaExt(m)}
                              className={`rounded-2xl py-2.5 px-3 text-sm font-semibold transition-all active:scale-95 border ${
                                monedaPago === m
                                  ? 'bg-white text-black border-white'
                                  : 'bg-white/5 border-white/25 text-gray-300 hover:bg-white/10'
                              }`}
                            >
                              {RED_EXTERIOR[m].titulo}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="bg-white/5 border border-white/20 rounded-2xl p-4 space-y-3">
                        <p className="text-white text-xs font-semibold uppercase tracking-wide">
                          {RED_EXTERIOR[monedaPago].titulo} · Bank details
                        </p>
                        <dl className="space-y-2">
                          {datosCuentaExt.map((d, i) => {
                            const clave = `${monedaPago}-${i}`
                            return (
                              <div key={clave} className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  {d.etiqueta && <dt className="text-gray-400 text-[11px]">{d.etiqueta}</dt>}
                                  <dd className="text-white text-sm font-mono break-all">{d.valor}</dd>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(valorParaCopiar(d))
                                    setCopiado(clave)
                                    setTimeout(() => setCopiado(c => (c === clave ? null : c)), 1500)
                                  }}
                                  aria-label={`Copiar ${d.etiqueta || d.valor}`}
                                  className="shrink-0 w-11 h-11 -mr-2 flex items-center justify-center text-gray-400 hover:text-white"
                                >
                                  {copiado === clave ? <Check size={16} className="text-olive-300" /> : <Copy size={16} />}
                                </button>
                              </div>
                            )
                          })}
                        </dl>
                        <p className="text-gray-400 text-xs leading-relaxed">{RED_EXTERIOR[monedaPago].aclaracion}</p>
                        <p className="text-gray-400 text-xs leading-relaxed">
                          Transfer the exact amount, then upload the receipt below. Your ticket is emailed once we confirm the payment.
                          <span className="block mt-1 text-gray-500">Transferí el monto exacto y subí el comprobante. La entrada te llega por mail cuando confirmamos el pago.</span>
                        </p>
                      </div>
                    </div>
                  )}

                  {unidades > 0 && ticketPrice > 0 && (
                    <div className="bg-terra-950/40 border border-terra-800/40 rounded-2xl p-4 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-300">{conTipos && tipoSel ? tipoSel.nombre : 'Entradas'}</span>
                        <span className="text-white font-medium">{unidades} × {formatearPlata(ticketPrice, monedaMostrada)}</span>
                      </div>
                      <div className="border-t border-terra-800/30 pt-2 flex justify-between">
                        <span className="text-white font-semibold">Total a pagar</span>
                        <span className="text-terra-300 font-bold text-lg">{formatearPlata(totalAmount, monedaMostrada)}</span>
                      </div>

                      {!pagandoConMp && !pagandoDesdeExterior && (activeEvent.ticket_alias_pago || venueConfig?.alias_pago || activeEvent.ticket_cbu_pago || venueConfig?.cbu_pago) && (
                        <div className="mt-3 pt-3 border-t border-terra-800/30 text-xs space-y-1">
                          <p className="text-gray-400 font-medium mb-1">Datos para transferencia:</p>
                          {(activeEvent.ticket_alias_pago || venueConfig?.alias_pago) && (
                            <p className="text-gray-300 flex justify-between">
                              <span>Alias:</span>
                              <button
                                type="button"
                                onClick={() => navigator.clipboard.writeText(activeEvent.ticket_alias_pago || venueConfig?.alias_pago || '')}
                                className="text-white font-mono hover:text-terra-300 transition-colors"
                              >
                                {activeEvent.ticket_alias_pago || venueConfig?.alias_pago}
                              </button>
                            </p>
                          )}
                          {(activeEvent.ticket_cbu_pago || venueConfig?.cbu_pago) && (
                            <p className="text-gray-300 flex justify-between">
                              <span>CBU:</span>
                              <button
                                type="button"
                                onClick={() => navigator.clipboard.writeText(activeEvent.ticket_cbu_pago || venueConfig?.cbu_pago || '')}
                                className="text-white font-mono hover:text-terra-300 transition-colors text-xs"
                              >
                                {activeEvent.ticket_cbu_pago || venueConfig?.cbu_pago}
                              </button>
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {pagandoConMp && (
                    <div className="flex items-start gap-3 p-3 bg-white/5 border border-white/25 rounded-2xl">
                      <Lock className="text-gray-300 flex-shrink-0 mt-0.5" size={18} strokeWidth={1.5} aria-hidden />
                      <p className="text-gray-300 text-xs leading-relaxed">
                        Te vamos a llevar a Mercado Pago. Apenas se acredite el
                        pago volvés acá y te aparece tu QR. Si no completás el
                        pago no se genera la entrada.
                      </p>
                    </div>
                  )}

                  {requiereComprobante && (
                  <div className="space-y-3">
                    <p className="text-white text-sm font-medium">Subí tu comprobante de pago</p>
                    {!receiptUrl ? (
                      <label className="flex flex-col items-center gap-2 p-4 border-2 border-dashed border-white/25 rounded-2xl cursor-pointer hover:border-terra-400/50 transition-colors">
                        {uploading ? (
                          <div className="flex items-center gap-2 text-gray-400">
                            <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-terra-400" />
                            <span className="text-sm">Subiendo...</span>
                          </div>
                        ) : (
                          <>
                            <Paperclip className="text-gray-400" size={22} strokeWidth={1.5} aria-hidden />
                            <span className="text-gray-400 text-sm">Tocá para seleccionar una foto</span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={ev => {
                            const file = ev.target.files?.[0]
                            if (file) handleReceiptUpload(file)
                            ev.target.value = ''
                          }}
                        />
                      </label>
                    ) : (
                      <div className="flex items-center gap-3 p-3 bg-olive-900/40 border border-olive-700/50 rounded-2xl">
                        <Check className="text-olive-300 flex-shrink-0" size={18} strokeWidth={2} aria-hidden />
                        <div className="flex-1 min-w-0">
                          <p className="text-olive-200 text-sm font-medium">Comprobante subido</p>
                          <p className="text-gray-400 text-xs truncate">{receiptFile?.name}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => { setReceiptFile(null); setReceiptUrl('') }}
                          className="text-gray-400 hover:text-red-400 transition-colors"
                          aria-label="Quitar comprobante"
                        >
                          <X size={16} strokeWidth={1.5} />
                        </button>
                      </div>
                    )}
                    {uploadError && <p className="text-red-400 text-sm text-center">{uploadError}</p>}
                  </div>
                  )}
                </>
              )}

              {error && <p className="text-red-400 text-sm text-center">{error}</p>}

              {submitted ? (
                <div className="flex flex-col items-center gap-2 py-4">
                  <div className="w-12 h-12 rounded-full bg-terra-500/20 border border-terra-500/40 flex items-center justify-center">
                    <svg className="w-6 h-6 text-terra-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <p className="text-white font-semibold text-sm">¡Entrada registrada!</p>
                  {enRevision ? (
                    <p className="text-gray-400 text-xs text-center max-w-xs">
                      Estamos revisando tu comprobante. Cuando lo confirmemos te mandamos el QR a <span className="text-white">{email.trim().toLowerCase()}</span>.
                    </p>
                  ) : (
                    <p className="text-gray-400 text-xs">Preparando tu QR...</p>
                  )}
                </div>
              ) : capacityInfo && capacityInfo.current >= capacityInfo.max ? (
                <p className="text-center text-red-400 text-sm font-medium py-3">Evento completo</p>
              ) : (
                <button
                  type="submit"
                  disabled={submitting || !email.trim() || nombresFaltantes || eleccionesFaltantes || (conTipos && tipoSel?.estado_efectivo !== 'en_venta') || tipoSinPrecioExterior || (requiereComprobante && !receiptUrl) || (activeEvent.require_instagram && !instagram.trim()) || (activeEvent.require_phone && !phone.trim())}
                  className="w-full bg-terra-600 hover:bg-terra-500 disabled:bg-white/10 disabled:text-gray-400 text-white font-semibold py-4 rounded-2xl transition-all active:scale-95 text-sm"
                >
                  {submitting
                    ? (pagandoConMp ? 'Redirigiendo a Mercado Pago...' : 'Generando entradas...')
                    : pagandoConMp
                      ? `Pagar $${totalAmount.toLocaleString('es-AR')} con Mercado Pago →`
                      : totalEntradas > 1
                        ? `Reservar ${totalEntradas} entradas →`
                        : 'Quiero mi entrada →'}
                </button>
              )}
            </form>
          </div>


        </div>
      </div>
    </PublicLayout>
  )
}

function FlyerAmpliable({ src, alt }: { src: string; alt: string }) {
  const [abierto, setAbierto] = useState(false)

  useEffect(() => {
    if (!abierto) return
    const cerrarConEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('keydown', cerrarConEscape)
    return () => document.removeEventListener('keydown', cerrarConEscape)
  }, [abierto])

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label="Ver el flyer completo"
        className="relative block active:scale-95 transition-transform"
      >
        <img
          src={src}
          alt={alt}
          className="block w-auto h-auto max-w-[200px] max-h-[240px] rounded-2xl border border-white/20 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.8)]"
        />
        <span className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/60 backdrop-blur flex items-center justify-center text-white/90">
          <Maximize2 size={13} aria-hidden />
        </span>
      </button>

      {abierto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setAbierto(false)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center px-5 animate-fade-in"
        >
          <button
            type="button"
            onClick={() => setAbierto(false)}
            aria-label="Cerrar"
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white"
          >
            <X size={20} aria-hidden />
          </button>
          <img src={src} alt={alt} className="w-full max-w-lg max-h-[80vh] object-contain rounded-2xl" />
          <p className="text-white/50 text-xs mt-4">Tocá afuera para volver</p>
        </div>
      )}
    </>
  )
}

function FormSkeleton() {
  // Sin logo: casi todos los eventos tienen flyer, así que se reserva su
  // lugar y el formulario no salta cuando llega.
  return (
    <PublicLayout showHeader={false}>
      <div className="flex-1 flex flex-col items-center px-5 pb-10">
        <div className="w-full max-w-sm flex justify-center pt-12 mb-5">
          <div className="w-[168px] aspect-[4/5] rounded-2xl bg-white/10" />
        </div>
        <div className="text-center mb-7">
          <div className="h-4 w-24 bg-white/10 rounded-full mx-auto mb-2" />
          <div className="h-8 w-48 bg-white/10 rounded-lg mx-auto" />
        </div>
        <div className="max-w-sm w-full mx-auto">
          <div className="rounded-3xl p-6 space-y-5 border border-white/20 bg-neutral-900">
            <div className="h-6 w-36 bg-white/10 rounded" />
            <div className="h-4 w-56 bg-white/10 rounded" />
            <div className="h-12 w-full bg-white/10 rounded-2xl" />
            <div className="h-12 w-full bg-white/10 rounded-2xl" />
            <div className="h-12 w-full bg-white/10 rounded-2xl" />
          </div>
        </div>
      </div>
    </PublicLayout>
  )
}

export default function RegistroEntrada() {
  const [searchParams] = useSearchParams()
  const { slug } = useParams<{ slug: string }>()
  const eventQueryParam = searchParams.get('event')
  const tokenParam = searchParams.get('token') ?? undefined
  // ?otra=1 lo pone el botón "Comprar otra entrada" de /mi-entrada: es la
  // señal de que el asistente quiere el formulario aunque ya tenga entradas.
  const otraParam = searchParams.get('otra') === '1'
  // ?pago=exterior: llega desde el botón "Pay from abroad" de la web de BLUR.
  const exteriorParam = searchParams.get('pago') === 'exterior'

  if (slug) return <EventoForm key={slug} eventParam={slug} isSlug={true} privateToken={tokenParam} permitirOtra={otraParam} pagoExteriorInicial={exteriorParam} />
  if (eventQueryParam) return <EventoForm key={eventQueryParam} eventParam={eventQueryParam} isSlug={false} privateToken={tokenParam} permitirOtra={otraParam} pagoExteriorInicial={exteriorParam} />
  return <Cartelera />
}
