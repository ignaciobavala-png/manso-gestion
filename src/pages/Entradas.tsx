import Cargando from '../components/Cargando'
import { Check, Users, User } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import QrScanner, { OPCIONES_ESCANER } from '../lib/escanerQr'
import { useAppStore } from '../store/useAppStore'
import { supabase } from '../lib/supabase'
import { esReservada, etiquetaTipo } from '../lib/entradas'
import SinEventoActivo from '../components/SinEventoActivo'
import AlertModal from '../components/AlertModal'
import Background from '../components/Background'

export default function Entradas(): React.JSX.Element {
  const {
    guests,
    addGuest,
    addTicketSale,
    getTicketPrices,
    activeEvent,
    isInitialized
  } = useAppStore()
  const ticketPrices = getTicketPrices()
  const [isScanning, setIsScanning] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [pendingQr, setPendingQr] = useState<{ rawData: string; name: string } | null>(null)
  const [pendingType, setPendingType] = useState<'regular' | 'invitado'>('regular')
  const [confirming, setConfirming] = useState(false)
  const [showSuccess, setShowSuccess] = useState(false)
  const [showInvitadoInput, setShowInvitadoInput] = useState(false)
  const [invitadoName, setInvitadoName] = useState('')
  const [submittingInvitado, setSubmittingInvitado] = useState(false)
  const [mansoTicketPending, setMansoTicketPending] = useState<{ ticketId: string; token: string; name: string; paymentVerified: boolean; paymentProvider: string | null; eventoPago: boolean; isWildcard: boolean; tipo: string | null; evento: string | null; comprobante?: string | null } | null>(null)
  const [validating, setValidating] = useState(false)
  const [alertModal, setAlertModal] = useState({
    isOpen: false,
    message: '',
    type: 'info' as 'info' | 'error' | 'warning' | 'success'
  })
  const videoRef = useRef<HTMLVideoElement>(null)
  const qrScannerRef = useRef<QrScanner | null>(null)

  // Cleanup on unmount — debe estar antes del early return
  useEffect(() => {
    return () => {
      if (qrScannerRef.current) {
        qrScannerRef.current.stop()
        qrScannerRef.current.destroy()
        qrScannerRef.current = null
      }
    }
  }, [])

  if (!isInitialized) {
    return (
      <Background>
        <div className="max-w-4xl mx-auto px-4 py-8">
          <div className="flex justify-center items-center h-64">
            <Cargando />
          </div>
        </div>
      </Background>
    )
  }

  if (!activeEvent) return <SinEventoActivo />

  // Intenta extraer un nombre legible del contenido crudo del QR
  const extractName = (raw: string): string => {
    // Formato Manso: "manso|{event_id}|{event_name}" — es el QR del evento, no del asistente
    if (raw.startsWith('manso|')) return ''
    // Formato propio legado: "NOMBRE|ID"
    if (raw.includes('|')) return raw.split('|')[0].trim()
    // URL — analizar antes de hacer otras comprobaciones
    try {
      const url = new URL(raw)
      // Luma (lu.ma) — el nombre no está en el QR
      if (url.hostname.includes('lu.ma')) return ''
      // Query params genéricos con nombre
      const name = url.searchParams.get('name') || url.searchParams.get('nombre') || url.searchParams.get('attendee')
      if (name) return name.trim()
    } catch {
      // Ignorar error de parsing de URL
    }
    // JSON con campo name/nombre
    try {
      const json = JSON.parse(raw)
      if (json.name) return String(json.name).trim()
      if (json.nombre) return String(json.nombre).trim()
      if (json.attendee_name) return String(json.attendee_name).trim()
    } catch {
      // Ignorar error de parsing de JSON
    }
    // Fallback: mostrar el raw para que el operador lo edite
    return raw.length <= 40 ? raw : ''
  }

  // Detecta si el QR es del sistema Manso (evento)
  const isMansQr = (raw: string) => raw.startsWith('manso|')
  const getMansEventName = (raw: string) => raw.split('|')[2] || ''
  // Verifica que el QR pertenezca al evento activo
  const isMansQrFromActiveEvent = (raw: string) => {
    const parts = raw.split('|')
    return parts[1] === activeEvent?.id
  }
  // Nuevo formato: ticket individual de registro público
  const isMansoTicket = (raw: string) => raw.startsWith('manso-ticket|')
  const getMansoTicketToken = (raw: string) => raw.split('|')[1] || ''

  // Evento "FREES PARA MANSO": sus tickets son el QR comodín. Un mismo ticket
  // puede redimirse en varios eventos reales distintos (uno por evento), a
  // diferencia de un ticket normal que se quema para siempre con used_at.
  const WILDCARD_SOURCE_EVENT_ID = 'eaaa1b0f-26fb-4653-b58d-0ac7828c59e2'

  // Si el ticket es de un evento pago se decide por el evento DEL TICKET, no
  // por activeEvent: los QR son multievento a propósito (ver nota más abajo),
  // así que el evento en operación puede no ser el que vendió esa entrada.
  // Con activeEvent, una entrada impaga de un evento pago escaneada durante un
  // evento gratuito no mostraba ningún aviso.
  type EventoTicket = { is_paid?: boolean; name?: string; start_date?: string | null; end_date?: string | null }
  const eventoDelTicket = (row: { events?: EventoTicket | EventoTicket[] | null }) =>
    (Array.isArray(row.events) ? row.events[0] : row.events) ?? null
  const eventoDelTicketEsPago = (row: { events?: EventoTicket | EventoTicket[] | null }) =>
    eventoDelTicket(row)?.is_paid === true

  // Como no se compara contra activeEvent (ver nota en handleValidateMansoTicket),
  // lo que sí se exige es que el evento del ticket sea de esta noche: si no,
  // una entrada de la semana que viene entra hoy y queda quemada para su fecha.
  // La ventana cubre puerta temprana y el cierre de madrugada; dos eventos
  // simultáneos caen los dos adentro.
  const HORAS_ANTES_DEL_INICIO = 6
  const HORAS_DESPUES_DEL_FIN = 14
  const esDeEstaNoche = (ev: EventoTicket | null) => {
    if (!ev?.start_date) return true
    const inicio = new Date(ev.start_date).getTime()
    const fin = new Date(ev.end_date ?? ev.start_date).getTime()
    const ahora = Date.now()
    return ahora >= inicio - HORAS_ANTES_DEL_INICIO * 3_600_000 &&
      ahora <= fin + HORAS_DESPUES_DEL_FIN * 3_600_000
  }

  const handleValidateMansoTicket = async (rawData: string) => {
    const token = getMansoTicketToken(rawData)
    if (!token) {
      setAlertModal({ isOpen: true, message: 'QR de ticket inválido.', type: 'error' })
      return
    }
    setValidating(true)

    const { data, error } = await supabase
      .from('ticket_registrations')
      .select('id, name, event_id, used_at, payment_verified, is_banned, payment_provider, mp_expires_at, receipt_url, ticket_type_nombre, pack_pos, pack_size, events(is_paid, name, start_date, end_date)')
      .eq('token', token)
      .single()

    if (error || !data) {
      setValidating(false)
      setAlertModal({ isOpen: true, message: 'Token no encontrado.', type: 'error' })
      return
    }
    if (data.is_banned) {
      setValidating(false)
      setAlertModal({ isOpen: true, message: 'Esta entrada fue rechazada. No puede ingresar.', type: 'error' })
      return
    }

    // Vendida por la web sin pago confirmado (reserva abierta, vencida o
    // liberada): no es una entrada. A diferencia de una transferencia sin
    // verificar —que el staff decide en la puerta—, acá no hay nada que
    // verificar a mano: si la web no la confirmó, no se cobró.
    if (data.payment_provider === 'web' && !data.payment_verified) {
      setValidating(false)
      setAlertModal({
        isOpen: true,
        message: esReservada(data)
          ? 'Entrada de la web con el pago todavía sin confirmar. No puede ingresar.'
          : 'Entrada de la web sin pagar (la reserva venció). No puede ingresar.',
        type: 'error'
      })
      return
    }

    // Mercado Pago sin acreditar: el comprador nunca recibió este QR (sólo
    // sale con el pago aprobado), así que si llegó a la puerta es una captura
    // del panel o de otra persona. No entra; si de verdad pagó, "Revisar en
    // MP" en Entradas registradas lo acredita y ahí sí.
    if (eventoDelTicketEsPago(data) && !data.payment_verified && data.payment_provider === 'mercadopago') {
      setValidating(false)
      setAlertModal({
        isOpen: true,
        message: 'Mercado Pago no acreditó este pago. No puede ingresar. Si dice que pagó, tocá "Revisar en MP" en Entradas registradas.',
        type: 'error'
      })
      return
    }

    // Transferencia sin verificar en un evento pago: no entra con sólo
    // confirmar. El staff tiene que mirar el comprobante y marcar el pago
    // como verificado acá mismo (handleConfirmMansoTicket).
    let comprobante: string | null = null
    if (eventoDelTicketEsPago(data) && !data.payment_verified && data.receipt_url) {
      const marca = '/public/comprobantes/'
      const i = data.receipt_url.indexOf(marca)
      if (i !== -1) {
        const { data: firmado } = await supabase.storage
          .from('comprobantes')
          .createSignedUrl(data.receipt_url.slice(i + marca.length), 3600)
        comprobante = firmado?.signedUrl ?? null
      }
    }

    const tipo = etiquetaTipo(data)
    const isWildcardSource = data.event_id === WILDCARD_SOURCE_EVENT_ID

    // Nota: NO se rechaza por event_id !== activeEvent.id en el caso general.
    // Ver brain-data/skills/tiquetera-vite-supabase (bug #18): en noches con
    // dos eventos simultáneos, venue_config solo puede apuntar a uno, y ese
    // chequeo rebota tickets válidos del otro evento. El token UUID + is_banned
    // + used_at + confirmación visual del staff ya cubren la seguridad real.
    if (isWildcardSource && data.event_id !== activeEvent?.id) {
      if (!activeEvent?.accepts_wildcard_qr) {
        setValidating(false)
        setAlertModal({ isOpen: true, message: 'El QR comodín no está habilitado para este evento.', type: 'error' })
        return
      }

      const { data: redemption } = await supabase
        .from('wildcard_qr_redemptions')
        .select('id')
        .eq('ticket_registration_id', data.id)
        .eq('event_id', activeEvent.id)
        .maybeSingle()

      setValidating(false)

      if (redemption) {
        setAlertModal({ isOpen: true, message: 'Este QR comodín ya fue usado en este evento.', type: 'error' })
        return
      }

      setMansoTicketPending({ ticketId: data.id, token, name: data.name, paymentVerified: data.payment_verified, paymentProvider: data.payment_provider, eventoPago: eventoDelTicketEsPago(data), isWildcard: true, tipo, evento: null, comprobante })
      return
    }

    // Ticket normal (del evento activo o de cualquier otro evento no-comodín)
    setValidating(false)
    const evento = eventoDelTicket(data)
    if (!isWildcardSource && !esDeEstaNoche(evento)) {
      const fecha = evento?.start_date
        ? new Date(evento.start_date).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' })
        : ''
      setAlertModal({
        isOpen: true,
        message: `Esta entrada es para «${evento?.name ?? 'otro evento'}»${fecha ? ` (${fecha})` : ''}, no para esta noche. No puede ingresar.`,
        type: 'error'
      })
      return
    }
    if (data.used_at) {
      setAlertModal({
        isOpen: true,
        message: `Este QR ya fue usado el ${new Date(data.used_at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}.`,
        type: 'error'
      })
      return
    }

    setMansoTicketPending({ ticketId: data.id, token, name: data.name, paymentVerified: data.payment_verified, paymentProvider: data.payment_provider, eventoPago: eventoDelTicketEsPago(data), isWildcard: false, tipo, evento: evento?.name ?? null, comprobante })
  }

  const handleConfirmMansoTicket = async () => {
    if (!mansoTicketPending || !activeEvent) return
    setConfirming(true)

    // Transferencia sin verificar: confirmar el ingreso ES verificar el pago
    // (el botón lo dice). Queda registrado como cualquier "Verificar pago".
    if (mansoTicketPending.eventoPago && !mansoTicketPending.paymentVerified) {
      const { error } = await supabase
        .from('ticket_registrations')
        .update({ payment_verified: true })
        .eq('token', mansoTicketPending.token)
      if (error) {
        setConfirming(false)
        setAlertModal({ isOpen: true, message: 'No se pudo verificar el pago. Intentá de nuevo.', type: 'error' })
        return
      }
    }

    if (mansoTicketPending.isWildcard) {
      const { error } = await supabase
        .from('wildcard_qr_redemptions')
        .insert({ ticket_registration_id: mansoTicketPending.ticketId, event_id: activeEvent.id })

      if (error) {
        setConfirming(false)
        const message = error.message.includes('capacity_exceeded')
          ? 'El evento alcanzó su capacidad máxima.'
          : error.message.includes('duplicate key')
            ? 'Este QR comodín ya fue usado en este evento.'
            : 'Error al registrar el ingreso.'
        setAlertModal({ isOpen: true, message, type: 'error' })
        return
      }
    } else {
      // `.is('used_at', null)` hace que solo gane el primero, pero un UPDATE
      // que no toca ninguna fila no da error: sin pedir las filas de vuelta,
      // dos teléfonos con el mismo QR confirmaban a la vez y los dos veían
      // "Entrada registrada". Si no volvió ninguna fila, no se marcó nada.
      const { data: marcadas, error } = await supabase
        .from('ticket_registrations')
        .update({ used_at: new Date().toISOString() })
        .eq('token', mansoTicketPending.token)
        .is('used_at', null)
        .select('id')

      if (error) {
        setConfirming(false)
        setAlertModal({ isOpen: true, message: 'Error al registrar el ingreso.', type: 'error' })
        return
      }

      if (!marcadas || marcadas.length === 0) {
        // No se marcó nada. Se mira por qué antes de decir algo: si la entrada
        // ya tiene fecha de uso, otro registro llegó primero (o fue este mismo
        // dispositivo y se perdió la respuesta); si no, la escritura no se hizo
        // y hay que reintentar. Nunca se afirma algo que no se comprobó.
        const { data: actual } = await supabase
          .from('ticket_registrations')
          .select('used_at')
          .eq('token', mansoTicketPending.token)
          .maybeSingle()
        setConfirming(false)
        setMansoTicketPending(null)
        setAlertModal({
          isOpen: true,
          message: actual?.used_at
            ? `Este QR ya quedó registrado el ${new Date(actual.used_at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'medium' })}. Si fue hace instantes, puede haber sido desde este mismo dispositivo: verificá antes de decidir.`
            : 'No se pudo registrar el ingreso. Intentá escanear de nuevo.',
          type: 'error'
        })
        return
      }
    }

    try {
      await addGuest({ name: mansoTicketPending.name, type: 'regular' })
    } catch {
      // El ticket ya está marcado como usado en DB — solo falla el contador local
    }

    setConfirming(false)
    setMansoTicketPending(null)
    setShowSuccess(true)
    setTimeout(() => setShowSuccess(false), 2000)
  }

  const handleScanQR = async () => {
    if (!videoRef.current) return
    setIsScanning(true)
    setCameraError(null)

    try {
      qrScannerRef.current = new QrScanner(
        videoRef.current,
        (result) => {
          const rawData = result.data
          stopScanning()

          // Nuevo formato: ticket individual de registro público
          if (isMansoTicket(rawData)) {
            handleValidateMansoTicket(rawData)
            return
          }

          // Un carnet de cowork. No se registra acá —esta pantalla trabaja
          // contra el evento activo y una visita de cowork no tiene evento—,
          // pero hay que decirlo: sin esto, el nombre del asistente salía
          // "manso-cowork" y quedaba un invitado basura cargado en el evento.
          if (rawData.startsWith('manso-cowork|')) {
            setAlertModal({
              isOpen: true,
              message: 'Este es un carnet del cowork. Se escanea desde Cowork → Puerta.',
              type: 'warning'
            })
            return
          }

          // Si es QR de Manso (evento) pero de otro evento → rechazar
          if (isMansQr(rawData) && !isMansQrFromActiveEvent(rawData)) {
            setAlertModal({
              isOpen: true,
              message: `Este QR pertenece a otro evento ("${getMansEventName(rawData)}") y no es válido para el evento actual.`,
              type: 'error'
            })
            return
          }

          // Mostrar pantalla de confirmación con nombre editable
          setPendingQr({ rawData, name: extractName(rawData) })
          setPendingType('regular')
        },
        OPCIONES_ESCANER
      )
      await qrScannerRef.current.start()
    } catch (error) {
      console.error('Camera error:', error)
      setCameraError('No se pudo acceder a la cámara. Verificá los permisos.')
      setIsScanning(false)
    }
  }

  const stopScanning = () => {
    if (qrScannerRef.current) {
      qrScannerRef.current.stop()
      qrScannerRef.current.destroy()
      qrScannerRef.current = null
    }
    setIsScanning(false)
  }

  const handleConfirmQr = async () => {
    if (!pendingQr) return
    const name = pendingQr.name.trim() || pendingQr.rawData.slice(0, 40)
    setConfirming(true)
    try {
      await addGuest({ name, type: pendingType })
      await addTicketSale({
        guest_name: name,
        type: pendingType,
        price: pendingType === 'regular' ? ticketPrices.regular : ticketPrices.invitado
      })
      setPendingQr(null)
      setShowSuccess(true)
      setTimeout(() => setShowSuccess(false), 2000)
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: 'Error al registrar entrada: ' + (error as Error).message,
        type: 'error'
      })
    } finally {
      setConfirming(false)
    }
  }

  const handleAddInvitado = async () => {
    if (submittingInvitado) return
    if (!invitadoName.trim()) {
      setAlertModal({
        isOpen: true,
        message: 'Por favor ingresa el nombre del invitado',
        type: 'warning'
      })
      return
    }

    setSubmittingInvitado(true)
    try {
      await addGuest({ name: invitadoName.trim(), type: 'invitado' })
      await addTicketSale({
        guest_name: invitadoName.trim(),
        type: 'invitado',
        price: ticketPrices.invitado
      })
      setInvitadoName('')
      setShowInvitadoInput(false)
    } catch (error) {
      setAlertModal({
        isOpen: true,
        message: 'Error al agregar invitado: ' + (error as Error).message,
        type: 'error'
      })
    } finally {
      setTimeout(() => setSubmittingInvitado(false), 2000)
    }
  }

  // Solo los guests del evento activo
  const eventGuests = guests.filter(g => g.event_id === activeEvent.id)

  return (
    <Background>
      <div className="flex flex-col flex-grow pb-20">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-black/95 border-b border-zinc-800">
        <div className="px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img 
                src="/manso-name-white.png" 
                alt="Manso Gestión" 
                className="h-8 sm:h-10 w-auto"
              />
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Entradas</h1>
              {activeEvent?.is_active && (
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <div className="w-2 h-2 bg-terra-500 rounded-full animate-pulse"></div>
                    <div className="absolute inset-0 bg-terra-500 rounded-full animate-ping opacity-75"></div>
                  </div>
                  <span className="text-sm text-terra-400 font-medium">Vivo</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex flex-col flex-grow">
        <div className="flex flex-col flex-grow bg-black">
          {/* QR Scanner Section */}
          <div className="p-6 sm:p-8 bg-gradient-to-b from-zinc-900/50 to-black border-b-2 border-zinc-800">
            <h2 className="text-xl font-semibold mb-6 text-white">Escanear QR</h2>

            {/* Estado: validando ticket */}
            {validating && (
              <div className="flex flex-col items-center justify-center py-8 gap-3">
                <Cargando />
                <p className="text-gray-400 text-sm">Validando ticket...</p>
              </div>
            )}

            {/* Estado: confirmar ticket de registro público */}
            {!validating && !showSuccess && mansoTicketPending && (
              <div className="space-y-4">
                {mansoTicketPending.eventoPago && !mansoTicketPending.paymentVerified && (
                  <div className="bg-red-900/30 border border-red-500/60 rounded-2xl px-4 py-3 text-center">
                    <p className="text-red-300 text-sm font-semibold">Pago sin verificar</p>
                    <p className="text-red-200/80 text-xs mt-1">
                      Nadie revisó todavía el comprobante. Miralo y confirmá que la plata entró antes de dejar pasar.
                    </p>
                    {mansoTicketPending.comprobante ? (
                      <a
                        href={mansoTicketPending.comprobante}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block mt-2 text-sm text-white underline underline-offset-2"
                      >
                        Ver comprobante
                      </a>
                    ) : (
                      <p className="text-red-200/80 text-xs mt-2">No subió comprobante.</p>
                    )}
                  </div>
                )}
                <div className="bg-terra-900/20 border border-terra-700 rounded-2xl p-4 text-center">
                  <p className="text-sm text-terra-500 mb-1 uppercase tracking-wider">Entrada Digital</p>
                  <p className="text-white font-semibold text-lg">{mansoTicketPending.name}</p>
                  {mansoTicketPending.evento && (
                    <p className="text-white/80 text-sm mt-0.5">{mansoTicketPending.evento}</p>
                  )}
                  {mansoTicketPending.tipo && (
                    <p className="text-white/80 text-sm mt-0.5">{mansoTicketPending.tipo}</p>
                  )}
                  <p className="text-terra-400 text-sm mt-1">
                    {mansoTicketPending.eventoPago && !mansoTicketPending.paymentVerified ? 'Sin uso previo' : 'Token válido — sin uso previo'}
                  </p>
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setMansoTicketPending(null)}
                    disabled={confirming}
                    className="flex-1 py-3 bg-gray-600 hover:bg-gray-500 disabled:opacity-50 text-white font-medium rounded-xl transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleConfirmMansoTicket}
                    disabled={confirming}
                    className="flex-1 py-3 bg-terra-600 hover:bg-terra-500 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors"
                  >
                    {confirming
                      ? 'Registrando...'
                      : mansoTicketPending.eventoPago && !mansoTicketPending.paymentVerified
                        ? 'Pago OK, dejar pasar'
                        : 'Confirmar ingreso'}
                  </button>
                </div>
              </div>
            )}

            {/* Estado: éxito */}
            {showSuccess && (
              <div className="flex flex-col items-center justify-center py-8 space-y-3">
                <div className="w-16 h-16 bg-olive-600 rounded-full flex items-center justify-center">
                  <Check className="text-manso-black" size={32} strokeWidth={2} aria-hidden />
                </div>
                <p className="text-olive-300 font-semibold text-lg">Entrada registrada</p>
              </div>
            )}

            {/* Estado: confirmar QR detectado */}
            {!showSuccess && pendingQr && (
              <div className="space-y-4">
                {isMansQr(pendingQr.rawData) ? (
                  <div className="bg-terra-900/20 border border-terra-700 rounded-2xl p-4">
                    <p className="text-sm text-terra-500 mb-1">QR de Manso</p>
                    <p className="text-sm text-terra-300 font-medium">{getMansEventName(pendingQr.rawData)}</p>
                  </div>
                ) : (
                  <div className="bg-neutral-900 border border-white/20 rounded-2xl p-4">
                    <p className="text-sm text-gray-400 mb-1">Datos del QR</p>
                    <p className="text-sm text-gray-400 break-all font-mono">{pendingQr.rawData}</p>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Nombre</label>
                  <input
                    type="text"
                    value={pendingQr.name}
                    onChange={(e) => setPendingQr({ ...pendingQr, name: e.target.value })}
                    placeholder="Nombre del asistente"
                    className="w-full px-4 py-3 bg-neutral-900/80 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-terra-500 focus:border-transparent"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Tipo de entrada</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => setPendingType('regular')}
                      className={`py-3 rounded-xl border-2 font-medium transition-all ${
                        pendingType === 'regular'
                          ? 'bg-terra-600/20 border-terra-500 text-terra-400'
                          : 'bg-neutral-900/60 border-white/20 text-gray-300'
                      }`}
                    >
                      Regular
                    </button>
                    <button
                      onClick={() => setPendingType('invitado')}
                      className={`py-3 rounded-xl border-2 font-medium transition-all ${
                        pendingType === 'invitado'
                          ? 'bg-amber-600/20 border-amber-500 text-amber-400'
                          : 'bg-neutral-900/60 border-white/20 text-gray-300'
                      }`}
                    >
                      Invitado
                    </button>
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setPendingQr(null)}
                    disabled={confirming}
                    className="flex-1 py-3 bg-gray-600 hover:bg-gray-500 disabled:opacity-50 text-white font-medium rounded-xl transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleConfirmQr}
                    disabled={confirming}
                    className="flex-1 py-3 bg-terra-600 hover:bg-terra-500 disabled:opacity-50 text-white font-semibold rounded-xl transition-colors"
                  >
                    {confirming ? 'Registrando...' : 'Confirmar entrada'}
                  </button>
                </div>
              </div>
            )}

            {/* Estado: scanner / idle */}
            {!showSuccess && !pendingQr && !mansoTicketPending && !validating && (
              <div className="flex flex-col items-center space-y-6">
                <div className="w-full aspect-square max-w-xs bg-neutral-900 border-2 border-dashed border-white/20 rounded-2xl overflow-hidden">
                  {/* El video siempre está en el DOM para que videoRef.current esté disponible al iniciar */}
                  <video
                    ref={videoRef}
                    className={`w-full h-full object-cover ${isScanning ? 'block' : 'hidden'}`}
                    playsInline
                    muted
                  />
                  {!isScanning && cameraError ? (
                    <div className="flex flex-col items-center justify-center h-full p-4 text-center">
                      <svg className="w-10 h-10 text-red-400 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                      </svg>
                      <p className="text-red-400 text-sm">{cameraError}</p>
                    </div>
                  ) : !isScanning ? (
                    <div className="flex flex-col items-center justify-center h-full">
                      <svg className="w-12 h-12 text-gray-400 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                      </svg>
                      <p className="text-gray-400 text-sm">Listo para escanear</p>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-col gap-3 w-full max-w-xs">
                  {!isScanning ? (
                    <button
                      onClick={handleScanQR}
                      className="w-full min-h-12 bg-terra-600 hover:bg-terra-700 text-white font-medium rounded-xl transition-colors"
                    >
                      Iniciar Escáner
                    </button>
                  ) : (
                    <button
                      onClick={stopScanning}
                      className="w-full min-h-12 bg-red-600 hover:bg-red-700 text-white font-medium rounded-xl transition-colors"
                    >
                      Detener Escáner
                    </button>
                  )}

                  {!showInvitadoInput ? (
                    <button
                      onClick={() => setShowInvitadoInput(true)}
                      className="w-full min-h-12 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-xl transition-colors"
                    >
                      Agregar Invitado Manual
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <input
                        type="text"
                        value={invitadoName}
                        onChange={(e) => setInvitadoName(e.target.value)}
                        placeholder="Nombre del invitado"
                        className="w-full px-4 py-3 bg-neutral-900/80 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent"
                        autoFocus
                        onKeyDown={(e) => e.key === 'Enter' && handleAddInvitado()}
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={handleAddInvitado}
                          disabled={submittingInvitado}
                          className="flex-1 min-h-10 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-medium rounded-xl transition-colors"
                        >
                          Confirmar
                        </button>
                        <button
                          onClick={() => { setShowInvitadoInput(false); setInvitadoName('') }}
                          className="flex-1 min-h-10 bg-white/10 hover:bg-white/20 text-white font-medium rounded-xl transition-colors"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Invitados Section */}
          <div className="p-6 sm:p-8 border-t-2 border-zinc-800">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-white">Últimos Invitados</h2>
              <div className="flex items-center gap-4">
                <span className="text-sm text-gray-400">
                  Total: {eventGuests.length}
                </span>
                <span className="text-sm text-amber-400">
                  Invitados: {eventGuests.filter(g => g.type === 'invitado').length}
                </span>
              </div>
            </div>
            
            <div className="space-y-3">
              {eventGuests.slice(0, 10).map((guest) => (
                <div
                  key={guest.id}
                  className="flex items-center justify-between p-4 bg-neutral-900 rounded-2xl border border-white/20"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 flex items-center justify-center rounded-full ${
                      guest.type === 'invitado' ? 'bg-amber-900/30 text-amber-400' : 'bg-terra-900/30 text-terra-400'
                    }`}>
                      {guest.type === 'invitado'
                        ? <Users size={18} strokeWidth={1.5} aria-hidden />
                        : <User size={18} strokeWidth={1.5} aria-hidden />}
                    </div>
                    <div>
                      <h3 className="font-medium text-white">{guest.name}</h3>
                      <p className="text-sm text-gray-400">{new Date(guest.created_at).toLocaleString()}</p>
                    </div>
                  </div>
                  <span className={`px-3 py-1 text-sm font-medium rounded-full ${
                    guest.type === 'invitado' 
                      ? 'bg-amber-900/30 text-amber-400' 
                      : 'bg-terra-900/30 text-terra-400'
                  }`}>
                    {guest.type}
                  </span>
                </div>
              ))}
            </div>

            {eventGuests.length === 0 && (
              <div className="text-center py-8">
                <p className="text-gray-400">No hay invitados registrados aún</p>
              </div>
            )}

            <div className="mt-6 pt-6 border-t border-white/20">
              <p className="text-sm text-gray-400 text-center">
                Mostrando los últimos {Math.min(10, eventGuests.length)} invitados
              </p>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-6 sm:p-8 border-t-2 border-zinc-800 bg-neutral-950/50">
            <div className="bg-neutral-900 border border-white/20 rounded-2xl p-4">
              <p className="text-sm text-gray-400">Entradas Hoy</p>
              <p className="text-2xl font-bold mt-1 text-white">{eventGuests.length}</p>
            </div>
            <div className="bg-neutral-900 border border-white/20 rounded-2xl p-4">
              <p className="text-sm text-gray-400">Invitados Activos</p>
              <p className="text-2xl font-bold mt-1 text-amber-400">
                {eventGuests.filter(g => g.type === 'invitado').length}
              </p>
            </div>
          </div>
        </div>
      </main>

      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={() => setAlertModal(prev => ({ ...prev, isOpen: false }))}
        message={alertModal.message}
        type={alertModal.type}
      />
    </div>
  </Background>
  )
}