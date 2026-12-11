import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Comanda } from '../lib/comandas'

/**
 * Corregir número (el del talonario) y nombre de una comanda ya cargada
 * (blur_comanda_editar, migración 061). Lo pedido no se toca: para eso se
 * anula y se carga de nuevo.
 */

const ERRORES: Record<string, string> = {
  numero_invalido: 'El número tiene que ser entre 1 y 999999.',
  numero_repetido: 'Ese número ya lo tiene otra comanda que no se entregó. Revisá el talonario.',
}

export default function EditarComanda({
  c, onCerrar, onGuardada,
}: {
  c: Comanda
  onCerrar: () => void
  onGuardada: (texto: string) => void
}) {
  const [numero, setNumero] = useState(String(c.numero))
  const [nombre, setNombre] = useState(c.nombre ?? '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onCerrar])

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!numero) {
      setError('Poné el número del talonario.')
      return
    }
    setGuardando(true)
    setError('')
    const { data, error: err } = await supabase.rpc('blur_comanda_editar', {
      p_id: c.id,
      p_numero: Number(numero),
      p_nombre: nombre.trim() || null,
    })
    setGuardando(false)
    if (err || data !== true) {
      const clave = err && Object.keys(ERRORES).find((k) => err.message.includes(k))
      setError(clave ? ERRORES[clave] : 'No se pudo guardar. Revisá la señal y probá de nuevo.')
      return
    }
    onGuardada(`Comanda #${numero} guardada`)
  }

  // Portal al body por la misma razón que NuevaComanda: la barra de abajo lo tapaba.
  return createPortal(
    <div className="panel-blur fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4" role="dialog" aria-modal="true" aria-label={`Editar comanda #${c.numero}`} onClick={onCerrar}>
      <form onSubmit={guardar} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm border-2 border-white/20 bg-[#00260a] p-5">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-2xl font-black tracking-tight text-white">Editar #{c.numero}</p>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="flex h-10 w-10 items-center justify-center border-2 border-white/30 text-white">
            <X size={20} aria-hidden />
          </button>
        </div>
        <label className="mb-1 block font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-white/60" htmlFor="ec-numero">N° del talonario</label>
        <input
          id="ec-numero"
          value={numero}
          onChange={(e) => setNumero(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoFocus
          className="mb-4 h-14 w-full border-2 border-white/30 bg-transparent px-3 font-mono text-3xl font-bold text-white outline-none focus:border-white/70"
        />
        <label className="mb-1 block font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-white/60" htmlFor="ec-nombre">Nombre o seña para llamar</label>
        <input
          id="ec-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value.slice(0, 40))}
          className="h-12 w-full border-2 border-white/30 bg-transparent px-3 text-[16px] text-white outline-none focus:border-white/70"
        />
        {error && <p role="alert" className="mt-3 bg-red-900/60 px-3 py-2 text-sm text-red-100">{error}</p>}
        <button type="submit" disabled={guardando} className="mt-5 min-h-14 w-full bg-[#f65200] text-lg font-bold uppercase text-black disabled:opacity-40">
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
    </div>,
    document.body,
  )
}
