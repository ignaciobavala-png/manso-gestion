import { Link } from 'react-router-dom'
import { PasosInstalar } from '../components/Instalar'
import { MARCA } from '../components/Shell'
import { instalarDirecto, useInstalar } from '../lib/instalar'

/**
 * /instalar: el link único para repartir (blur.mansoclub.com.ar/instalar, en
 * historias, flyers y el QR de la entrada). Sin barras de navegación: una sola
 * cosa que hacer. Si ya está instalada, lleva directo a la app.
 */
export default function Instalar() {
  const estado = useInstalar()

  return (
    <div className="tema-verde flex min-h-svh flex-col bg-fondo px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-[calc(1.5rem+env(safe-area-inset-top,0px))] text-texto">
      <img src={`${MARCA}logo_1_b.svg`} alt="BLUR" className="h-5 w-auto self-start" />

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
        <img
          src={`${import.meta.env.BASE_URL}iconos/icon-512.png`}
          alt="Icono de la app BLUR"
          className="instalar-icono h-28 w-28 border-2 border-[#fffcdc]/20 shadow-[0_8px_0_0_#f65200]"
        />
        <p className="rotulo mt-8">App del festival</p>
        <h1 className="titulo mt-3 text-[clamp(2.8rem,13vw,4.5rem)]">BLUR en tu teléfono</h1>
        <p className="mt-4 text-[17px] leading-snug text-texto/85">
          Line up, barra con pedidos, mapa de la isla, lanchas y la cámara analógica. Con su propio icono, aparte de cualquier otra app.
        </p>

        <div className="mt-8 bg-[#fffcdc] p-5 text-[#1a1a1a]">
          {estado.lista ? (
            <p className="text-[16px] font-bold">Ya la tenés instalada.</p>
          ) : estado.directo ? (
            <button onClick={() => void instalarDirecto()} className="btn w-full !bg-[#1a1a1a] !py-5 !text-[16px] !text-[#fffcdc]">
              Instalar BLUR
            </button>
          ) : (
            <PasosInstalar estado={estado} />
          )}
        </div>

        <Link to="/" className="mt-6 inline-flex items-center gap-2 self-start font-mono text-[13px] font-bold uppercase tracking-[0.12em] text-acento">
          {estado.lista ? 'Entrar a BLUR' : 'Entrar sin instalar'} <span aria-hidden className="chevron" />
        </Link>
      </div>
    </div>
  )
}
