import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { usePedidos, useSeguirPedidos } from '../lib/pedidos'
import { BotonInstalar } from './Instalar'
import '../barra.css'

export type Tema = 'verde' | 'gris' | 'naranja'

/**
 * Las 5 pestañas de la barra de abajo. Escenarios vive dentro de Line up y Lanchas
 * dentro de Mapa (selector arriba de cada una): ver `Selector`.
 */
export const PESTANAS: { to: string; nombre: string }[] = [
  { to: '/', nombre: 'Home' },
  { to: '/lineup', nombre: 'Line up' },
  { to: '/barra', nombre: 'Barra' },
  { to: '/mapa', nombre: 'Mapa' },
  { to: '/analogica', nombre: 'Analógica' },
]

/** Bloque de color de cada vista, incluidas las que viven dentro de una pestaña. */
const TEMAS: Record<string, Tema> = {
  '/': 'verde',
  '/lineup': 'verde',
  '/lineup/escenarios': 'gris',
  '/barra': 'naranja',
  '/mapa': 'verde',
  '/analogica': 'verde',
  '/analogica/revelado': 'gris',
  '/cuenta': 'verde',
}

export const MARCA = `${import.meta.env.BASE_URL}marca/`

/** La barra de arriba y la de abajo son siempre el verde de la marca, como el nav de la web. */
const VERDE = '#003009'

export default function Shell() {
  const { pathname } = useLocation()
  const ruta = pathname.replace(/\/$/, '') || '/'
  const tema = TEMAS[ruta] ?? 'verde'
  // En la home el hero ya muestra la marca grande: repetirla en la barra sobra.
  const esHome = ruta === '/'

  useSeguirPedidos()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // El fondo detrás del contenido sigue al bloque (rebote de scroll en iOS).
  useEffect(() => {
    document.body.dataset.tema = tema
    return () => {
      delete document.body.dataset.tema
    }
  }, [tema])

  return (
    <>
      <header
        style={{ background: VERDE }}
        className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-[#fffcdc]/15 px-4"
      >
        {!esHome && (
          <Link to="/" aria-label="BLUR, inicio">
            <img src={`${MARCA}logo_1_b.svg`} alt="BLUR" className="h-[18px] w-auto" />
          </Link>
        )}
        <span className="ml-auto mr-4 hidden font-mono text-[11px] uppercase tracking-[0.2em] text-[#fffcdc]/70 min-[560px]:inline">Hecho en Argentina</span>
        <div className={`${esHome ? 'ml-auto ' : 'ml-auto min-[560px]:ml-0 '}flex items-center gap-3`}>
          {/* Instalar BLUR: siempre a la vista mientras no esté instalada. */}
          <BotonInstalar />
          <Link to="/cuenta" className="font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-[#f65200]">
            Mi entrada
          </Link>
        </div>
      </header>

      <div className={`tema-${tema} min-h-svh pt-14 pb-[calc(3rem+env(safe-area-inset-bottom,0px))]`}>
        <main key={pathname} className="entra">
          <Outlet />
        </main>
      </div>

      <AvisoListo />

      <nav
        aria-label="Secciones"
        style={{ background: VERDE }}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#fffcdc]/15 pb-[env(safe-area-inset-bottom,0px)]"
      >
        <ul className="mx-auto flex max-w-3xl">
          {PESTANAS.map(({ to, nombre }) => (
            <li key={to} className="min-w-0 flex-1">
              {/* Sin `end` salvo en Home: Line up y Mapa siguen activas en sus vistas internas. */}
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex h-12 items-center justify-center gap-0.5 whitespace-nowrap px-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.01em] min-[380px]:gap-1 min-[380px]:px-1 min-[380px]:text-[11px] min-[380px]:tracking-[0.02em] ${
                    isActive ? 'text-[#f65200]' : 'text-[#fffcdc]/75'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {/* El chevron ocupa lugar siempre (invisible si no está activa): si no, el texto salta al tocar. */}
                    <span aria-hidden className={`chevron ${isActive ? 'opacity-100' : 'opacity-0'}`} />
                    {nombre}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}

/** "Tu pedido está listo" (o "se anuló"): baja desde arriba en cualquier pantalla de la app. */
function AvisoListo() {
  const aviso = usePedidos((s) => s.aviso)
  const cerrar = usePedidos((s) => s.cerrarAviso)
  const navigate = useNavigate()
  if (aviso === null) return null
  const listo = aviso.tipo === 'listo'
  return (
    <div role="alert" className="barra-aviso fixed inset-x-0 top-0 z-[60] p-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))]">
      <div className={`${listo ? 'barra-listo' : ''} mx-auto flex max-w-3xl items-center gap-4 border-2 border-[#f65200] bg-[#1a1a1a] p-4 text-[#fffcdc]`}>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#f65200]">
            {listo ? 'Tu pedido está listo' : 'Tu pedido se anuló'}
          </p>
          <p className="titulo text-5xl">#{aviso.numero}</p>
          <p className="mt-1 text-[14px]">{listo ? 'Pasá a buscarlo por la barra.' : 'Si no sabés por qué, preguntá en la barra.'}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-2">
          <button
            onClick={() => {
              cerrar()
              navigate('/barra')
            }}
            className="btn !bg-[#f65200] !text-[#1a1a1a]"
          >
            Ver
          </button>
          <button onClick={cerrar} className="btn-borde !py-2 text-[12px]">Ok</button>
        </div>
      </div>
    </div>
  )
}
