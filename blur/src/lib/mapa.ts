/**
 * Mapa del predio: la versión final del equipo de diseño («mapa general»), una vista aérea
 * con los lugares rotulados. La imagen es la franja del mapa del póster (`public/mapa/predio.webp`,
 * 1280 × 880); los rótulos ya vienen dibujados en ella, así que acá solo se guarda DÓNDE está cada
 * uno para poder tocarlo: centro (x, y) y ancho de la caja, en píxeles de la imagen.
 *
 * Para cambiar el mapa: reemplazar el webp y, si cambian de lugar los rótulos, ajustar estas cifras.
 * MapaIsla no sabe cómo es el predio.
 */

export const MAPA_W = 1280
export const MAPA_H = 880
export const MAPA_SRC = 'mapa/predio.webp'

export type TipoPunto = 'escenario' | 'zona' | 'charlas' | 'barra' | 'bano' | 'muelle'

/** El diseño pinta en amarillo los escenarios y en blanco el resto. */
export const TIPOS_PUNTO: { id: TipoPunto; nombre: string }[] = [
  { id: 'escenario', nombre: 'Escenario' },
  { id: 'zona', nombre: 'Zona' },
  { id: 'charlas', nombre: 'Panel de charlas' },
  { id: 'barra', nombre: 'Barra' },
  { id: 'bano', nombre: 'Baños' },
  { id: 'muelle', nombre: 'Muelle' },
]

export interface Punto {
  id: string
  tipo: TipoPunto
  nombre: string
  /** Centro del rótulo en la imagen. */
  x: number
  y: number
  /** Ancho del rótulo en la imagen; el alto es parejo. */
  w: number
  info?: string
}

/** Muelle por el que se llega: desde ahí sale la ruta de "Ir acá". (A confirmar con Ana.) */
export const ID_LLEGADA = 'm1'

/** Ancho de un rótulo de n letras: el diseño usa una monoespaciada de unos 15,5 px por letra. */
const ancho = (n: number) => Math.round(n * 15.5 + 14)

// Nombres como en el diseño. Coordenadas medidas sobre la imagen recortada.
const L: [string, TipoPunto, string, number, number, number, string?][] = [
  ['sv', 'escenario', 'Sound & Vision', 767, 441, 14],
  ['eden', 'escenario', 'El Edén', 1202, 441, 8, 'Pista principal · cabina con neón · sistema Funktion-One · unas 650 personas'],
  ['micro', 'escenario', 'Microdancing', 421, 547, 12],
  ['inst', 'zona', 'Instalación artística', 511, 707, 21],
  ['playa', 'zona', 'Playa', 690, 645, 5],
  ['carpa', 'zona', 'Carpa Beduina', 844, 289, 13],
  ['domo', 'zona', 'Domo', 1022, 369, 4],
  ['panel', 'charlas', 'Panel de charlas', 512, 218, 16],
  ['barra1', 'barra', 'Barra 1', 639, 351, 7],
  ['barra2', 'barra', 'Barra 2', 1087, 227, 7],
  ['banos', 'bano', 'Baños', 857, 58, 5],
  ['m1', 'muelle', 'Muelle 1', 306, 351, 8],
  ['m2', 'muelle', 'Muelle 2', 1099, 796, 8],
]

export const PUNTOS: Punto[] = L.map(([id, tipo, nombre, x, y, letras, info]) => ({
  id, tipo, nombre, x, y, w: ancho(letras), ...(info ? { info } : {}),
}))
