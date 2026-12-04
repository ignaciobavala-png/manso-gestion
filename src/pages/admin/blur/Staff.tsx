import { Download, QrCode, Share2, X } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { etiquetaEstado } from '../../../lib/entradas'

/**
 * Credenciales del staff de BLUR: un QR personal por persona que trabaja en el
 * festival, con los mismos permisos que una entrada.
 *
 * Cada credencial es una fila de ticket_registrations del evento BLUR, pagada a
 * $0, con el tipo de entrada "STAFF". Así el lector de la puerta, Mi entrada y
 * Rechazar QR funcionan sin nada nuevo: en la puerta se lee "STAFF" y el nombre.
 *
 * El tipo "STAFF" se crea solo la primera vez, inactivo y finalizado: las
 * páginas de venta (web_tipos_entrada y el registro de la API) ignoran los
 * tipos inactivos, así que no se puede comprar.
 *
 * El link para compartir es /mi-entrada#t=<token>, el mismo de "Ver en la app"
 * de los mails: quien lo abre se guarda su QR en el teléfono.
 */

const SLUG_EVENTO = 'blur'
const NOMBRE_TIPO = 'STAFF'

const VIDRIO = 'bg-neutral-900/95 backdrop-blur-md border border-white/15 shadow-lg shadow-black/40'
const CAMPO = 'w-full px-3 py-2 rounded-xl bg-neutral-800 border border-white/25 text-white text-sm outline-none focus:border-white/60'

/** Sin mail, la columna (NOT NULL) lleva uno interno que no se muestra. */
const DOMINIO_INTERNO = '@manso.internal'
const mailVisible = (email: string) => (email.endsWith(DOMINIO_INTERNO) ? '' : email)
const MAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface Credencial {
  id: string
  name: string
  email: string
  token: string
  used_at: string | null
  is_banned: boolean
  payment_provider: string | null
  payment_verified: boolean
  registered_at: string
}

interface Evento {
  id: string
  name: string
}

const linkDe = (token: string) => `${window.location.origin}/mi-entrada#t=${encodeURIComponent(token)}`

function colorEstado(texto: string): string {
  if (texto === 'Ingresó') return 'bg-sky-500/20 text-sky-200 border-sky-400/40'
  if (texto === 'Rechazado') return 'bg-red-500/20 text-red-200 border-red-400/40'
  return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
}

/** "Verificado" no dice nada para una credencial: es simplemente válida. */
const estadoDe = (c: Credencial) => {
  const e = etiquetaEstado(c)
  return e === 'Verificado' ? 'Válida' : e
}

/** El tipo STAFF del evento; si no existe, lo crea inactivo (no se vende). */
async function tipoStaff(eventId: string): Promise<string> {
  const { data: existente, error } = await supabase
    .from('event_ticket_types')
    .select('id')
    .eq('event_id', eventId)
    .eq('nombre', NOMBRE_TIPO)
    .order('created_at')
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (existente) return existente.id

  const { data: nuevo, error: eNuevo } = await supabase
    .from('event_ticket_types')
    .insert({
      event_id: eventId,
      nombre: NOMBRE_TIPO,
      descripcion: 'Credenciales del staff (panel BLUR › Staff). No se vende.',
      precio: 0,
      entradas_por_unidad: 1,
      estado: 'finalizado',
      activo: false,
      orden: 999,
    })
    .select('id')
    .single()
  if (eNuevo) throw eNuevo
  return nuevo.id
}

