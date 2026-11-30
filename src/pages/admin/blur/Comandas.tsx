import { useCallback, useMemo, useState } from 'react'
import { AvisoDeshacer, Accion, Cabecera, Grupo, LineaItem, Ticket, Vacio, type Deshacer } from '../../../components/Comanda'
import {
  textoFallo, useAhora, useCampanaAlLlegar, useComandas, usePantallaEncendida, type Comanda, type Estado,
} from '../../../lib/comandas'

/**
 * Pantalla de la BARRA. Tres columnas (en el teléfono, tres pestañas):
 *
 *   Por tomar     llegaron de la webapp. "Tomar" los pasa a preparar y, si
 *                 llevan comida, a la cocina.
 *   En curso      la barra arma las bebidas; la comida se sigue acá. Cuando la
 *                 cocina la saca al pase, la comanda se prende en verde.
 *   Para retirar  la persona ya vio "listo" en su teléfono. "Entregado" la cierra.
 */

type Columna = 'tomar' | 'curso' | 'retirar'

const COLUMNAS: { id: Columna; titulo: string; estados: Estado[] }[] = [
  { id: 'tomar', titulo: 'Por tomar', estados: ['nuevo'] },
  { id: 'curso', titulo: 'En curso', estados: ['preparando', 'cocinando', 'cocina_lista'] },
  { id: 'retirar', titulo: 'Para retirar', estados: ['listo'] },
]

const NOMBRE_ESTADO: Record<Estado, string> = {
  nuevo: 'Por tomar',
  preparando: 'En curso',
  cocinando: 'Cocinando',
  cocina_lista: 'Comida en el pase',
  listo: 'Para retirar',
  entregado: 'Entregado',
  cancelado: 'Anulado',
}

/** Qué dice la comanda sobre su comida, del lado de la barra. */
function estadoCocina(c: Comanda) {
  if (c.estado === 'preparando') return 'Todavía no empezó'
  if (c.estado === 'cocinando') return 'En el fuego'
  if (c.estado === 'cocina_lista') return '✓ En el pase'
  return null
}

