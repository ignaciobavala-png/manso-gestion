import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Maximize, Volume2, VolumeX } from 'lucide-react'
import { activarSonido, sonidoActivo, useAhora, useCampanaAlLlegar, useComandas, usePantallaEncendida, type Comanda } from '../../../lib/comandas'

/**
 * Pantalla PARA RETIRAR: va en una TV o tablet de cara a la gente, al lado de
 * la barra. Cubre lo que el aviso del teléfono no puede: quien tiene el
 * teléfono bloqueado en el bolsillo levanta la vista y ve su número.
 *
 *   Izquierda (grande)  Listos para retirar, el último arriba. Recién avisados, laten.
 *   Derecha             En preparación: ya los tomó la barra.
 *
 * Sin menú del panel: es una pantalla para mirar de lejos, no para tocar.
 * Se sale con la tecla Escape del navegador o cerrando la pestaña.
 */

/** Cuánto late un número después de quedar listo. */
const LATE_MS = 45_000

export default function Retirar() {
  usePantallaEncendida()
  const { comandas, enVivo } = useComandas()
  const ahora = useAhora(5000)
  const [sonido, setSonido] = useState(sonidoActivo)

  const { listos, preparando } = useMemo(() => {
    const listos = comandas
      .filter((c) => c.estado === 'listo')
      .sort((a, b) => (b.listo_at ?? '').localeCompare(a.listo_at ?? ''))
    // Una comanda de pura bebida se entrega en la caja: no espera nada de la cocina.
    const preparando = comandas.filter((c) => c.lleva_cocina && (c.estado === 'preparando' || c.estado === 'cocinando' || c.estado === 'cocina_lista'))
    return { listos, preparando }
  }, [comandas])

  useCampanaAlLlegar(listos.map((c) => `${c.id}@${c.listo_at}`))

  const recien = (c: Comanda) => !!c.listo_at && ahora - new Date(c.listo_at).getTime() < LATE_MS
  // Con muchos listos, los números se achican para que entren todos sin scroll.
  const grande = listos.length <= 4

  const pantallaCompleta = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen().catch(() => {})
  }

  return (
    <div className="fixed inset-0 flex flex-col bg-[#003009] text-[#fffcdc]">
      <header className="flex items-center justify-between gap-4 border-b border-[#fffcdc]/10 px-[3vw] py-[2vh]">
        <div className="flex items-center gap-[1.2vw]">
          <img src="/marcas/blur-logo.svg" alt="BLUR" className="h-[clamp(16px,2vw,34px)] w-auto" />
          <p className="font-mono text-[clamp(12px,1.3vw,22px)] font-bold uppercase tracking-[0.3em] text-[#f65200]">Barra</p>
        </div>
        <div className="flex items-center gap-3">
          {!enVivo && <span className="font-mono text-sm font-bold uppercase tracking-[0.2em] text-red-400">Reconectando…</span>}
          <button
            onClick={() => setSonido(sonido ? false : activarSonido())}
            aria-label={sonido ? 'Sonido activo' : 'Activar sonido'}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${
              sonido ? 'border-white/15 text-white/40' : 'border-[#f65200] bg-[#f65200] text-black'
            }`}
          >
            {sonido ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
            {!sonido && 'Activar sonido'}
          </button>
          {/* Discreto: la pantalla es para la gente, pero el staff tiene que poder volver. */}
          <Link to="/admin/blur/comandas" className="rounded-xl border border-white/15 px-3 py-2 text-sm font-bold text-white/40 hover:text-white">
            ← Panel
          </Link>
          <button onClick={pantallaCompleta} aria-label="Pantalla completa" className="rounded-xl border border-white/15 p-2 text-white/40">
            <Maximize size={18} aria-hidden />
          </button>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-[2vw] px-[3vw] py-[3vh] md:grid-cols-[2fr_1fr]">
        <section className="flex min-h-0 flex-col">
          <h1 className="flex items-center gap-4 font-black uppercase tracking-tight text-[#fffcdc] text-[clamp(28px,4vw,72px)] leading-none">
            <span className="comanda-vivo h-[0.45em] w-[0.45em] shrink-0 rounded-full bg-[#f65200]" aria-hidden />
            Listo · retiralo
          </h1>
          {listos.length === 0 ? (
            <p className="mt-[4vh] max-w-[22ch] text-[clamp(22px,2.6vw,44px)] font-bold leading-tight text-white/35">
              Cuando tu pedido esté listo, tu número aparece acá.
            </p>
          ) : (
            <ul className={`mt-[3vh] grid min-h-0 flex-1 content-start gap-[1.5vw] ${grande ? 'grid-cols-2' : 'grid-cols-3 lg:grid-cols-4'}`}>
              {listos.map((c) => (
                <li
                  key={c.id}
                  className={`comanda-entra flex flex-col justify-center bg-[#fffcdc] shadow-[0_0.6vw_0_0_#f65200] px-[2vw] py-[2vh] text-[#1a1a1a] ${
                    recien(c) ? 'retirar-late' : ''
                  }`}
                >
                  <p className={`font-black leading-[0.85] tracking-tighter tabular-nums ${grande ? 'text-[clamp(64px,10vw,200px)]' : 'text-[clamp(44px,6vw,120px)]'}`}>
                    #{c.numero}
                  </p>
                  {c.nombre && (
                    <p className={`mt-[1vh] truncate font-bold tracking-tight ${grande ? 'text-[clamp(22px,2.6vw,48px)]' : 'text-[clamp(18px,1.8vw,32px)]'}`}>
                      {c.nombre}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="hidden min-h-0 flex-col border-l border-[#fffcdc]/10 pl-[2vw] md:flex">
          <h2 className="font-black uppercase tracking-tight text-[#f2b705] text-[clamp(22px,2.4vw,44px)] leading-none">En preparación</h2>
          {preparando.length === 0 ? (
            <p className="mt-[3vh] text-[clamp(18px,1.6vw,28px)] text-white/30">Nada por ahora.</p>
          ) : (
            <ul className="mt-[3vh] flex flex-wrap content-start gap-[0.8vw] overflow-hidden">
              {preparando.map((c) => (
                <li
                  key={c.id}
                  className="comanda-entra border-2 border-[#fffcdc]/25 px-[1vw] py-[0.6vh] font-mono text-[clamp(22px,2.4vw,46px)] font-bold tabular-nums text-[#fffcdc]/85"
                >
                  #{c.numero}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <footer className="border-t border-[#fffcdc]/10 px-[3vw] py-[1.6vh] font-mono text-[clamp(14px,1.4vw,24px)] uppercase tracking-[0.2em] text-white/45">
        Escuchá tu número · Retirá en la barra
      </footer>
    </div>
  )
}
