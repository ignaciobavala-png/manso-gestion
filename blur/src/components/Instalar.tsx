import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { instalarDirecto, LINK_INSTALAR, useInstalar, type EstadoInstalar } from '../lib/instalar'

/**
 * Todo lo que invita a instalar BLUR: el botón de la barra de arriba, la
 * tarjeta de la home, la hoja con los pasos y el contenido de /instalar.
 * Con la app ya instalada (abierta desde el icono), nada de esto se muestra.
 */

const ICONO = `${import.meta.env.BASE_URL}iconos/icon-192.png`

/** El cuadrado con flecha de Safari: así lo reconoce la gente. */
function IconoCompartir() {
  return (
    <svg viewBox="0 0 24 24" aria-label="Compartir" className="inline h-[1.2em] w-[1.2em] -translate-y-[0.1em] align-middle" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 10H5v11h14V10h-2" />
    </svg>
  )
}

function Paso({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#f65200] font-mono text-sm font-bold text-[#1a1a1a]">{n}</span>
      <p className="pt-1 text-[16px] leading-snug">{children}</p>
    </li>
  )
}

function CopiarLink() {
  const [copiado, setCopiado] = useState(false)
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(LINK_INSTALAR)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      window.prompt('Copiá el link:', LINK_INSTALAR)
    }
  }
  return (
    <button onClick={copiar} className="btn-borde w-full">
      {copiado ? '✓ Link copiado' : 'Copiar el link'}
    </button>
  )
}

function QrDelLink() {
  const [src, setSrc] = useState('')
  useEffect(() => {
    QRCode.toDataURL(LINK_INSTALAR, { margin: 1, width: 360, color: { dark: '#1a1a1a', light: '#fffcdc' } }).then(setSrc)
  }, [])
  return src ? <img src={src} alt={`QR para abrir ${LINK_INSTALAR}`} className="mx-auto w-48" /> : <div className="mx-auto aspect-square w-48 bg-[#1a1a1a]/10" />
}

/** Los pasos según el teléfono y el navegador. */
export function PasosInstalar({ estado }: { estado: EstadoInstalar }) {
  switch (estado.plataforma) {
    case 'adentro':
      return (
        <div className="space-y-4">
          <p className="text-[16px] font-bold leading-snug">
            Estás en el navegador de {estado.appAnfitriona}: desde acá no se puede instalar.
          </p>
          <ol className="space-y-3">
            <Paso n={1}>Tocá los <b>tres puntos</b> arriba a la derecha.</Paso>
            <Paso n={2}>Elegí <b>“Abrir en el navegador”</b> (Safari o Chrome).</Paso>
            <Paso n={3}>Ahí te aparece el botón para instalar BLUR.</Paso>
          </ol>
          <CopiarLink />
        </div>
      )
    case 'iphone':
      return (
        <ol className="space-y-3">
          <Paso n={1}>Abajo en Safari, tocá <b>Compartir</b> <IconoCompartir />.</Paso>
          <Paso n={2}>Bajá y elegí <b>“Agregar a inicio”</b>.</Paso>
          <Paso n={3}>Tocá <b>“Agregar”</b>. BLUR queda con su icono, como cualquier app.</Paso>
        </ol>
      )
    case 'android':
      return (
        <ol className="space-y-3">
          <Paso n={1}>Tocá los <b>tres puntos ⋮</b> arriba a la derecha de Chrome.</Paso>
          <Paso n={2}>Elegí <b>“Instalar app”</b> o <b>“Agregar a la pantalla principal”</b>.</Paso>
          <Paso n={3}>Confirmá. BLUR queda con su icono, como cualquier app.</Paso>
        </ol>
      )
    case 'otra':
      return (
        <div className="space-y-3 text-center">
          <p className="text-[16px] leading-snug">Escaneá con la cámara del teléfono y seguí los pasos ahí.</p>
          <QrDelLink />
          <p className="font-mono text-xs">{LINK_INSTALAR.replace('https://', '')}</p>
        </div>
      )
    case 'app':
      return <p className="text-[16px] font-bold">Ya tenés BLUR instalada. Abrila desde su icono.</p>
  }
}

/** Hoja que sube desde abajo con el icono, el botón (si Android lo deja) y los pasos. */
export function HojaInstalar({ onCerrar }: { onCerrar: () => void }) {
  const estado = useInstalar()
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onCerrar])
  useEffect(() => {
    if (estado.lista) onCerrar()
  }, [estado.lista, onCerrar])

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Instalar BLUR">
      <button aria-label="Cerrar" onClick={onCerrar} className="instalar-vela absolute inset-0 bg-black/60" />
      <div className="instalar-sube absolute inset-x-0 bottom-0 max-h-[90svh] overflow-y-auto border-t-2 border-[#1a1a1a] bg-[#fffcdc] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-[#1a1a1a]">
        <div className="mx-auto max-w-md space-y-5">
          <div className="flex items-start gap-4">
            <img src={ICONO} alt="" className="h-16 w-16 shrink-0 shadow-[0_4px_0_0_rgba(0,0,0,0.2)]" />
            <div className="min-w-0 flex-1">
              <p className="titulo text-3xl">Instalá BLUR</p>
              <p className="mt-1 text-[14px] leading-snug">La app del festival en tu pantalla de inicio. Un toque y entrás, aunque haya poca señal.</p>
            </div>
            <button onClick={onCerrar} aria-label="Cerrar" className="h-10 w-10 shrink-0 border-2 border-[#1a1a1a] text-xl leading-none">×</button>
          </div>
          {estado.directo ? (
            <button onClick={() => void instalarDirecto()} className="btn w-full !bg-[#1a1a1a] !py-4 !text-[#fffcdc]">
              Instalar BLUR
            </button>
          ) : (
            <PasosInstalar estado={estado} />
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Botón de la barra de arriba. En Android con la instalación disponible abre
 * directo el diálogo del sistema; si no, la hoja con los pasos.
 */
export function BotonInstalar() {
  const estado = useInstalar()
  const [abierta, setAbierta] = useState(false)
  if (estado.lista) return null
  const tocar = async () => {
    if (!(await instalarDirecto())) setAbierta(true)
  }
  return (
    <>
      <button
        onClick={() => void tocar()}
        className="flex items-center gap-1.5 bg-[#f65200] px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#1a1a1a] active:opacity-70"
      >
        <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square">
          <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13.5h10" />
        </svg>
        Instalar app
      </button>
      {abierta && <HojaInstalar onCerrar={() => setAbierta(false)} />}
    </>
  )
}

/** Tarjeta de la home: la invitación grande, con el icono real de la app. */
export function TarjetaInstalar() {
  const estado = useInstalar()
  const [abierta, setAbierta] = useState(false)
  if (estado.lista) return null
  const tocar = async () => {
    if (!(await instalarDirecto())) setAbierta(true)
  }
  return (
    <>
      <button
        onClick={() => void tocar()}
        className="relative flex w-full items-center gap-4 border-2 border-[#fffcdc] bg-[#fffcdc] p-4 text-left text-[#1a1a1a] shadow-[0_6px_0_0_#f65200] active:translate-y-px"
      >
        <img src={ICONO} alt="" className="h-14 w-14 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#f65200]">App del festival</span>
          <span className="titulo block text-2xl">Instalá BLUR en tu teléfono</span>
        </span>
        <span className="bg-[#1a1a1a] px-3 py-2.5 font-mono text-[12px] font-bold uppercase text-[#fffcdc]">Instalar</span>
      </button>
      {abierta && <HojaInstalar onCerrar={() => setAbierta(false)} />}
    </>
  )
}
