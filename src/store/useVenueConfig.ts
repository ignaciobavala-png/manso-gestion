import { create } from 'zustand'
import { supabase } from '../lib/supabase'
import { normalizarLanding, type CoworkLanding } from '../lib/coworkLanding'
import { guardarFondoCache, leerFondoCache } from '../lib/fondoCache'

/**
 * venue_config vivo y compartido.
 *
 * Antes cada componente que necesitaba una perilla hacía su propia consulta y
 * se quedaba con esa foto para siempre: prender una sección guardaba bien en
 * la base, pero la navegación seguía mostrando lo de antes hasta recargar, y
 * parecía que el toggle no hacía nada.
 *
 * Ahora hay una sola consulta y un solo canal de realtime para toda la app:
 * cualquier cambio en venue_config —desde esta pestaña o desde el celular de
 * otra persona— repinta todo lo que dependa de él.
 */

/**
 * Cuánto se ve una sección:
 *   oculto   en ningún lado
 *   interno  en el panel, y su página pública sólo para quien tenga sesión
 *   publico  para todos
 *
 * Es una escalera, no dos perillas sueltas: así no existe el estado inválido
 * "público pero sin panel". Barra nunca llega a 'publico': no tiene página.
 */
export type Visibilidad = 'oculto' | 'interno' | 'publico'

export interface VenueConfigState {
  cargado: boolean
  barra: Visibilidad
  cineclub: Visibilidad
  cowork: Visibilidad
  /** Tab "Público" del panel. Sólo oculto / interno. */
  publico: Visibilidad
  /** null = usar la foto por defecto que viene con la app. */
  fondoUrl: string | null
  coworkLanding: CoworkLanding
  /** Dónde es Manso. '' = sin cargar: las entradas no muestran lugar. */
  direccion: string
  cargar: () => Promise<void>
}

function aVisibilidad(valor: unknown, fallback: Visibilidad = 'oculto'): Visibilidad {
  return valor === 'oculto' || valor === 'interno' || valor === 'publico' ? valor : fallback
}

export const useVenueConfig = create<VenueConfigState>(set => ({
  cargado: false,
  barra: 'oculto',
  cineclub: 'oculto',
  cowork: 'oculto',
  publico: 'oculto',
  // Arranca con la última foto conocida en vez de null: así el primer
  // render ya la tiene y no hay un momento sin fondo esperando a Supabase.
  fondoUrl: leerFondoCache(),
  coworkLanding: normalizarLanding(null),
  direccion: '',

  cargar: async () => {
    const COLS = 'barra_visibilidad, cineclub_visibilidad, cowork_visibilidad, background_url, cowork_landing, direccion'
    // publico_visibilidad es de la migración 051. Si todavía no está aplicada
    // la consulta entera falla: se reintenta sin ella para que las demás
    // secciones no se apaguen por una columna que falta. Sacar cuando la 051
    // esté en producción.
    // Se reintenta SOLO si el error es "columna inexistente" (42703): antes se
    // reintentaba ante cualquier falla, y con la base caída eso duplicaba la
    // carga de cada visitante justo cuando menos aguantaba.
    let { data, error } = await supabase.from('venue_config').select(`${COLS}, publico_visibilidad`).eq('id', 1).single()
    if (error?.code === '42703') {
      ;({ data, error } = await supabase.from('venue_config').select(COLS).eq('id', 1).single())
    }
    // Falla de red/base: no pisar lo que ya había con valores por defecto
    // (eso apagaba todas las secciones). Se queda con lo último conocido.
    if (error && useVenueConfig.getState().cargado) return

    const fondoUrl = data?.background_url ?? null
    guardarFondoCache(fondoUrl)

    set({
      cargado: true,
      barra: aVisibilidad(data?.barra_visibilidad),
      cineclub: aVisibilidad(data?.cineclub_visibilidad),
      cowork: aVisibilidad(data?.cowork_visibilidad),
      publico: aVisibilidad((data as { publico_visibilidad?: unknown } | null)?.publico_visibilidad),
      fondoUrl,
      coworkLanding: normalizarLanding(data?.cowork_landing),
      direccion: data?.direccion ?? '',
    })
  },
}))

// Módulo, no componente: la carga y la suscripción pasan una sola vez por
// pestaña, aunque haya diez componentes leyendo la configuración.
let enVuelo: Promise<void> | null = null
let suscripto = false

export function sincronizarVenueConfig({ enVivo = false }: { enVivo?: boolean } = {}) {
  // Una sola carga por pestaña: los cambios posteriores llegan por realtime
  // (panel). Antes cada montaje de un componente volvía a consultar.
  if (!enVuelo && !useVenueConfig.getState().cargado) {
    enVuelo = useVenueConfig.getState().cargar().finally(() => { enVuelo = null })
  }

  // El canal en vivo es para el panel (prender una sección y verla al toque).
  // Un comprador en la página pública no lo necesita, y abrirle un websocket
  // a cada uno multiplicaba las conexiones en una venta grande.
  if (!suscripto && enVivo) {
    suscripto = true
    supabase
      .channel('venue_config_cambios')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'venue_config' },
        () => { useVenueConfig.getState().cargar() }
      )
      .subscribe()
  }
}
