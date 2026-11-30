import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { FOTOS_POR_PERSONA } from './mock'

/**
 * Un fotograma ya expuesto. No guarda la foto (nadie la ve): solo con qué película
 * se sacó y dos colores promedio (arriba / abajo) para pintar la imagen latente
 * en la tira de negativos.
 */
export interface Frame {
  f: string
  c: [string, string]
}

interface State {
  fotosSacadas: number
  /** Película cargada en el rollo; null = todavía no eligió. */
  pelicula: string | null
  /** El rollo permite cambiar la película una sola vez. */
  cambioUsado: boolean
  tira: Frame[]
  /** Ya dejó su mail al entregar el rollo (el mail en sí no se guarda en el teléfono). */
  contactoDejado: boolean
  marcarContacto: () => void
  /** El rollo de este teléfono ya se activó con una entrada que pasó por la puerta. */
  rolloActivado: boolean
  /** El servidor rechazó una foto por rollo sin activar: hay que mostrar la activación. No se guarda. */
  exigeActivar: boolean
  marcarActivado: () => void
  pedirActivacion: () => void
  /** Cuándo se empezó el rollo de este teléfono (ms). Un rollo de antes del festival fue de prueba. */
  rolloDesde: number | null
  /** Rollo nuevo: borra lo que este teléfono sabe de su rollo (fotos, película, activación). */
  reiniciarRollo: () => void
  cargarPelicula: (id: string) => void
  cambiarPelicula: (id: string) => void
  fotoSacada: (frame: Frame) => void
  rolloLleno: () => void
}

export const useBlur = create<State>()(
  persist(
    (set) => ({
      fotosSacadas: 0,
      pelicula: null,
      cambioUsado: false,
      tira: [],
      contactoDejado: false,
      marcarContacto: () => set({ contactoDejado: true }),
      rolloActivado: false,
      exigeActivar: false,
      marcarActivado: () => set({ rolloActivado: true, exigeActivar: false }),
      pedirActivacion: () => set({ rolloActivado: false, exigeActivar: true }),
      rolloDesde: null,
      reiniciarRollo: () =>
        set({ fotosSacadas: 0, pelicula: null, cambioUsado: false, tira: [], contactoDejado: false, rolloActivado: false, exigeActivar: false, rolloDesde: null }),
      cargarPelicula: (id) => set((s) => ({ pelicula: id, rolloDesde: s.rolloDesde ?? Date.now() })),
      cambiarPelicula: (id) => set((s) => (s.cambioUsado ? s : { pelicula: id, cambioUsado: true })),
      fotoSacada: (frame) =>
        set((s) => ({ fotosSacadas: s.fotosSacadas + 1, tira: [...s.tira, frame], rolloDesde: s.rolloDesde ?? Date.now() })),
      rolloLleno: () => set({ fotosSacadas: FOTOS_POR_PERSONA }),
    }),
    {
      name: 'blur-app',
      // Solo datos de la persona.
      partialize: (s) => ({
        fotosSacadas: s.fotosSacadas,
        pelicula: s.pelicula,
        cambioUsado: s.cambioUsado,
        tira: s.tira,
        contactoDejado: s.contactoDejado,
        rolloActivado: s.rolloActivado,
        rolloDesde: s.rolloDesde,
      }),
    },
  ),
)

export const pesos = (n: number) => '$' + n.toLocaleString('es-AR')
