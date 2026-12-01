import { ChevronUp, ChevronDown, Minus, Package, Plus, X } from 'lucide-react'
import { ESTADOS_TIPO, entero, tipoVacio, type EstadoTipo, type TipoDraft } from '../lib/tiposEntrada'
import { TIPOS_VALE } from '../lib/vales'

type CampoVale = keyof Pick<TipoDraft, 'valesComida' | 'valesBebida' | 'valesTrago'>
type CampoOpciones = keyof Pick<TipoDraft, 'opcionesComida' | 'opcionesBebida' | 'opcionesTrago'>

const CAMPO_VALE: Record<(typeof TIPOS_VALE)[number]['tipo'], CampoVale> = {
  trago: 'valesTrago',
  bebida: 'valesBebida',
  comida: 'valesComida',
}

const CAMPO_OPCIONES: Record<(typeof TIPOS_VALE)[number]['tipo'], CampoOpciones> = {
  trago: 'opcionesTrago',
  bebida: 'opcionesBebida',
  comida: 'opcionesComida',
}

const MAX_VALES = 20

const cantOpciones = (v: string) => v.split('\n').filter(l => l.trim()).length

const inputClass =
  'w-full px-3 py-2 bg-neutral-900/80 border border-white/20 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-terra-500 focus:border-transparent'

const valeNum = (v: string) => {
  const n = entero(v)
  return n === null || isNaN(n) ? 0 : n
}

/** "$8.000 · 100 lugares · 🍸1 🥤1": lo que se vende, de un vistazo. */
function resumen(t: TipoDraft): string {
  const partes: string[] = []
  const precio = Number(t.precio)
  partes.push(t.precio.trim() && precio > 0 ? `$${precio.toLocaleString('es-AR')}` : 'Gratis')
  if (t.precioUsd.trim()) partes.push(`US$ ${t.precioUsd.trim()}`)
  if (t.precioEur.trim()) partes.push(`€ ${t.precioEur.trim()}`)
  const porUnidad = entero(t.entradasPorUnidad) ?? 1
  if (porUnidad > 1) partes.push(`pack x${porUnidad}`)
  const cupo = entero(t.cupo)
  partes.push(cupo ? `${cupo} lugares` : 'sin tope')
  const vales = TIPOS_VALE.filter(v => valeNum(t[CAMPO_VALE[v.tipo]]) > 0)
    .map(v => `${v.emoji}${valeNum(t[CAMPO_VALE[v.tipo]])}`)
  if (vales.length) partes.push(vales.join(' '))
  return partes.join(' · ')
}

