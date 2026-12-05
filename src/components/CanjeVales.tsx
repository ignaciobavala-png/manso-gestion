import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Undo2, ScanLine, ClipboardList } from 'lucide-react'
import QrScanner, { OPCIONES_ESCANER } from '../lib/escanerQr'
import { canjearVale, deshacerCanje, estadoVales, pedidosVales, TIPOS_VALE, type EstadoVales, type PedidoVale, type TipoVale } from '../lib/vales'

/**
 * Canje de vales en la barra (migración 052). Se escanea el mismo QR de la
 * entrada; leerlo NO descuenta nada: quien atiende toca el vale que entrega.
 * Así alguien con 2 tragos que pide uno gasta uno solo.
 */

type Fase =
  | { tipo: 'escaneando' }
  | { tipo: 'cargando' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'entrada'; token: string; estado: EstadoVales; entregado?: { vale: TipoVale; canjeId: string } }

const tokenDeQr = (raw: string) => (raw.startsWith('manso-ticket|') ? raw.split('|')[1] || '' : '')

export default function CanjeVales({ eventoActivoId, onClose }: { eventoActivoId: string | null; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const scannerRef = useRef<QrScanner | null>(null)
  const [fase, setFase] = useState<Fase>({ tipo: 'escaneando' })
  const [errorCamara, setErrorCamara] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const [verPedidos, setVerPedidos] = useState(false)

  const pararScanner = useCallback(() => {
    scannerRef.current?.stop()
    scannerRef.current?.destroy()
    scannerRef.current = null
  }, [])

  const leer = useCallback(async (raw: string) => {
    pararScanner()
    const token = tokenDeQr(raw)
    if (!token) {
      setFase({ tipo: 'error', mensaje: 'Ese QR no es de una entrada.' })
      return
    }
    setFase({ tipo: 'cargando' })
    try {
      const estado = await estadoVales(token)
      setFase({ tipo: 'entrada', token, estado })
    } catch (e) {
      setFase({ tipo: 'error', mensaje: (e as Error).message })
    }
  }, [pararScanner])

  // El escáner corre mientras la fase es 'escaneando'.
  useEffect(() => {
    if (fase.tipo !== 'escaneando' || !videoRef.current) return
    setErrorCamara(null)
    const scanner = new QrScanner(videoRef.current, r => leer(r.data), OPCIONES_ESCANER)
    scannerRef.current = scanner
    scanner.start().catch(() => setErrorCamara('No se pudo acceder a la cámara. Verificá los permisos.'))
    return () => {
      scanner.stop()
      scanner.destroy()
      if (scannerRef.current === scanner) scannerRef.current = null
    }
  }, [fase.tipo, leer])

  useEffect(() => pararScanner, [pararScanner])

  const entregar = async (vale: TipoVale) => {
    if (fase.tipo !== 'entrada' || ocupado) return
    setOcupado(true)
    setErrorAccion(null)
    try {
      const { canje_id } = await canjearVale(fase.token, vale)
      const estado = await estadoVales(fase.token)
      setFase({ tipo: 'entrada', token: fase.token, estado, entregado: { vale, canjeId: canje_id } })
    } catch (e) {
      // Puede ser que otra barra lo haya canjeado recién: se refresca lo que queda.
      const estado = await estadoVales(fase.token).catch(() => fase.estado)
      setFase({ tipo: 'entrada', token: fase.token, estado })
      setErrorAccion((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const deshacer = async () => {
    if (fase.tipo !== 'entrada' || !fase.entregado || ocupado) return
    setOcupado(true)
    setErrorAccion(null)
    try {
      await deshacerCanje(fase.entregado.canjeId)
      const estado = await estadoVales(fase.token)
      setFase({ tipo: 'entrada', token: fase.token, estado })
    } catch (e) {
      setErrorAccion((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const escanearOtro = () => {
    setErrorAccion(null)
    setFase({ tipo: 'escaneando' })
  }

  // Portal a <body>: montado dentro de Background queda atrapado en su
  // contexto de apilado (relative z-10) y la BottomNav (z-50) le tapaba el
  // botón de "Escanear otro QR" en el celular.
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black flex flex-col">
      <header className="flex items-center justify-between px-4 py-4 border-b border-zinc-800">
        <h2 className="text-xl font-bold text-white">{verPedidos ? 'Pedidos' : 'Canjear vales'}</h2>
        <div className="flex items-center gap-1">
          {eventoActivoId && (
            <button onClick={() => setVerPedidos(v => !v)} aria-pressed={verPedidos}
              className={`min-h-11 px-3 flex items-center gap-1.5 rounded-xl text-sm font-medium ${verPedidos ? 'bg-terra-600 text-white' : 'text-gray-300 hover:text-white border border-white/20'}`}>
              <ClipboardList size={18} /> Pedidos
            </button>
          )}
          <button onClick={onClose} aria-label="Cerrar" className="p-2 text-gray-400 hover:text-white">
            <X size={24} />
          </button>
        </div>
      </header>

      {verPedidos && eventoActivoId ? (
        <div className="flex-1 overflow-y-auto px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          <Pedidos eventId={eventoActivoId} />
        </div>
      ) : (

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] flex flex-col items-center">
        {fase.tipo === 'escaneando' && (
          <div className="w-full max-w-sm flex flex-col items-center gap-4">
            <div className="w-full aspect-square bg-neutral-900 border-2 border-dashed border-white/20 rounded-2xl overflow-hidden">
              <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
            </div>
            {errorCamara
              ? <p className="text-red-400 text-sm text-center">{errorCamara}</p>
              : <p className="text-gray-400 text-sm text-center">Apuntá al QR de la entrada</p>}
          </div>
        )}

        {fase.tipo === 'cargando' && <p className="text-gray-400 mt-20">Buscando la entrada…</p>}

        {fase.tipo === 'error' && (
          <div className="w-full max-w-sm flex flex-col items-center gap-6 mt-10">
            <div className="w-full rounded-2xl border border-red-500/50 bg-red-950/40 p-6 text-center">
              <p className="text-3xl mb-2">✕</p>
              <p className="text-red-200 text-lg font-semibold">{fase.mensaje}</p>
            </div>
            <BotonEscanear onClick={escanearOtro} />
          </div>
        )}

        {fase.tipo === 'entrada' && (
          <Entrada
            estado={fase.estado}
            entregado={fase.entregado}
            errorAccion={errorAccion}
            eventoActivoId={eventoActivoId}
            ocupado={ocupado}
            onEntregar={entregar}
            onDeshacer={deshacer}
            onEscanear={escanearOtro}
          />
        )}
      </div>
      )}
    </div>,
    document.body,
  )
}

/**
 * Lo que eligió la gente al sacar la entrada, por opción: cuántos se
 * pidieron y cuántos ya salieron. Es lo que mira la cocina para preparar.
 */
function Pedidos({ eventId }: { eventId: string }) {
  const [filas, setFilas] = useState<PedidoVale[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(() => {
    pedidosVales(eventId).then(f => { setFilas(f); setError(null) }).catch(e => setError((e as Error).message))
  }, [eventId])

  useEffect(() => {
    cargar()
    const id = setInterval(cargar, 15000)
    return () => clearInterval(id)
  }, [cargar])

  if (error) return <p className="text-red-300 text-sm text-center">{error}</p>
  if (!filas) return <p className="text-gray-400 text-sm text-center mt-10">Cargando…</p>
  if (filas.length === 0) {
    return <p className="text-gray-400 text-sm text-center mt-10">Este evento no tiene vales con opciones para elegir, o todavía nadie eligió.</p>
  }

  return (
    <div className="w-full max-w-sm mx-auto space-y-6">
      {TIPOS_VALE.filter(t => filas.some(f => f.tipo === t.tipo)).map(t => (
        <section key={t.tipo}>
          <h3 className="text-sm font-semibold text-gray-300 mb-2"><span aria-hidden>{t.emoji}</span> {t.plural.charAt(0).toUpperCase() + t.plural.slice(1)}</h3>
          <ul className="space-y-2">
            {filas.filter(f => f.tipo === t.tipo).map(f => {
              const faltan = Math.max(0, f.pedidos - f.entregados)
              return (
                <li key={f.opcion} className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-neutral-900 px-4 py-3">
                  <span className="text-white text-sm">{f.opcion}</span>
                  <span className="text-right shrink-0">
                    <span className="block text-2xl font-bold text-white leading-none">{faltan}</span>
                    <span className="block text-[11px] text-gray-400">por entregar · {f.entregados}/{f.pedidos}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="text-xs text-gray-500 text-center">Solo cuenta entradas válidas. Se actualiza solo cada 15 segundos.</p>
    </div>
  )
}

function BotonEscanear({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick}
      className="w-full min-h-14 flex items-center justify-center gap-2 bg-terra-600 hover:bg-terra-700 text-white text-lg font-semibold rounded-2xl">
      <ScanLine size={22} /> Escanear otro QR
    </button>
  )
}

function Entrada({ estado, entregado, errorAccion, eventoActivoId, ocupado, onEntregar, onDeshacer, onEscanear }: {
  estado: EstadoVales
  entregado?: { vale: TipoVale; canjeId: string }
  errorAccion: string | null
  eventoActivoId: string | null
  ocupado: boolean
  onEntregar: (v: TipoVale) => void
  onDeshacer: () => void
  onEscanear: () => void
}) {
  const conVales = TIPOS_VALE.filter(t => estado.vales[t.tipo].total > 0)
  const valeEntregado = entregado && TIPOS_VALE.find(t => t.tipo === entregado.vale)

  const avisos: string[] = []
  if (eventoActivoId && estado.event_id !== eventoActivoId) avisos.push(`Es una entrada de otro evento${estado.evento ? ` (${estado.evento})` : ''}.`)
  // Sin ingreso no se entrega nada: el servidor también lo rechaza (migración 054).
  const sinPuerta = estado.vendida && !estado.used_at
  const puedeCanjear = estado.vendida && !sinPuerta

  return (
    <div className="w-full max-w-sm flex flex-col gap-4">
      <div className="text-center">
        <p className="text-2xl font-bold text-white">{estado.nombre}</p>
        {estado.tipo_nombre && (
          <p className="text-sm text-gray-400 mt-1">
            {estado.tipo_nombre}{estado.pack_size ? ` · ${estado.pack_pos}/${estado.pack_size}` : ''}
          </p>
        )}
      </div>

      {!estado.vendida && (
        <div className="rounded-2xl border border-red-500/50 bg-red-950/40 p-4 text-center text-red-200 font-semibold">
          Entrada sin pago verificado o rechazada. No entregar vales.
        </div>
      )}

      {sinPuerta && (
        <div className="rounded-2xl border border-red-500/50 bg-red-950/40 p-5 text-center">
          <p className="text-4xl mb-1">🚪</p>
          <p className="text-red-200 text-xl font-bold">Esta entrada no pasó por la puerta</p>
          <p className="text-red-300/80 text-sm mt-1">No entregar vales. Que la registren primero en la entrada.</p>
        </div>
      )}

      {avisos.map(a => (
        <div key={a} className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-2 text-sm text-amber-200 text-center">{a}</div>
      ))}

      {errorAccion && (
        <div className="rounded-xl border border-red-500/50 bg-red-950/40 px-4 py-3 text-sm text-red-200 text-center font-medium">{errorAccion}</div>
      )}

      {valeEntregado && (
        <div className="rounded-2xl border border-green-500/50 bg-green-950/40 p-5 text-center">
          <p className="text-5xl">{valeEntregado.emoji}</p>
          <p className="text-green-200 text-xl font-bold mt-2">Entregá 1 {valeEntregado.singular}</p>
          {estado.eleccion[valeEntregado.tipo] && (
            <p className="text-white text-lg font-semibold mt-1">{estado.eleccion[valeEntregado.tipo]}</p>
          )}
          <button onClick={onDeshacer} disabled={ocupado}
            className="mt-3 inline-flex items-center gap-1.5 text-sm text-gray-300 hover:text-white disabled:opacity-40">
            <Undo2 size={14} /> Deshacer
          </button>
        </div>
      )}

      {puedeCanjear && conVales.length === 0 && (
        <div className="rounded-2xl border border-white/20 bg-neutral-900 p-5 text-center text-gray-300">
          Esta entrada no trae vales.
        </div>
      )}

      {puedeCanjear && conVales.map(t => {
        const { total, usados } = estado.vales[t.tipo]
        const quedan = Math.max(0, total - usados)
        return (
          <button key={t.tipo} onClick={() => onEntregar(t.tipo)} disabled={ocupado || quedan === 0}
            className={`w-full min-h-20 rounded-2xl px-5 flex items-center justify-between border transition-colors ${
              quedan > 0
                ? 'bg-neutral-900 border-white/30 hover:bg-neutral-800 active:bg-terra-700 text-white'
                : 'bg-neutral-950 border-white/10 text-gray-600'
            }`}>
            <span className="flex items-center gap-3">
              <span className="text-4xl">{t.emoji}</span>
              <span className="text-left">
                <span className="block text-xl font-bold capitalize">{t.singular}</span>
                {estado.eleccion[t.tipo]
                  ? <span className={`block text-sm font-semibold ${quedan > 0 ? 'text-terra-300' : ''}`}>{estado.eleccion[t.tipo]}</span>
                  : t.ayuda && <span className="block text-xs text-gray-400">{t.ayuda}</span>}
              </span>
            </span>
            <span className="text-right">
              <span className="block text-3xl font-bold">{quedan}</span>
              <span className="block text-xs text-gray-400">{quedan === 0 ? 'usados' : `de ${total}`}</span>
            </span>
          </button>
        )
      })}

      <div className="mt-2">
        <BotonEscanear onClick={onEscanear} />
      </div>
    </div>
  )
}
