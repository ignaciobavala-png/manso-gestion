import { Download, QrCode, Share2, X } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { etiquetaEstado } from '../../../lib/entradas'
import { TIPOS_STAFF } from '../../../lib/staff'
import { descargarBlob, slugArchivo, tarjetaEntradaPng, URL_APP_BLUR } from '../../../lib/marcaEntrada'

/**
 * Credenciales del staff de BLUR: un QR personal por persona que trabaja en el
 * festival, con los mismos permisos que una entrada.
 *
 * Dos grupos, para diferenciar a quienes trabajan de los DJs: Organización y
 * Artistas. Cada credencial es una fila de ticket_registrations del evento
 * BLUR, pagada a $0, con el tipo de entrada de su grupo ("ORGANIZACIÓN" o
 * "ARTISTA"). Así el lector de la puerta, Mi entrada y Rechazar QR funcionan
 * sin nada nuevo: en la puerta se lee el grupo y el nombre.
 *
 * Los tipos se crean solos la primera vez, inactivos y finalizados: las
 * páginas de venta (web_tipos_entrada y el registro de la API) ignoran los
 * tipos inactivos, así que no se puede comprar.
 *
 * El link para compartir es /mi-entrada#t=<token>, el mismo de "Ver en la app"
 * de los mails: quien lo abre se guarda su QR en el teléfono.
 */

const SLUG_EVENTO = 'blur'

type Grupo = 'organizacion' | 'artistas'

/** `tipo` es el nombre del tipo de entrada: lo que se lee en la puerta. */
const GRUPOS: { clave: Grupo; texto: string; tipo: string; credencial: string }[] = [
  { clave: 'organizacion', texto: 'Organización', tipo: TIPOS_STAFF[0], credencial: 'credencial de organización' },
  { clave: 'artistas', texto: 'Artistas', tipo: TIPOS_STAFF[1], credencial: 'credencial de artista' },
]
const grupoDe = (clave: Grupo) => GRUPOS.find((g) => g.clave === clave)!

const VIDRIO = 'bg-neutral-900/95 backdrop-blur-md border border-white/15 shadow-lg shadow-black/40'
const CAMPO = 'w-full px-3 py-2 rounded-xl bg-neutral-800 border border-white/25 text-white text-sm outline-none focus:border-white/60'