export default function Comandas() {
  usePantallaEncendida()
  const { comandas, cargando, error, enVivo, mover } = useComandas()
  const ahora = useAhora()
  const [pestana, setPestana] = useState<Columna>('tomar')
  const [aviso, setAviso] = useState<Deshacer | null>(null)
  const [verCerradas, setVerCerradas] = useState(false)
  const cerrarAviso = useCallback(() => setAviso(null), [])

  const porColumna = useMemo(() => {
    const m: Record<Columna, Comanda[]> = { tomar: [], curso: [], retirar: [] }
    for (const col of COLUMNAS) {
      m[col.id] = comandas.filter((c) => col.estados.includes(c.estado))
    }
    // En curso: primero las que tienen la comida en el pase (piden acción).
    m.curso.sort((a, b) => Number(b.estado === 'cocina_lista') - Number(a.estado === 'cocina_lista'))
    return m
  }, [comandas])

  const cerradas = useMemo(
    () =>
      comandas
        .filter((c) => c.estado === 'entregado' || c.estado === 'cancelado')
        .sort((a, b) => b.actualizado_at.localeCompare(a.actualizado_at))
        .slice(0, 12),
    [comandas],
  )

  // Dos momentos en que la barra tiene que levantar la vista: entra un pedido,
  // y la cocina saca una comida al pase (la clave incluye la hora: si vuelve
  // al fuego y sale de nuevo, suena otra vez).
  useCampanaAlLlegar([
    ...porColumna.tomar.map((c) => c.id),
    ...porColumna.curso.filter((c) => c.estado === 'cocina_lista').map((c) => `${c.id}@${c.cocina_lista_at}`),
  ])

  const hacer = async (c: Comanda, hacia: Estado) => {
    const desde = c.estado
    const r = await mover(c, hacia)
    if (r !== 'ok') {
      setAviso({ texto: textoFallo(c.numero, r) })
      return
    }
    setAviso({
      texto: `#${c.numero} → ${NOMBRE_ESTADO[hacia]}`,
      accion: async () => {
        const vuelta = await mover({ ...c, estado: hacia }, desde)
        if (vuelta !== 'ok') setAviso({ texto: `No se pudo deshacer: ${textoFallo(c.numero, vuelta)}` })
      },
    })
  }

  /** Por si la cocina no responde (teléfono apagado, sin señal): la barra cierra igual. */
  const saltearCocina = (c: Comanda) =>
    window.confirm(`¿Marcar #${c.numero} listo sin esperar a la cocina? Hacelo solo si la comida ya está en el pase.`) && hacer(c, 'listo')

  const acciones = (c: Comanda) => {
    switch (c.estado) {
      case 'nuevo':
        return (
          <div className="space-y-2">
            <Accion tono="naranja" onClick={() => hacer(c, 'preparando')}>
              {c.lleva_cocina ? 'Tomar y mandar a cocina' : 'Tomar pedido'}
            </Accion>
            <Accion tono="borde" chico onClick={() => window.confirm(`¿Anular el pedido #${c.numero}?`) && hacer(c, 'cancelado')}>
              Anular
            </Accion>
          </div>
        )
      case 'preparando':
      case 'cocinando':
        return c.lleva_cocina ? (
          <Accion tono="borde" chico onClick={() => saltearCocina(c)}>
            La cocina no responde · marcar listo
          </Accion>
        ) : (
          <Accion tono="verde" onClick={() => hacer(c, 'listo')}>
            Listo · avisar para retirar
          </Accion>
        )
      case 'cocina_lista':
        return (
          <Accion tono="verde" onClick={() => hacer(c, 'listo')}>
            Listo · avisar para retirar
          </Accion>
        )
      case 'listo':
        return (
          <Accion onClick={() => hacer(c, 'entregado')}>
            Entregado
          </Accion>
        )
      default:
        return null
    }
  }

  const tarjeta = (c: Comanda) => {
    const bebidas = c.items.filter((i) => !i.cocina)
    const comida = c.items.filter((i) => i.cocina)
    const desde = c.estado === 'listo' ? c.listo_at : c.estado === 'nuevo' ? c.creado_at : c.tomado_at
    const etiqueta =
      c.estado === 'preparando' && c.lleva_cocina ? 'En cocina' : c.estado === 'listo' ? 'Avisado · para retirar' : undefined
    return (
      <Ticket key={c.id} c={c} ahora={ahora} desde={desde} etiqueta={etiqueta} resaltado={c.estado === 'cocina_lista'}>
        {bebidas.length > 0 && (
          <Grupo cocina={false}>
            {bebidas.map((i) => <LineaItem key={i.id} i={i} />)}
          </Grupo>
        )}
        {comida.length > 0 && (
          <Grupo cocina estado={estadoCocina(c)}>
            {comida.map((i) => <LineaItem key={i.id} i={i} apagada={c.estado !== 'nuevo' && c.estado !== 'cocina_lista' && c.estado !== 'listo'} />)}
          </Grupo>
        )}
        {acciones(c)}
      </Ticket>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 pb-32 pt-4">
      <Cabecera titulo="Comandas · Barra" bajada="Los pedidos de la webapp BLUR. Tomalos, armá las bebidas y avisá cuando estén." enVivo={enVivo} />
      {error && <p className="rounded-xl border border-red-400/40 bg-red-950/50 px-3 py-2 text-sm text-red-200">{error}</p>}

      {/* Teléfono: una columna por vez, con el conteo de cada una siempre a la vista. */}
      <nav className="sticky top-0 z-20 -mx-4 grid grid-cols-3 gap-1.5 bg-black/90 px-4 py-2 backdrop-blur md:hidden" aria-label="Columnas">
        {COLUMNAS.map((col) => {
          const n = porColumna[col.id].length
          const activa = pestana === col.id
          const urge = (col.id === 'tomar' && n > 0) || (col.id === 'curso' && porColumna.curso.some((c) => c.estado === 'cocina_lista'))
          return (
            <button
              key={col.id}
              onClick={() => setPestana(col.id)}
              aria-pressed={activa}
              className={`relative rounded-xl px-2 py-2.5 text-center ${activa ? 'bg-white text-black' : 'bg-white/10 text-white/75'}`}
            >
              <span className="block text-2xl font-black leading-none tabular-nums">{n}</span>
              <span className="mt-1 block text-[11px] font-bold uppercase tracking-[0.06em]">{col.titulo}</span>
              {urge && !activa && <span className="comanda-vivo absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-[#f65200]" aria-hidden />}
            </button>
          )
        })}
      </nav>

      {cargando ? (
        <p className="py-16 text-center text-sm text-white/60">Cargando comandas…</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {COLUMNAS.map((col) => (
            <section key={col.id} className={`${pestana === col.id ? '' : 'hidden'} space-y-4 md:block`}>
              <h2 className="hidden items-baseline justify-between border-b border-white/15 pb-2 md:flex">
                <span className="text-lg font-black uppercase tracking-tight text-white">{col.titulo}</span>
                <span className="font-mono text-2xl font-bold tabular-nums text-white/70">{porColumna[col.id].length}</span>
              </h2>
              {porColumna[col.id].length === 0 ? (
                <Vacio>
                  {col.id === 'tomar' ? 'No hay pedidos nuevos.' : col.id === 'curso' ? 'Nada en preparación.' : 'Nadie esperando para retirar.'}
                </Vacio>
              ) : (
                porColumna[col.id].map(tarjeta)
              )}
            </section>
          ))}
        </div>
      )}

      {cerradas.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03]">
          <button onClick={() => setVerCerradas(!verCerradas)} aria-expanded={verCerradas} className="flex w-full items-center justify-between px-4 py-3 text-left">
            <span className="text-sm font-bold text-white/80">Entregados y anulados recién</span>
            <span className="text-xs text-white/50">{verCerradas ? 'Ocultar' : `Ver ${cerradas.length}`}</span>
          </button>
          {verCerradas && (
            <ul className="divide-y divide-white/10 border-t border-white/10">
              {cerradas.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="w-16 font-mono text-lg font-bold tabular-nums text-white">#{c.numero}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-white/60">
                    {c.nombre ? `${c.nombre} · ` : ''}
                    {c.items.map((i) => `${i.cantidad} ${i.nombre}`).join(', ')}
                  </span>
                  <span className={`text-xs ${c.estado === 'cancelado' ? 'text-red-300' : 'text-white/50'}`}>{NOMBRE_ESTADO[c.estado]}</span>
                  <button
                    onClick={() => hacer(c, c.estado === 'cancelado' ? 'nuevo' : 'listo')}
                    className="rounded-lg border border-white/20 px-2.5 py-1 text-xs text-white/70"
                  >
                    Volver
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <AvisoDeshacer aviso={aviso} onCerrar={cerrarAviso} />
    </div>
  )
}
