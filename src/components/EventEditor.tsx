import { useEffect, useState } from 'react'
import { Banknote, CalendarDays, CreditCard, Gift, Globe, InfinityIcon, Laptop, Lock, Mail, PartyPopper, Ticket, Users } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { useVenueConfig } from '../store/useVenueConfig'
import { previsualizarRecargo, parsearDecimal } from '../lib/mercadopago'
import AlertModal from './AlertModal'
import TiposEntradaEditor from './TiposEntradaEditor'
import { cargarTipos, guardarTipos, precioDesde, validarTipos, type TipoDraft } from '../lib/tiposEntrada'
import { FilaInterruptor, inputEvento, MasOpciones, OpcionTarjetas, Seccion } from './formEvento'
import { OPCIONES_PAGO, type PaymentMode } from '../lib/opcionesPago'
import { precioExteriorDeInput } from '../lib/pagoExterior'

interface Event {
  id: string
  name: string
  description?: string
  slug?: string | null
  start_date?: string
  is_paid: boolean
  regular_ticket_price: number
  ticket_alias_pago?: string | null
  ticket_cbu_pago?: string | null
  max_capacity: number | null
  is_private: boolean
  one_ticket_per_email: boolean
  require_instagram: boolean
  require_phone: boolean
  accepts_wildcard_qr: boolean
  cowork_day?: boolean
  direccion?: string | null
  payment_mode?: PaymentMode
  mp_surcharge_pct?: number
  exterior_habilitado?: boolean
  exterior_datos_usd?: string | null
  exterior_datos_eur?: string | null
  precio_usd?: number | null
  precio_eur?: number | null
}

interface Props {
  event: Event
  onDone: () => void
}

const slugify = (text: string) =>
  text.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')

