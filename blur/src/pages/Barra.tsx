import { useEffect, useState } from 'react'
import { IconoProducto } from '../components/barra/IconoProducto'
import { Mock, Pagina, Rotulo, Titulo } from '../components/Mock'
import { Textura } from '../components/Textura'
import { useCarta } from '../lib/carta'
import { type Producto } from '../lib/mock'
import { pesos } from '../lib/store'
import '../barra.css'

/**
 * La carta de la Barra: qué hay y cuánto sale. Solo para mirar: los pedidos se
 * hacen en persona, en la barra (las comandas son un sistema interno entre
 * barra y cocina, en Gestión). La carta se carga en /admin/blur/barra.
 */

function Tarjeta({ p }: { p: Producto }) {
  return (
    <li className={`flex flex-col p-3 text-[#1a1a1a] ${p.vacante ? 'border-2 border-dashed border-[#1a1a1a]/40 opacity-70' : 'border-2 border-[#1a1a1a] bg-[#fffcdc]'}`}>
      <IconoProducto producto={p} className="h-14 w-14" />
      <p className="mt-3 text-[17px] font-bold leading-tight tracking-tight">{p.nombre}</p>
      {p.etiqueta && <p className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#f65200]">{p.etiqueta}</p>}
      {p.descripcion && <p className="mt-1 text-[13px] leading-snug text-[#1a1a1a]/70">{p.descripcion}</p>}
      {p.precio !== undefined && <p className="mt-auto pt-2 font-mono text-sm font-bold">{pesos(p.precio)}</p>}
    </li>
  )
}

export default function Barra() {
  const [cat, setCat] = useState<'Todo' | Producto['categoria']>('Todo')

  const productos = useCarta((s) => s.productos)
  const cargada = useCarta((s) => s.cargada)
  const errorCarta = useCarta((s) => s.error)
  const cargarCarta = useCarta((s) => s.cargar)
  useEffect(() => {
    void cargarCarta()
  }, [cargarCarta])
  const estadoCarta = !cargada ? 'Cargando la carta…' : errorCarta ? 'No se pudo cargar la carta' : productos.length === 0 ? 'La carta todavía está vacía' : null

  const categorias = ['Todo', ...new Set(productos.map((p) => p.categoria))] as const
  const visibles = productos.filter((p) => cat === 'Todo' || p.categoria === cat)

  return (
    <div className="textura barra">
      <Textura tipo="pasto" suave />
      <Pagina>
        <Rotulo>Carta</Rotulo>
        <Titulo className="mt-5">Barra</Titulo>
        <p className="mt-3 font-mono text-[12px] font-bold uppercase tracking-[0.15em]">Pedí y pagá en la barra</p>
        {estadoCarta && <div className="mt-3"><Mock>{estadoCarta}</Mock></div>}

        {cargada && productos.length > 0 && (
          <section className="mt-6">
            {/* Categorías fijas debajo de la barra de arriba (h-14): la carta se recorre sin perderlas. */}
            <div role="tablist" aria-label="Categorías" className="sticky top-14 z-30 -mx-4 flex gap-2 overflow-x-auto bg-fondo px-4 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categorias.map((c) => (
                <button
                  key={c}
                  role="tab"
                  aria-selected={cat === c}
                  onClick={() => setCat(c)}
                  className={`shrink-0 border-2 border-[#1a1a1a] px-4 py-2.5 font-mono text-[12px] font-bold uppercase tracking-[0.06em] ${
                    cat === c ? 'bg-[#1a1a1a] text-[#fffcdc]' : 'text-[#1a1a1a]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            {categorias.slice(1).filter((c) => cat === 'Todo' || c === cat).map((c) => (
              <div key={c} className="mt-4">
                {cat === 'Todo' && <h3 className="mb-2 border-b-2 border-[#1a1a1a] pb-1 font-mono text-[12px] font-bold uppercase tracking-[0.2em] text-[#1a1a1a]">{c}</h3>}
                <ul className="grid grid-cols-2 gap-3">
                  {visibles.filter((p) => p.categoria === c).map((p) => <Tarjeta key={p.id} p={p} />)}
                </ul>
              </div>
            ))}
          </section>
        )}
      </Pagina>
    </div>
  )
}