function Contador({ emoji, etiqueta, ayuda, valor, onChange }: {
  emoji: string
  etiqueta: string
  ayuda: string
  valor: number
  onChange: (n: number) => void
}) {
  const boton = 'w-11 h-11 flex items-center justify-center rounded-lg border border-white/20 text-gray-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-500'
  return (
    <div className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${valor > 0 ? 'border-terra-500/50 bg-terra-600/10' : 'border-white/10 bg-neutral-900/60'}`}>
      <span className="flex items-center gap-2 min-w-0">
        <span className="text-2xl leading-none" aria-hidden>{emoji}</span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-white">{etiqueta}</span>
          {ayuda && <span className="block text-[11px] text-gray-400">{ayuda}</span>}
        </span>
      </span>
      <span className="flex items-center gap-2 shrink-0">
        <button type="button" onClick={() => onChange(valor - 1)} disabled={valor <= 0}
          aria-label={`Un vale de ${etiqueta.toLowerCase()} menos`} className={boton}>
          <Minus size={16} />
        </button>
        <span className="w-6 text-center text-lg font-bold text-white tabular-nums" aria-live="polite">{valor}</span>
        <button type="button" onClick={() => onChange(valor + 1)} disabled={valor >= MAX_VALES}
          aria-label={`Un vale de ${etiqueta.toLowerCase()} más`} className={boton}>
          <Plus size={16} />
        </button>
      </span>
    </div>
  )
}

export default function TiposEntradaEditor({ tipos, onChange, exterior = false }: {
  tipos: TipoDraft[]
  onChange: (tipos: TipoDraft[]) => void
  /** Pago desde el exterior prendido en el evento: muestra los precios en USD y EUR. */
  exterior?: boolean
}) {
  const cambiar = (key: string, cambios: Partial<TipoDraft>) =>
    onChange(tipos.map(t => (t.key === key ? { ...t, ...cambios } : t)))

  const mover = (i: number, delta: number) => {
    const j = i + delta
    if (j < 0 || j >= tipos.length) return
    const next = [...tipos]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }

  return (
    <div className="space-y-3">
      {tipos.length === 0 && (
        <p className="text-xs text-gray-400">
          Sin tipos, la entrada tiene un solo precio. Agregá tipos para vender
          etapas (Early Bird, General), packs (x3, x5) o entradas con vales de
          trago, bebida o comida.
        </p>
      )}

      {tipos.map((t, i) => {
        const porUnidad = entero(t.entradasPorUnidad) ?? 1
        const esPack = t.entradasPorUnidad !== '1'
        const nombre = t.nombre.trim() || `Tipo ${i + 1}`
        return (
          <div key={t.key} className={`border rounded-xl p-3 space-y-3 ${t.activo ? 'border-white/20 bg-neutral-900/40' : 'border-white/10 opacity-60'}`}>
            <div>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={t.nombre}
                  onChange={e => cambiar(t.key, { nombre: e.target.value })}
                  placeholder="Nombre (ej: Early Bird)"
                  aria-label="Nombre del tipo de entrada"
                  className={inputClass}
                />
                <button type="button" onClick={() => mover(i, -1)} disabled={i === 0}
                  aria-label={`Subir ${nombre}`} className="w-11 h-11 flex items-center justify-center shrink-0 text-gray-400 hover:text-white disabled:opacity-30">
                  <ChevronUp size={18} />
                </button>
                <button type="button" onClick={() => mover(i, 1)} disabled={i === tipos.length - 1}
                  aria-label={`Bajar ${nombre}`} className="w-11 h-11 flex items-center justify-center shrink-0 text-gray-400 hover:text-white disabled:opacity-30">
                  <ChevronDown size={18} />
                </button>
                {t.ocupadas === 0 && (
                  <button type="button" onClick={() => onChange(tipos.filter(x => x.key !== t.key))}
                    aria-label={`Quitar ${nombre}`} className="w-11 h-11 flex items-center justify-center shrink-0 text-gray-400 hover:text-red-400">
                    <X size={18} />
                  </button>
                )}
              </div>
              <p className="text-xs text-gray-400 mt-1.5 px-1">{resumen(t)}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <label className="text-xs text-gray-400">
                Precio
                {/* number y no texto con coma: "25.000" escrito a mano se
                    leería como 25 pesos. Igual que el precio del evento. */}
                <span className="relative block mt-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm" aria-hidden>$</span>
                  <input type="number" min="0" value={t.precio}
                    onChange={e => cambiar(t.key, { precio: e.target.value })}
                    onWheel={e => e.currentTarget.blur()}
                    placeholder="0" className={`${inputClass} pl-6`} />
                </span>
              </label>
              <label className="text-xs text-gray-400">
                Cupo (entradas)
                <input type="number" min="0" value={t.cupo}
                  onChange={e => cambiar(t.key, { cupo: e.target.value })}
                  onWheel={e => e.currentTarget.blur()}
                  placeholder="Sin tope" className={`${inputClass} mt-1`} />
              </label>
              <label className="text-xs text-gray-400 col-span-2 sm:col-span-1">
                Máx. por compra
                <input type="number" min="1" value={t.maxPorCompra}
                  onChange={e => cambiar(t.key, { maxPorCompra: e.target.value })}
                  onWheel={e => e.currentTarget.blur()}
                  placeholder="Sin tope" className={`${inputClass} mt-1`} />
              </label>
              {exterior && (['USD', 'EUR'] as const).map(m => {
                const campo = m === 'USD' ? 'precioUsd' : 'precioEur'
                return (
                  <label key={m} className="text-xs text-gray-400">
                    Precio en {m}{esPack ? ' (el pack)' : ''}
                    {/* Texto y no number: acepta "23,50". Vacío = no se vende en esa moneda. */}
                    <span className="relative block mt-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm" aria-hidden>{m === 'USD' ? 'US$' : '€'}</span>
                      <input type="text" inputMode="decimal" value={t[campo]}
                        onChange={e => cambiar(t.key, { [campo]: e.target.value })}
                        placeholder="No se vende" className={`${inputClass} ${m === 'USD' ? 'pl-11' : 'pl-7'}`} />
                    </span>
                  </label>
                )
              })}
            </div>

            {/* Pack: un nombre, varios QR. Apagado = 1 entrada por unidad. */}
            <div className="rounded-xl border border-white/10 bg-neutral-900/60">
              <button type="button" role="switch" aria-checked={esPack}
                onClick={() => cambiar(t.key, { entradasPorUnidad: esPack ? '1' : '2' })}
                className="w-full flex items-center justify-between gap-3 px-3 py-2 min-h-12 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-terra-500 rounded-xl">
                <span className="flex items-center gap-2">
                  <Package size={18} className={esPack ? 'text-terra-300' : 'text-gray-400'} aria-hidden />
                  <span>
                    <span className="block text-sm font-semibold text-white">¿Es un pack?</span>
                    <span className="block text-[11px] text-gray-400">Una compra, varios QR (uno por persona)</span>
                  </span>
                </span>
                <span className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${esPack ? 'bg-terra-600' : 'bg-white/20'}`} aria-hidden>
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${esPack ? 'translate-x-5' : ''}`} />
                </span>
              </button>
              {esPack && (
                <label className="flex items-center justify-between gap-3 px-3 pb-3 text-xs text-gray-400">
                  ¿De cuántas entradas?
                  <input type="number" min="2" value={t.entradasPorUnidad}
                    onChange={e => cambiar(t.key, { entradasPorUnidad: e.target.value })}
                    onWheel={e => e.currentTarget.blur()}
                    className={`${inputClass} w-24`} />
                </label>
              )}
            </div>

            <div>
              <p className="text-xs text-gray-400 mb-1.5">
                Vales por entrada{porUnidad > 1 ? ' (cada QR del pack recibe los suyos)' : ''}
              </p>
              <div className="space-y-2">
                {TIPOS_VALE.map(v => {
                  const cantidad = valeNum(t[CAMPO_VALE[v.tipo]])
                  const opciones = t[CAMPO_OPCIONES[v.tipo]]
                  const n = cantOpciones(opciones)
                  return (
                    <div key={v.tipo}>
                      <Contador emoji={v.emoji}
                        etiqueta={v.singular.charAt(0).toUpperCase() + v.singular.slice(1)}
                        ayuda={n > 0 ? `a elegir entre ${n}` : v.ayuda}
                        valor={cantidad}
                        onChange={c => cambiar(t.key, { [CAMPO_VALE[v.tipo]]: String(Math.max(0, Math.min(MAX_VALES, c))) })} />
                      {cantidad > 0 && (
                        <label className="block mt-1.5 ml-3 pl-3 border-l border-white/10 text-xs text-gray-400">
                          Opciones para elegir al sacar la entrada <span className="text-gray-500">(una por línea, opcional)</span>
                          <textarea value={opciones} rows={Math.max(2, n + 1)}
                            onChange={e => cambiar(t.key, { [CAMPO_OPCIONES[v.tipo]]: e.target.value })}
                            placeholder={v.tipo === 'comida' ? 'Ej:\nTacos de cerdo\nTacos veggies' : v.tipo === 'bebida' ? 'Ej:\nGaseosa\nVino\nCerveza' : 'Ej:\nFernet\nGin tonic'}
                            className={`${inputClass} mt-1 resize-y`} />
                          {n === 1 && <span className="block text-amber-300/80 mt-1">Con una sola opción no hay nada para elegir: agregá otra o dejalo vacío.</span>}
                        </label>
                      )}
                    </div>
                  )
                })}
              </div>
              {t.ocupadas > 0 && (
                <p className="text-[11px] text-amber-300/80 mt-1">
                  Cambiar los vales o sus opciones vale para las ventas nuevas: las {t.ocupadas} ya vendidas conservan lo que tenían.
                </p>
              )}
            </div>

            <input type="text" value={t.descripcion}
              onChange={e => cambiar(t.key, { descripcion: e.target.value })}
              placeholder={porUnidad > 1 ? `Descripción (ej: incluye ${porUnidad} entradas)` : 'Descripción (opcional)'}
              aria-label="Descripción"
              className={inputClass} />

            <div className="flex items-center gap-2 flex-wrap">
              <select value={t.estado}
                onChange={e => cambiar(t.key, { estado: e.target.value as EstadoTipo })}
                aria-label="Estado de venta"
                className="px-3 py-2 min-h-11 bg-neutral-900/80 border border-white/20 rounded-lg text-white text-sm [color-scheme:dark]">
                {ESTADOS_TIPO.map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
              </select>
              {t.ocupadas > 0 && (
                <button type="button" onClick={() => cambiar(t.key, { activo: !t.activo })}
                  className="px-3 py-2 min-h-11 text-xs rounded-lg border border-white/20 text-gray-300 hover:text-white">
                  {t.activo ? 'Ocultar' : 'Mostrar'}
                </button>
              )}
              {t.ocupadas > 0 && <span className="text-xs text-gray-400">{t.ocupadas} vendidas o reservadas.</span>}
            </div>
          </div>
        )
      })}

      <button type="button" onClick={() => onChange([...tipos, tipoVacio()])}
        className="w-full py-3 min-h-12 flex items-center justify-center gap-1.5 text-sm text-gray-300 hover:text-white border border-dashed border-white/20 rounded-xl">
        <Plus size={16} /> Agregar etapa o pack
      </button>
      {tipos.length > 0 && (
        <p className="text-xs text-gray-400">
          El cupo se cuenta en entradas (un pack x3 usa 3). Cuando se completa,
          el tipo se muestra agotado solo. La capacidad máxima del evento sigue
          valiendo para todos los tipos juntos.
        </p>
      )}
    </div>
  )
}