const toLocalDatetime = (iso: string) => {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function EventEditor({ event, onDone }: Props) {
  const { updateEvent } = useAppStore()
  const direccionGeneral = useVenueConfig(s => s.direccion)

  const [form, setForm] = useState({
    name: event.name,
    slug: event.slug ?? '',
    description: event.description ?? '',
    ticketPrice: event.is_paid ? String(event.regular_ticket_price) : '',
    startDate: event.start_date ? toLocalDatetime(event.start_date) : '',
    direccion: event.direccion ?? '',
    aliasPago: event.ticket_alias_pago ?? '',
    cbuPago: event.ticket_cbu_pago ?? '',
    maxCapacity: event.max_capacity !== null ? String(event.max_capacity) : '',
    mpSurcharge: String(event.mp_surcharge_pct ?? 0),
    exteriorDatosUsd: event.exterior_datos_usd ?? '',
    exteriorDatosEur: event.exterior_datos_eur ?? '',
    precioUsd: event.precio_usd == null ? '' : String(Number(event.precio_usd)),
    precioEur: event.precio_eur == null ? '' : String(Number(event.precio_eur)),
  })
  const [exterior, setExterior] = useState(event.exterior_habilitado ?? false)
  const [isPaid, setIsPaid] = useState(event.is_paid)
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(event.payment_mode ?? 'transferencia')
  const [isPrivate, setIsPrivate] = useState(event.is_private)
  const [oneTicketPerEmail, setOneTicketPerEmail] = useState(event.one_ticket_per_email)
  const [requireInstagram, setRequireInstagram] = useState(event.require_instagram)
  const [requirePhone, setRequirePhone] = useState(event.require_phone)
  const [acceptsWildcardQr, setAcceptsWildcardQr] = useState(event.accepts_wildcard_qr)
  const [coworkDay, setCoworkDay] = useState(event.cowork_day ?? false)
  const [slugEdited, setSlugEdited] = useState(!!event.slug)
  const [saving, setSaving] = useState(false)
  const [tipos, setTipos] = useState<TipoDraft[]>([])
  const [idsTiposOriginales, setIdsTiposOriginales] = useState<string[]>([])
  const [tiposCargados, setTiposCargados] = useState(false)

  useEffect(() => {
    cargarTipos(event.id).then(t => {
      setTipos(t)
      setIdsTiposOriginales(t.flatMap(x => (x.id ? [x.id] : [])))
      setTiposCargados(true)
    })
  }, [event.id])

  // Con tipos, el precio sale de cada tipo y el campo único se esconde.
  const conTipos = tipos.length > 0
  const [alertModal, setAlertModal] = useState({
    isOpen: false,
    message: '',
    type: 'info' as 'info' | 'error' | 'warning' | 'success'
  })

  // Qué paga el asistente y qué le queda a Manso con el recargo actual.
  const previewRecargo = previsualizarRecargo(
    conTipos ? precioDesde(tipos) ?? 0 : parsearDecimal(form.ticketPrice),
    parsearDecimal(form.mpSurcharge)
  )

  const handleSave = async () => {
    if (!form.name.trim()) {
      setAlertModal({ isOpen: true, message: 'El nombre del evento es obligatorio', type: 'warning' })
      return
    }

    const errorTipos = validarTipos(tipos, isPaid)
    if (errorTipos) {
      setAlertModal({ isOpen: true, message: errorTipos, type: 'warning' })
      return
    }

    // Con tipos, regular_ticket_price queda como "desde $X": lo siguen leyendo
    // pantallas viejas y reportes, y no se usa para cobrar.
    const price = !isPaid ? 0 : conTipos ? precioDesde(tipos) ?? 0 : parseFloat(form.ticketPrice) || 0
    if (isPaid && price <= 0) {
      setAlertModal({ isOpen: true, message: 'El precio debe ser mayor a 0 para una entrada paga', type: 'warning' })
      return
    }

    const maxCap = form.maxCapacity.trim() ? parseInt(form.maxCapacity) : null
    if (maxCap !== null && (isNaN(maxCap) || maxCap <= 0)) {
      setAlertModal({ isOpen: true, message: 'La capacidad máxima debe ser un número positivo', type: 'warning' })
      return
    }

    // Recargo en es-AR: se acepta coma y se normaliza a punto para la DB.
    const surcharge = parsearDecimal(form.mpSurcharge)
    if (surcharge < 0 || surcharge > 100) {
      setAlertModal({ isOpen: true, message: 'El recargo debe estar entre 0 y 100%', type: 'warning' })
      return
    }

    // Pago desde el exterior: arranca apagado y se prende con los precios y
    // la cuenta cargados. Una moneda se ofrece si tiene cuenta y precio.
    for (const [v, m] of [[form.precioUsd, 'USD'], [form.precioEur, 'EUR']] as const) {
      if (v.trim() && precioExteriorDeInput(v) === null) {
        setAlertModal({ isOpen: true, message: `El precio en ${m} no es válido`, type: 'warning' })
        return
      }
    }
    if (isPaid && exterior) {
      const hayCuenta = !!(form.exteriorDatosUsd.trim() || form.exteriorDatosEur.trim())
      const hayPrecio = conTipos
        ? tipos.some(t => t.activo && (precioExteriorDeInput(t.precioUsd) || precioExteriorDeInput(t.precioEur)))
        : !!(precioExteriorDeInput(form.precioUsd) || precioExteriorDeInput(form.precioEur))
      if (!hayCuenta || !hayPrecio) {
        setAlertModal({
          isOpen: true,
          message: 'Para prender el pago desde el exterior cargá los datos de al menos una cuenta (USD o EUR) y su precio.',
          type: 'warning',
        })
        return
      }
    }

    // Un evento gratuito no tiene medio de pago que elegir.
    const modoPago: PaymentMode = isPaid ? paymentMode : 'transferencia'

    setSaving(true)
    try {
      await updateEvent(event.id, {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        slug: form.slug.trim() || slugify(form.name.trim()) || null,
        is_paid: isPaid,
        regular_ticket_price: price,
        invited_ticket_price: price,
        ticket_alias_pago: form.aliasPago.trim() || null,
        ticket_cbu_pago: form.cbuPago.trim() || null,
        start_date: form.startDate ? new Date(form.startDate).toISOString() : undefined,
        max_capacity: maxCap,
        is_private: isPrivate,
        one_ticket_per_email: oneTicketPerEmail,
        require_instagram: requireInstagram,
        require_phone: requirePhone,
        accepts_wildcard_qr: acceptsWildcardQr,
        cowork_day: coworkDay,
        direccion: form.direccion.trim() || null,
        payment_mode: modoPago,
        mp_surcharge_pct: surcharge,
        exterior_habilitado: isPaid && exterior,
        exterior_datos_usd: form.exteriorDatosUsd.trim() || null,
        exterior_datos_eur: form.exteriorDatosEur.trim() || null,
        precio_usd: precioExteriorDeInput(form.precioUsd),
        precio_eur: precioExteriorDeInput(form.precioEur),
      })
      if (tiposCargados) {
        await guardarTipos(event.id, tipos, idsTiposOriginales)
      }
      onDone()
    } catch {
      setAlertModal({ isOpen: true, message: 'Error al guardar los cambios', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 pt-4 border-t border-white/20">
      <Seccion numero={1} icono={<CalendarDays size={18} />} titulo="Lo básico">
        <div>
          <label htmlFor="ed-nombre" className="block text-sm font-medium text-gray-300 mb-2">Nombre del evento *</label>
          <input
            id="ed-nombre"
            type="text"
            value={form.name}
            onChange={(e) => {
              const name = e.target.value
              setForm(prev => ({
                ...prev,
                name,
                slug: slugEdited ? prev.slug : slugify(name),
              }))
            }}
            className={inputEvento}
          />
        </div>

        <div>
          <label htmlFor="ed-fecha" className="block text-sm font-medium text-gray-300 mb-2">Fecha y hora</label>
          <input
            id="ed-fecha"
            type="datetime-local"
            value={form.startDate}
            onChange={(e) => setForm(prev => ({ ...prev, startDate: e.target.value }))}
            className={`${inputEvento} [color-scheme:dark]`}
          />
        </div>

        <div>
          <label htmlFor="ed-descripcion" className="block text-sm font-medium text-gray-300 mb-2">Descripción</label>
          <textarea
            id="ed-descripcion"
            value={form.description}
            onChange={(e) => setForm(prev => ({ ...prev, description: e.target.value }))}
            rows={2}
            placeholder="Opcional"
            className={`${inputEvento} resize-none`}
          />
        </div>

        <MasOpciones
          titulo="Link y dirección"
          resumen={form.direccion.trim() || (form.slug ? `/registro/${form.slug}` : undefined)}
        >
          <div>
            <p className="block text-sm font-medium text-gray-300 mb-2">Link del evento</p>
            <div className="flex items-center gap-2 bg-neutral-900/80 border border-white/20 rounded-xl px-4 py-3 focus-within:ring-2 focus-within:ring-terra-500 focus-within:border-transparent">
              <span className="text-gray-400 text-sm whitespace-nowrap">/registro/</span>
              <input
                type="text"
                aria-label="Link del evento"
                value={form.slug}
                onChange={(e) => {
                  setSlugEdited(true)
                  setForm(prev => ({ ...prev, slug: slugify(e.target.value) }))
                }}
                className="flex-1 bg-transparent text-white text-sm placeholder-gray-600 focus:outline-none min-w-0"
              />
            </div>
          </div>
          {/* Dirección: vacía = la de Manso (Configuración) */}
          <div>
            <label htmlFor="ed-direccion" className="block text-sm font-medium text-gray-300 mb-2">Dirección</label>
            <input
              id="ed-direccion"
              type="text"
              value={form.direccion}
              onChange={(e) => setForm(prev => ({ ...prev, direccion: e.target.value }))}
              placeholder={direccionGeneral ? `La de siempre: ${direccionGeneral}` : 'Calle y número, barrio'}
              className={inputEvento}
            />
            <p className="text-gray-500 text-xs mt-1.5">Solo si este evento es en otro lugar.</p>
          </div>
        </MasOpciones>
      </Seccion>

      <Seccion numero={2} icono={<Users size={18} />} titulo="Quién entra">
        <OpcionTarjetas
          etiqueta="Tipo de fecha"
          valor={coworkDay ? 'cowork' : 'evento'}
          onChange={v => {
            const nuevo = v === 'cowork'
            setCoworkDay(nuevo)
            // Al marcarlo como Cowork Day se prenden los datos que pidió Ana
            // para saber quién viene. Se pueden apagar a mano después.
            if (nuevo && !coworkDay) {
              setRequireInstagram(true)
              setRequirePhone(true)
            }
          }}
          opciones={[
            { valor: 'evento', icono: <PartyPopper size={18} />, titulo: 'Evento', ayuda: 'Sale en la cartelera de eventos.' },
            { valor: 'cowork', icono: <Laptop size={18} />, titulo: 'Cowork Day', ayuda: 'Sale en /cowork y pide teléfono e Instagram.' },
          ]}
        />
        <OpcionTarjetas
          etiqueta="Visibilidad"
          valor={isPrivate ? 'privado' : 'publico'}
          onChange={v => setIsPrivate(v === 'privado')}
          opciones={[
            { valor: 'publico', icono: <Globe size={18} />, titulo: 'Público', ayuda: 'Aparece en la cartelera.' },
            { valor: 'privado', icono: <Lock size={18} />, titulo: 'Privado', ayuda: 'Solo entra quien tenga el link.' },
          ]}
        />
        <OpcionTarjetas
          etiqueta="Entradas por persona"
          valor={oneTicketPerEmail ? 'una' : 'libre'}
          onChange={v => setOneTicketPerEmail(v === 'una')}
          opciones={[
            { valor: 'libre', icono: <InfinityIcon size={18} />, titulo: 'Sin límite', ayuda: 'Un email puede sacar varias.' },
            { valor: 'una', icono: <Mail size={18} />, titulo: '1 por email', ayuda: 'Cada email saca una sola.' },
          ]}
        />

        <div>
          <label htmlFor="ed-capacidad" className="block text-sm font-medium text-gray-300 mb-2">Capacidad máxima</label>
          <input
            id="ed-capacidad"
            type="number" min="1"
            value={form.maxCapacity}
            onChange={(e) => setForm(prev => ({ ...prev, maxCapacity: e.target.value }))}
            onWheel={(e) => e.currentTarget.blur()}
            placeholder="Sin límite"
            className={inputEvento}
          />
        </div>

        <div>
          <p className="block text-sm font-medium text-gray-300 mb-2">Datos extra al registrarse</p>
          <div className="space-y-2">
            <FilaInterruptor texto="Pedir Instagram" activo={requireInstagram} onChange={setRequireInstagram} />
            <FilaInterruptor texto="Pedir teléfono" activo={requirePhone} onChange={setRequirePhone} />
          </div>
        </div>

        <div>
          <p className="block text-sm font-medium text-gray-300 mb-2">QR comodín (Frees para Manso)</p>
          <FilaInterruptor texto="Aceptar entrada gratis con QR comodín" activo={acceptsWildcardQr} onChange={setAcceptsWildcardQr} />
          {acceptsWildcardQr && <p className="text-xs text-gray-400 mt-1">Los QR registrados en el evento "Frees para Manso" van a poder ingresar gratis a este evento.</p>}
        </div>
      </Seccion>

      <Seccion numero={3} icono={<CreditCard size={18} />} titulo="Cobro">
        <OpcionTarjetas
          etiqueta="¿Se cobra la entrada?"
          valor={isPaid ? 'paga' : 'gratis'}
          onChange={v => setIsPaid(v === 'paga')}
          opciones={[
            { valor: 'gratis', icono: <Gift size={18} />, titulo: 'Gratis', ayuda: 'Solo se registran.' },
            { valor: 'paga', icono: <Banknote size={18} />, titulo: 'Paga', ayuda: 'Pagan para recibir el QR.' },
          ]}
        />

        {isPaid && (
          <>
            {conTipos ? (
              <p className="text-xs text-gray-400">El precio lo pone cada etapa o pack, más abajo.</p>
            ) : (
              <div>
                <label htmlFor="ed-precio" className="block text-sm font-medium text-gray-300 mb-2">Precio de entrada</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-medium" aria-hidden>$</span>
                  <input
                    id="ed-precio"
                    type="number" min="0"
                    value={form.ticketPrice}
                    onChange={(e) => setForm(prev => ({ ...prev, ticketPrice: e.target.value }))}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    className={`${inputEvento} pl-8`}
                  />
                </div>
              </div>
            )}

            <OpcionTarjetas
              etiqueta="¿Cómo se paga?"
              valor={paymentMode}
              onChange={setPaymentMode}
              opciones={OPCIONES_PAGO}
            />

            {paymentMode !== 'transferencia' && (
              <div>
                <label htmlFor="ed-recargo" className="block text-sm font-medium text-gray-300 mb-2">
                  Recargo por pagar con Mercado Pago
                </label>
                <div className="relative">
                  <input
                    id="ed-recargo"
                    type="text"
                    inputMode="decimal"
                    value={form.mpSurcharge}
                    onChange={(e) => setForm(prev => ({ ...prev, mpSurcharge: e.target.value }))}
                    placeholder="0"
                    className={`${inputEvento} pr-10`}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-medium" aria-hidden>%</span>
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  {previewRecargo
                    ? <>{conTipos ? 'La más barata sale' : 'La entrada sale'} <span className="text-white font-medium">${previewRecargo.conRecargo}</span> y entran <span className="text-white font-medium">${previewRecargo.neto}</span> netos, descontada la comisión de Mercado Pago (~4,3%).</>
                    : <>Mercado Pago descuenta alrededor del 4,3% de cada venta. Dejalo en 0 para absorberlo, o cargá un porcentaje para trasladarlo al precio.</>}
                </p>
              </div>
            )}

            {paymentMode !== 'mercadopago' && (
              <MasOpciones
                titulo="Alias y CBU para transferir"
                resumen={form.aliasPago.trim() || 'El general del venue'}
              >
                <div>
                  <label htmlFor="ed-alias" className="block text-sm font-medium text-gray-300 mb-2">Alias de pago</label>
                  <input id="ed-alias" type="text" value={form.aliasPago}
                    onChange={(e) => setForm(prev => ({ ...prev, aliasPago: e.target.value }))}
                    placeholder="Ej: PROD.NOCHE.123"
                    className={inputEvento}
                  />
                  <p className="text-xs text-gray-400 mt-1">Si lo dejás vacío, se usa el alias general del venue.</p>
                </div>
                <div>
                  <label htmlFor="ed-cbu" className="block text-sm font-medium text-gray-300 mb-2">CBU de pago</label>
                  <input id="ed-cbu" type="text" value={form.cbuPago}
                    onChange={(e) => setForm(prev => ({ ...prev, cbuPago: e.target.value }))}
                    placeholder="Opcional"
                    className={inputEvento}
                  />
                </div>
              </MasOpciones>
            )}

            <FilaInterruptor
              texto="Pago desde el exterior (USD / EUR)"
              activo={exterior}
              onChange={setExterior}
            />
            {exterior && (
              <div className="space-y-3 rounded-xl border border-white/10 bg-neutral-900/60 p-3">
                <p className="text-xs text-gray-400">
                  Transferencia en dólares (ACH) o euros (SEPA) con comprobante, igual que
                  una transferencia local: la entrada sale cuando se verifica el pago.
                  Una moneda se ofrece sólo si tiene cuenta cargada y precio.
                </p>
                {!conTipos && (
                  <div className="grid grid-cols-2 gap-2">
                    {(['USD', 'EUR'] as const).map(m => {
                      const campo = m === 'USD' ? 'precioUsd' : 'precioEur'
                      return (
                        <label key={m} className="text-xs text-gray-400">
                          Precio en {m}
                          <input type="text" inputMode="decimal" value={form[campo]}
                            onChange={(e) => setForm(prev => ({ ...prev, [campo]: e.target.value }))}
                            placeholder="No se vende"
                            className={`${inputEvento} mt-1`}
                          />
                        </label>
                      )
                    })}
                  </div>
                )}
                {conTipos && (
                  <p className="text-xs text-gray-400">Los precios en USD y EUR los pone cada etapa o pack, más abajo.</p>
                )}
                {(['USD', 'EUR'] as const).map(m => {
                  const campo = m === 'USD' ? 'exteriorDatosUsd' : 'exteriorDatosEur'
                  return (
                    <label key={m} className="block text-xs text-gray-400">
                      Cuenta en {m === 'USD' ? 'USD (ACH)' : 'EUR (SEPA)'}: un dato por línea, «Etiqueta: valor»
                      <textarea value={form[campo]} rows={5}
                        onChange={(e) => setForm(prev => ({ ...prev, [campo]: e.target.value }))}
                        placeholder={m === 'USD'
                          ? 'Account holder: …\nAccount number: …\nRouting number (ACH): …\nAccount type: …\nBank: …'
                          : 'Account holder: …\nIBAN: …\nBIC: …\nBank: …'}
                        className={`${inputEvento} mt-1 font-mono text-xs`}
                      />
                    </label>
                  )
                })}
              </div>
            )}
          </>
        )}
      </Seccion>

      {/* Tipos de entrada (039): etapas y packs con precio y cupo propios */}
      <Seccion numero={4} icono={<Ticket size={18} />} titulo="Etapas, packs y vales">
        {tiposCargados
          ? <TiposEntradaEditor tipos={tipos} onChange={setTipos} exterior={isPaid && exterior} />
          : <p className="text-xs text-gray-400">Cargando…</p>}
      </Seccion>

      {/* Acciones */}
      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 py-3 bg-terra-600 hover:bg-terra-700 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors"
        >
          {saving ? 'Guardando...' : 'Guardar cambios'}
        </button>
        <button
          onClick={onDone}
          disabled={saving}
          className="px-4 py-3 bg-white/10 hover:bg-white/20 text-gray-300 font-medium rounded-xl transition-colors"
        >
          Cancelar
        </button>
      </div>

      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
        message={alertModal.message}
        type={alertModal.type}
      />
    </div>
  )
}
