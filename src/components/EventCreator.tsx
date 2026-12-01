import { useState } from 'react'
import { Banknote, CalendarDays, CreditCard, Gift, Globe, InfinityIcon, Laptop, Lock, Mail, PartyPopper, Ticket, Users } from 'lucide-react'
import QRCode from 'qrcode'
import { useAppStore } from '../store/useAppStore'
import { previsualizarRecargo, parsearDecimal } from '../lib/mercadopago'
import AlertModal from '../components/AlertModal'
import TiposEntradaEditor from './TiposEntradaEditor'
import { guardarTipos, precioDesde, validarTipos, type TipoDraft } from '../lib/tiposEntrada'
import { inputEvento, MasOpciones, OpcionTarjetas, Seccion } from './formEvento'
import { OPCIONES_PAGO, type PaymentMode } from '../lib/opcionesPago'

interface Props {
  onCreated?: () => void
  /**
   * Arranca con "Cowork Day" elegido y sin el selector de tipo: cuando se crea
   * desde la pantalla de Cowork, el tipo ya está decidido.
   */
  coworkPorDefecto?: boolean
}

const slugify = (text: string) =>
  text.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')

export default function EventCreator({ onCreated, coworkPorDefecto = false }: Props) {
  const { addEvent } = useAppStore()

  const [form, setForm] = useState({ name: '', slug: '', description: '', ticketPrice: '', startDate: '', aliasPago: '', cbuPago: '', mpSurcharge: '0' })
  const [slugEdited, setSlugEdited] = useState(false)
  const [isPaid, setIsPaid] = useState(false)
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('transferencia')
  const [isPrivate, setIsPrivate] = useState(false)
  const [oneTicketPerEmail, setOneTicketPerEmail] = useState(false)
  const [coworkDay, setCoworkDay] = useState(coworkPorDefecto)
  const [qrCodeUrl, setQrCodeUrl] = useState('')
  const [createdEventName, setCreatedEventName] = useState('')
  const [saving, setSaving] = useState(false)
  const [tipos, setTipos] = useState<TipoDraft[]>([])
  const [avisoTipos, setAvisoTipos] = useState('')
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

  const handleCreate = async () => {
    if (!form.name.trim()) {
      setAlertModal({ isOpen: true, message: 'El nombre del evento es obligatorio', type: 'warning' })
      return
    }
    if (!form.startDate) {
      setAlertModal({ isOpen: true, message: 'La fecha del evento es obligatoria', type: 'warning' })
      return
    }
    const surcharge = parsearDecimal(form.mpSurcharge)
    if (surcharge < 0 || surcharge > 100) {
      setAlertModal({ isOpen: true, message: 'El recargo debe estar entre 0 y 100%', type: 'warning' })
      return
    }

    setAvisoTipos('')
    const errorTipos = validarTipos(tipos, isPaid)
    if (errorTipos) {
      setAlertModal({ isOpen: true, message: errorTipos, type: 'warning' })
      return
    }

    setSaving(true)
    try {
      // Con tipos, regular_ticket_price queda como "desde $X" de referencia.
      const price = !isPaid ? 0 : conTipos ? precioDesde(tipos) ?? 0 : parseFloat(form.ticketPrice) || 0
      if (isPaid && price <= 0) {
        setAlertModal({ isOpen: true, message: 'El precio debe ser mayor a 0 para una entrada paga', type: 'warning' })
        setSaving(false)
        return
      }
      const finalSlug = form.slug.trim() || slugify(form.name.trim())
      const event = await addEvent({
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        regular_ticket_price: price,
        invited_ticket_price: price,
        is_paid: isPaid,
        is_private: isPrivate,
        one_ticket_per_email: oneTicketPerEmail,
        // El Cowork Day siempre pide teléfono e Instagram: es el filtro que
        // pidió Ana para saber quién se sienta a trabajar en el salón.
        require_instagram: coworkDay,
        require_phone: coworkDay,
        accepts_wildcard_qr: false,
        cowork_day: coworkDay,
        // Un evento gratuito no tiene medio de pago que elegir.
        payment_mode: isPaid ? paymentMode : 'transferencia',
        mp_surcharge_pct: isPaid && paymentMode !== 'transferencia' ? surcharge : 0,
        // El pago desde el exterior nace apagado: se prende desde el editor
        // con la cuenta y los precios cargados.
        exterior_habilitado: false,
        exterior_datos_usd: null,
        exterior_datos_eur: null,
        precio_usd: null,
        precio_eur: null,
        is_active: true,
        registrations_open: true,
        max_capacity: null,
        start_date: new Date(form.startDate).toISOString(),
        ticket_alias_pago: form.aliasPago.trim() || null,
        ticket_cbu_pago: form.cbuPago.trim() || null,
        slug: finalSlug || null,
      })

      // Los tipos necesitan el id del evento, por eso van después. Si fallan,
      // el evento ya existe: se avisa y se cargan desde Editar.
      if (tipos.length > 0) {
        try {
          await guardarTipos(event.id, tipos, [])
        } catch (err) {
          // Va en la pantalla del QR (que es la que queda a la vista), no en
          // el AlertModal, que sólo se monta en el formulario.
          setAvisoTipos('El evento se creó, pero no se pudieron guardar las etapas y packs. Cargalos desde Editar. (' + (err as Error).message + ')')
        }
      }

      const baseUrl = event.slug
        ? `${window.location.origin}/registro/${event.slug}`
        : `${window.location.origin}/registro?event=${event.id}`
      const qrData = event.is_private && event.private_token
        ? `${baseUrl}${event.slug ? '?' : '&'}token=${event.private_token}`
        : baseUrl
      const url = await QRCode.toDataURL(qrData, {
        width: 300,
        margin: 2,
        color: { dark: '#000000', light: '#FFFFFF' },
      })

      setQrCodeUrl(url)
      setCreatedEventName(form.name.trim())
      setForm({ name: '', slug: '', description: '', ticketPrice: '', startDate: '', aliasPago: '', cbuPago: '', mpSurcharge: '0' })
      setTipos([])
      setSlugEdited(false)
      setCoworkDay(coworkPorDefecto)
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: 'Error al iniciar el evento: ' + (error as Error).message,
        type: 'error'
      })
    } finally {
      setSaving(false)
    }
  }

  const downloadQR = () => {
    if (!qrCodeUrl) return
    const link = document.createElement('a')
    link.href = qrCodeUrl
    link.download = `manso-${createdEventName.replace(/\s+/g, '-').toLowerCase()}.png`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  if (qrCodeUrl) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col items-center space-y-4">
          <div className="bg-white p-4 rounded-2xl">
            <img src={qrCodeUrl} alt="QR del evento" className="w-56 h-56" />
          </div>
          <div className="text-center space-y-1">
            <p className="text-terra-400 font-semibold text-lg">{createdEventName}</p>
            <p className="text-sm text-gray-400">Evento en operación — compartí este QR para el registro público</p>
          </div>
          {avisoTipos && (
            <p className="text-sm text-orange-400 text-center">{avisoTipos}</p>
          )}
        </div>
        <button
          onClick={downloadQR}
          className="w-full py-3 bg-terra-600 hover:bg-terra-700 text-white font-semibold rounded-xl transition-colors"
        >
          Descargar QR
        </button>
        <button
          onClick={() => onCreated?.()}
          className="w-full py-2 text-gray-400 hover:text-gray-300 text-sm transition-colors"
        >
          Listo
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Seccion numero={1} icono={<CalendarDays size={18} />} titulo="Lo básico">
        <div>
          <label htmlFor="ev-nombre" className="block text-sm font-medium text-gray-300 mb-2">Nombre del evento *</label>
          <input
            id="ev-nombre"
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
            placeholder="Ej: La Nube — Vinilos"
            className={inputEvento}
          />
        </div>

        <div>
          <label htmlFor="ev-fecha" className="block text-sm font-medium text-gray-300 mb-2">Fecha y hora *</label>
          <input
            id="ev-fecha"
            type="datetime-local"
            value={form.startDate}
            onChange={(e) => setForm(prev => ({ ...prev, startDate: e.target.value }))}
            className={`${inputEvento} [color-scheme:dark]`}
          />
        </div>

        <div>
          <label htmlFor="ev-descripcion" className="block text-sm font-medium text-gray-300 mb-2">Descripción</label>
          <textarea
            id="ev-descripcion"
            value={form.description}
            onChange={(e) => setForm(prev => ({ ...prev, description: e.target.value }))}
            rows={2}
            placeholder="Opcional"
            className={`${inputEvento} resize-none`}
          />
        </div>

        <MasOpciones titulo="Link del evento" resumen={form.slug ? `/registro/${form.slug}` : undefined}>
          <div>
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
                placeholder="la-nube-vinilos"
                className="flex-1 bg-transparent text-white text-sm placeholder-gray-600 focus:outline-none min-w-0"
              />
            </div>
            <p className="text-xs text-gray-400 mt-1">Se genera automáticamente desde el nombre. Podés editarlo.</p>
          </div>
        </MasOpciones>
      </Seccion>

      <Seccion numero={2} icono={<Users size={18} />} titulo="Quién entra">
        {!coworkPorDefecto && (
          <OpcionTarjetas
            etiqueta="Tipo de fecha"
            valor={coworkDay ? 'cowork' : 'evento'}
            onChange={v => setCoworkDay(v === 'cowork')}
            opciones={[
              { valor: 'evento', icono: <PartyPopper size={18} />, titulo: 'Evento', ayuda: 'Sale en la cartelera de eventos.' },
              { valor: 'cowork', icono: <Laptop size={18} />, titulo: 'Cowork Day', ayuda: 'Sale en /cowork y pide teléfono e Instagram.' },
            ]}
          />
        )}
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
                <label htmlFor="ev-precio" className="block text-sm font-medium text-gray-300 mb-2">Precio de entrada</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-medium" aria-hidden>$</span>
                  <input
                    id="ev-precio"
                    type="number"
                    min="0"
                    value={form.ticketPrice}
                    onChange={(e) => setForm(prev => ({ ...prev, ticketPrice: e.target.value }))}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    className={`${inputEvento} pl-8`}
                  />
                </div>
                <p className="text-xs text-gray-400 mt-1">Se aplica igual para regular e invitado.</p>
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
                <label htmlFor="ev-recargo" className="block text-sm font-medium text-gray-300 mb-2">
                  Recargo por pagar con Mercado Pago
                </label>
                <div className="relative">
                  <input
                    id="ev-recargo"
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
                  <label htmlFor="ev-alias" className="block text-sm font-medium text-gray-300 mb-2">Alias de pago</label>
                  <input
                    id="ev-alias"
                    type="text"
                    value={form.aliasPago}
                    onChange={(e) => setForm(prev => ({ ...prev, aliasPago: e.target.value }))}
                    placeholder="Ej: PROD.NOCHE.123"
                    className={inputEvento}
                  />
                  <p className="text-xs text-gray-400 mt-1">Si lo dejás vacío, se usa el alias general del venue.</p>
                </div>
                <div>
                  <label htmlFor="ev-cbu" className="block text-sm font-medium text-gray-300 mb-2">CBU de pago</label>
                  <input
                    id="ev-cbu"
                    type="text"
                    value={form.cbuPago}
                    onChange={(e) => setForm(prev => ({ ...prev, cbuPago: e.target.value }))}
                    placeholder="Opcional"
                    className={inputEvento}
                  />
                </div>
              </MasOpciones>
            )}
          </>
        )}
      </Seccion>

      {/* Tipos de entrada (039): etapas y packs con precio y cupo propios */}
      <Seccion numero={4} icono={<Ticket size={18} />} titulo="Etapas, packs y vales">
        <TiposEntradaEditor tipos={tipos} onChange={setTipos} />
      </Seccion>

      <button
        onClick={handleCreate}
        disabled={saving}
        className="w-full py-4 bg-terra-600 hover:bg-terra-700 disabled:opacity-50 text-white font-semibold text-lg rounded-xl transition-colors"
      >
        {saving ? 'Iniciando...' : 'Iniciar evento'}
      </button>

      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
        message={alertModal.message}
        type={alertModal.type}
      />
    </div>
  )
}
