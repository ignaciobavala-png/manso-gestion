import { NavLink, Outlet } from 'react-router-dom'
import { MonitorUp } from 'lucide-react'
import { useAuth } from '../../../context/AuthContext'

/**
 * Sección BLUR del panel: el panel de control de la app BLUR, con la identidad
 * de BLUR (verde, crema, naranja, esquinas rectas) y no la de Manso. El tema
 * vive en `.panel-blur` (index.css): re-define los tokens de Tailwind adentro
 * de esta sección, así todas sus pantallas lo toman sin reescribirlas.
 *
 * Las entradas (venta, tipos, lector de la puerta) siguen en /admin/entradas.
 * Las lanchas, el line up y los textos de la web se cargan en el panel de
 * manso-club. La carta de la Barra sí se carga acá.
 */
const PESTANAS = [
  { to: '/admin/blur/comandas', texto: 'Comandas', staff: true },
  { to: '/admin/blur/cocina', texto: 'Cocina', staff: true },
  { to: '/admin/blur/invitados', texto: 'Invitados', staff: false },
  { to: '/admin/blur/staff', texto: 'Staff', staff: false },
  { to: '/admin/blur/barra', texto: 'Carta', staff: false },
  { to: '/admin/blur/fotos', texto: 'Fotos y revelado', staff: false },
]

export default function BlurLayout() {
  const { role } = useAuth()
  const esControl = role === 'control' || role === 'owner'
  return (
    <div className="panel-blur relative flex flex-1 flex-col">
      {/* Tapa el fondo de Manso: esta sección es otra marca. */}
      <div className="fixed inset-0 z-0 bg-[#003009]" aria-hidden />
      <div className="relative z-10 flex flex-1 flex-col">
        <div className="mx-auto w-full max-w-7xl px-4 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img src="/marcas/blur-logo.svg" alt="BLUR" className="h-5 w-auto" />
              <span className="border-l border-white/30 pl-3 font-mono text-[11px] font-bold uppercase tracking-[0.25em] text-white/70">Panel</span>
            </div>
            {/* La TV de la barra se abre aparte: el panel queda en esta pestaña. */}
            <a
              href="/pantalla/retirar"
              target="_blank"
              rel="noopener"
              className="flex items-center gap-2 border-2 border-white/40 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-white hover:border-white"
            >
              <MonitorUp size={15} aria-hidden />
              Abrir pantalla para retirar ↗
            </a>
          </div>
          <nav className="mt-4 flex gap-2 overflow-x-auto border-b-2 border-white/15 pb-3 [scrollbar-width:none]" aria-label="Secciones de BLUR">
            {PESTANAS.filter((p) => p.staff || esControl).map((p) => (
              <NavLink
                key={p.to}
                to={p.to}
                className={({ isActive }) =>
                  `shrink-0 border-2 px-3.5 py-2 font-mono text-[12px] font-bold uppercase tracking-[0.08em] transition-colors ${
                    isActive ? 'border-[#f65200] bg-[#f65200] text-[#1a1a1a]' : 'border-white/25 text-white/75 hover:text-white'
                  }`
                }
              >
                {p.texto}
              </NavLink>
            ))}
          </nav>
        </div>
        <Outlet />
      </div>
    </div>
  )
}