/** Sin mail, la columna (NOT NULL) lleva uno interno que no se muestra. */
const DOMINIO_INTERNO = '@manso.internal'
const mailVisible = (email: string) => (email.endsWith(DOMINIO_INTERNO) ? '' : email)
const MAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface Credencial {
  id: string
  ticket_type_id: string | null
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

// La credencial se abre en la app de BLUR ("Mi cuenta"), como el botón del mail.
const linkDe = (token: string) => `${URL_APP_BLUR}/cuenta#t=${encodeURIComponent(token)}`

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

/** El tipo de entrada del grupo; si no existe, lo crea inactivo (no se vende). */
async function tipoDelGrupo(eventId: string, nombre: string): Promise<string> {
  const { data: existente, error } = await supabase
    .from('event_ticket_types')
    .select('id')
    .eq('event_id', eventId)
    .eq('nombre', nombre)
    .order('created_at')
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (existente) return existente.id

  const { data: nuevo, error: eNuevo } = await supabase
    .from('event_ticket_types')
    .insert({
      event_id: eventId,
      nombre,
      descripcion: 'Credenciales del panel BLUR › Staff. No se vende.',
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

function ModalQr({ c, grupo, eventoNombre, onClose }: { c: Credencial; grupo: string; eventoNombre: string; onClose: () => void }) {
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

  const [bajando, setBajando] = useState(false)
  // La misma tarjeta de entrada que baja el público, con la marca de BLUR.
  const descargar = async () => {
    setBajando(true)
    try {
      const png = await tarjetaEntradaPng({ token: c.token, name: c.name, eventName: eventoNombre, etiqueta: grupo })
      descargarBlob(png, `${slugArchivo(grupo)}-blur-${slugArchivo(c.name)}.png`)
    } catch {
      // Sin imagen no hay nada que bajar.
    } finally {
      setBajando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className={`${VIDRIO} rounded-2xl p-5 w-full max-w-xs text-center`} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end">
          <button onClick={onClose} aria-label="Cerrar" className="text-white/60 hover:text-white">
            <X size={18} />
          </button>
        </div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.25em] text-white/60">{grupo} · BLUR</p>
        <p className="text-white font-semibold text-lg mb-3 break-words">{c.name}</p>
        <canvas ref={canvasRef} className="mx-auto rounded-lg bg-white" />
        <button onClick={descargar} disabled={bajando} className="mt-4 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white text-black text-sm font-medium">
          <Download size={15} aria-hidden />
          {bajando ? 'Generando…' : 'Descargar QR'}
        </button>
      </div>
    </div>
  )
}

export default function Staff() {
  const [evento, setEvento] = useState<Evento | null>(null)
  const [tipos, setTipos] = useState<Record<Grupo, string> | null>(null)
  const [lista, setLista] = useState<Credencial[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')

  const [nombre, setNombre] = useState('')
  const [mail, setMail] = useState('')
  const [grupo, setGrupo] = useState<Grupo>('organizacion')
  const [emitiendo, setEmitiendo] = useState(false)

  const [viendo, setViendo] = useState<Credencial | null>(null)
  const [recienEmitida, setRecienEmitida] = useState<string | null>(null)

  const avisar = (texto: string) => {
    setAviso(texto)
    setTimeout(() => setAviso(''), 4000)
  }

  const grupoDeCredencial = (c: Credencial): Grupo =>
    tipos && c.ticket_type_id === tipos.artistas ? 'artistas' : 'organizacion'

  const cargar = async (eventId: string, ids: string[]) => {
    const { data, error: e } = await supabase
      .from('ticket_registrations')
      .select('id, ticket_type_id, name, email, token, used_at, is_banned, payment_provider, payment_verified, registered_at')
      .eq('event_id', eventId)
      .in('ticket_type_id', ids)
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
        // Uno después del otro: los dos se crearían con el mismo orden y
        // no hay apuro, se hace una sola vez por evento.
        const organizacion = await tipoDelGrupo(ev.id, grupoDe('organizacion').tipo)
        const artistas = await tipoDelGrupo(ev.id, grupoDe('artistas').tipo)
        setEvento(ev)
        setTipos({ organizacion, artistas })
        await cargar(ev.id, [organizacion, artistas])
      } catch {
        setError('No se encontró el evento BLUR o no se pudieron preparar los tipos de entrada del staff.')
      } finally {
        setCargando(false)
      }
    })()
  }, [])

  const emitir = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!evento || !tipos) return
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
        ticket_type_id: tipos[grupo],
        name: n || m,
        email: m || `staff-${crypto.randomUUID().slice(0, 8)}${DOMINIO_INTERNO}`,
        payment_verified: true,
        price_per_ticket: 0,
        origen: 'gestion',
      })
      .select('id, ticket_type_id, name, email, token, used_at, is_banned, payment_provider, payment_verified, registered_at')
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
    const texto = `${c.name}: tu ${grupoDe(grupoDeCredencial(c)).credencial} para ${evento?.name ?? 'BLUR'}. Abrí el link y mostrá el QR en la puerta:`
    if (navigator.share) {
      try {
        await navigator.share({ title: `${grupoDe(grupoDeCredencial(c)).texto} · BLUR`, text: texto, url })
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


  const fila = (c: Credencial) => {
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
  }

  return (
    <div className="px-4 pt-4 pb-24 max-w-3xl mx-auto w-full space-y-4">
      <div>
        <h1 className="text-white font-bold text-xl">Staff</h1>
        <p className="text-white/60 text-sm">
          Un QR personal para cada persona de la organización y cada artista. Entra por la puerta como una entrada y en el lector se ve su grupo y su nombre.
        </p>
      </div>

      {error && <p className="text-red-200 text-sm">{error}</p>}
      {aviso && <p className="text-sm text-white/80 rounded-xl px-3 py-2 border border-white/20 bg-white/5 break-all">{aviso}</p>}

      <form onSubmit={emitir} className={`${VIDRIO} rounded-2xl p-4 space-y-3`}>
        <p className="text-white font-semibold">Nueva credencial</p>
        <div className="flex gap-2" role="radiogroup" aria-label="Grupo">
          {GRUPOS.map((g) => (
            <button
              key={g.clave}
              type="button"
              role="radio"
              aria-checked={grupo === g.clave}
              onClick={() => setGrupo(g.clave)}
              className={`flex-1 border-2 px-3 py-2 font-mono text-[12px] font-bold uppercase tracking-[0.08em] ${
                grupo === g.clave ? 'border-[#f65200] bg-[#f65200] text-[#1a1a1a]' : 'border-white/25 text-white/75 hover:text-white'
              }`}
            >
              {g.texto}
            </button>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs text-white/60">Nombre</span>
            <input className={CAMPO} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={grupo === 'artistas' ? 'Ej. nombre de DJ' : 'Ej. Juli — barra'} />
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
            {emitiendo ? 'Emitiendo…' : `Emitir QR · ${grupoDe(grupo).texto}`}
          </button>
        </div>
      </form>

      {cargando ? (
        <p className="text-white/70 text-sm py-10 text-center">Cargando…</p>
      ) : (
        GRUPOS.map((g) => {
          const delGrupo = lista.filter((c) => grupoDeCredencial(c) === g.clave)
          const activas = delGrupo.filter((c) => !c.is_banned).length
          return (
            <section key={g.clave} className={`${VIDRIO} rounded-2xl overflow-hidden`}>
              <p className="px-4 py-2.5 border-b border-white/10 flex items-baseline justify-between gap-3">
                <span className="text-white font-semibold text-sm">{g.texto}</span>
                <span className="text-xs text-white/60">
                  {activas} {activas === 1 ? 'credencial activa' : 'credenciales activas'}
                </span>
              </p>
              {delGrupo.length === 0 ? (
                <p className="px-4 py-4 text-sm text-white/50">Ninguna todavía.</p>
              ) : (
                <ul className="divide-y divide-white/10">{delGrupo.map(fila)}</ul>
              )}
            </section>
          )
        })
      )}

      {viendo && <ModalQr c={viendo} grupo={grupoDe(grupoDeCredencial(viendo)).texto} eventoNombre={evento?.name ?? 'BLUR'} onClose={() => setViendo(null)} />}
    </div>
  )
}