function ModalQr({ c, onClose }: { c: Credencial; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    QRCode.toCanvas(canvasRef.current, `manso-ticket|${c.token}`, { width: 280, margin: 2 })
  }, [c.token])

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])

  const descargar = () => {
    if (!canvasRef.current) return
    const a = document.createElement('a')
    a.href = canvasRef.current.toDataURL('image/png')
    a.download = `staff-blur-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
    a.click()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className={`${VIDRIO} rounded-2xl p-5 w-full max-w-xs text-center`} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end">
          <button onClick={onClose} aria-label="Cerrar" className="text-white/60 hover:text-white">
            <X size={18} />
          </button>
        </div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.25em] text-white/60">Staff · BLUR</p>
        <p className="text-white font-semibold text-lg mb-3 break-words">{c.name}</p>
        <canvas ref={canvasRef} className="mx-auto rounded-lg bg-white" />
        <button onClick={descargar} className="mt-4 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white text-black text-sm font-medium">
          <Download size={15} aria-hidden />
          Descargar QR
        </button>
      </div>
    </div>
  )
}

export default function Staff() {
  const [evento, setEvento] = useState<Evento | null>(null)
  const [tipoId, setTipoId] = useState<string | null>(null)
  const [lista, setLista] = useState<Credencial[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')

  const [nombre, setNombre] = useState('')
  const [mail, setMail] = useState('')
  const [emitiendo, setEmitiendo] = useState(false)

  const [viendo, setViendo] = useState<Credencial | null>(null)
  const [recienEmitida, setRecienEmitida] = useState<string | null>(null)

  const avisar = (texto: string) => {
    setAviso(texto)
    setTimeout(() => setAviso(''), 4000)
  }

  const cargar = async (eventId: string, tipo: string) => {
    const { data, error: e } = await supabase
      .from('ticket_registrations')
      .select('id, name, email, token, used_at, is_banned, payment_provider, payment_verified, registered_at')
      .eq('event_id', eventId)
      .eq('ticket_type_id', tipo)
      .order('registered_at', { ascending: false })
    if (e) {
      setError('No se pudo cargar la lista del staff.')
      return
    }
    setLista(data ?? [])
  }

  useEffect(() => {
    ;(async () => {
      try {
        const { data: ev, error: eEv } = await supabase.from('events').select('id, name').eq('slug', SLUG_EVENTO).single()
        if (eEv || !ev) throw eEv ?? new Error('sin evento')
        const tipo = await tipoStaff(ev.id)
        setEvento(ev)
        setTipoId(tipo)
        await cargar(ev.id, tipo)
      } catch {
        setError('No se encontró el evento BLUR o no se pudo preparar el tipo STAFF.')
      } finally {
        setCargando(false)
      }
    })()
  }, [])

  const emitir = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!evento || !tipoId) return
    const n = nombre.trim()
    const m = mail.trim().toLowerCase()
    if (!n && !m) {
      setError('Poné el nombre o el mail de la persona.')
      return
    }
    if (m && !MAIL_VALIDO.test(m)) {
      setError('El mail no parece válido.')
      return
    }
    setError('')
    setEmitiendo(true)
    const { data, error: eIns } = await supabase
      .from('ticket_registrations')
      .insert({
        event_id: evento.id,
        ticket_type_id: tipoId,
        name: n || m,
        email: m || `staff-${crypto.randomUUID().slice(0, 8)}${DOMINIO_INTERNO}`,
        payment_verified: true,
        price_per_ticket: 0,
        origen: 'gestion',
      })
      .select('id, name, email, token, used_at, is_banned, payment_provider, payment_verified, registered_at')
      .single()
    setEmitiendo(false)
    if (eIns || !data) {
      setError('No se pudo emitir el QR. Probá de nuevo.')
      return
    }
    setLista((prev) => [data, ...prev])
    setRecienEmitida(data.id)
    setNombre('')
    setMail('')
  }

  const compartir = async (c: Credencial) => {
    const url = linkDe(c.token)
    const texto = `${c.name}: tu credencial de staff para ${evento?.name ?? 'BLUR'}. Abrí el link y mostrá el QR en la puerta:`
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Credencial de staff · BLUR', text: texto, url })
      } catch {
        // Cancelar el menú de compartir no es un error.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(`${texto} ${url}`)
      avisar(`Link de ${c.name} copiado: pegalo en WhatsApp o en un mail.`)
    } catch {
      avisar(url)
    }
  }

  const alternarAnulada = async (c: Credencial) => {
    const anular = !c.is_banned
    if (anular && !window.confirm(`¿Anular la credencial de ${c.name}? Su QR deja de servir en la puerta.`)) return
    const { error: e } = await supabase.from('ticket_registrations').update({ is_banned: anular }).eq('id', c.id)
    if (e) {
      setError('No se pudo actualizar la credencial.')
      return
    }
    setLista((prev) => prev.map((x) => (x.id === c.id ? { ...x, is_banned: anular } : x)))
  }

  const activas = lista.filter((c) => !c.is_banned).length

  return (
    <div className="px-4 pt-4 pb-24 max-w-3xl mx-auto w-full space-y-4">
      <div>
        <h1 className="text-white font-bold text-xl">Staff</h1>
        <p className="text-white/60 text-sm">
          Un QR personal para cada persona que trabaja en el festival. Entra por la puerta como una entrada y en el lector se ve "STAFF" y su nombre.
        </p>
      </div>

      {error && <p className="text-red-200 text-sm">{error}</p>}
      {aviso && <p className="text-sm text-white/80 rounded-xl px-3 py-2 border border-white/20 bg-white/5 break-all">{aviso}</p>}

      <form onSubmit={emitir} className={`${VIDRIO} rounded-2xl p-4 space-y-3`}>
        <p className="text-white font-semibold">Nueva credencial</p>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs text-white/60">Nombre</span>
            <input className={CAMPO} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Juli — barra" />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-white/60">Mail</span>
            <input className={CAMPO} type="email" inputMode="email" value={mail} onChange={(e) => setMail(e.target.value)} placeholder="Opcional" />
          </label>
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-white/50">Con uno de los dos alcanza.</p>
          <button
            type="submit"
            disabled={emitiendo || cargando || !evento}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white text-black text-sm font-medium disabled:opacity-40"
          >
            <QrCode size={15} aria-hidden />
            {emitiendo ? 'Emitiendo…' : 'Emitir QR'}
          </button>
        </div>
      </form>

      {cargando ? (
        <p className="text-white/70 text-sm py-10 text-center">Cargando…</p>
      ) : lista.length === 0 ? (
        <p className="text-white/70 text-sm py-10 text-center">Todavía no hay credenciales de staff.</p>
      ) : (
        <section className={`${VIDRIO} rounded-2xl overflow-hidden`}>
          <p className="px-4 py-2.5 border-b border-white/10 text-sm text-white/70">
            {activas} {activas === 1 ? 'credencial activa' : 'credenciales activas'}
          </p>
          <ul className="divide-y divide-white/10">
            {lista.map((c) => {
              const estado = estadoDe(c)
              const visible = mailVisible(c.email)
              return (
                <li key={c.id} className={`px-4 py-3 flex flex-wrap items-center gap-3 ${recienEmitida === c.id ? 'bg-white/5' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <p className="text-white text-[15px] break-words">{c.name}</p>
                    {visible && visible !== c.name && <p className="text-xs text-white/55 truncate">{visible}</p>}
                  </div>
                  <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[11px] font-medium ${colorEstado(estado)}`}>{estado}</span>
                  <button
                    onClick={() => compartir(c)}
                    disabled={c.is_banned}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-white text-black font-medium disabled:opacity-30"
                  >
                    <Share2 size={13} aria-hidden />
                    Compartir link
                  </button>
                  <button
                    onClick={() => setViendo(c)}
                    disabled={c.is_banned}
                    className="px-2.5 py-1 rounded-lg text-xs border border-white/25 text-white/80 disabled:opacity-30"
                  >
                    Ver QR
                  </button>
                  <button
                    onClick={() => alternarAnulada(c)}
                    className={`px-2.5 py-1 rounded-lg text-xs border ${c.is_banned ? 'border-white/25 text-white/70' : 'border-red-400/40 text-red-200'}`}
                  >
                    {c.is_banned ? 'Reactivar' : 'Anular'}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {viendo && <ModalQr c={viendo} onClose={() => setViendo(null)} />}
    </div>
  )
}
