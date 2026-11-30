import { useSyncExternalStore } from 'react'

/**
 * Instalar BLUR como app propia en el teléfono (icono en la pantalla de inicio).
 *
 * - Android / Chrome: avisa con `beforeinstallprompt`, una sola vez y temprano.
 *   Por eso este módulo se importa en main.tsx y escucha desde el arranque.
 * - iPhone: no hay evento; se instala a mano (Compartir → Agregar a inicio) y
 *   la app muestra los pasos.
 * - Navegadores de adentro de Instagram, Facebook o TikTok: no dejan instalar.
 *   Hay que abrir el link en Safari o Chrome, y la app lo dice.
 *
 * Es independiente de la instalación de Manso: otro manifiesto, otro scope (/blur/).
 */

interface EventoInstalar extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let evento: EventoInstalar | null = null
let instalada = false
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((fn) => fn())

const enModoApp = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    evento = e as EventoInstalar
    avisar()
  })
  window.addEventListener('appinstalled', () => {
    evento = null
    instalada = true
    avisar()
  })
}

export type Plataforma = 'app' | 'android' | 'iphone' | 'adentro' | 'otra'

const ua = () => navigator.userAgent
const esIphone = () => /iPhone|iPad|iPod/.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
/** Navegador metido adentro de otra app: ahí no se puede instalar. */
const esAdentro = () => /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Line\//i.test(ua())

export interface EstadoInstalar {
  plataforma: Plataforma
  /** Android ofreció la instalación: un toque abre el diálogo del sistema. */
  directo: boolean
  /** Ya está abierta como app o se acaba de instalar. */
  lista: boolean
  /** Nombre de la app que tiene adentro el navegador, para el cartel. */
  appAnfitriona: string | null
}

function leer(): EstadoInstalar {
  const lista = instalada || enModoApp()
  const adentro = esAdentro()
  const plataforma: Plataforma = lista ? 'app' : adentro ? 'adentro' : esIphone() ? 'iphone' : /Android/i.test(ua()) ? 'android' : 'otra'
  const appAnfitriona = !adentro ? null : /Instagram/i.test(ua()) ? 'Instagram' : /TikTok|musical_ly/i.test(ua()) ? 'TikTok' : /Line\//.test(ua()) ? 'LINE' : 'Facebook'
  // Adentro de Instagram & cía. no se ofrece el botón directo aunque el navegador lo deje: lo instalado ahí no queda bien.
  return { plataforma, directo: evento !== null && !lista && !adentro, lista, appAnfitriona }
}

// useSyncExternalStore pide la misma referencia mientras nada cambie.
let foto = typeof window !== 'undefined' ? leer() : null
const suscribir = (fn: () => void) => {
  const tocar = () => {
    foto = leer()
    fn()
  }
  oyentes.add(tocar)
  return () => {
    oyentes.delete(tocar)
  }
}

export function useInstalar(): EstadoInstalar {
  return useSyncExternalStore(suscribir, () => foto as EstadoInstalar)
}

/** Abre el diálogo de Android. Devuelve false si no hay (iPhone, ya usado): mostrar los pasos. */
export async function instalarDirecto(): Promise<boolean> {
  if (!evento) return false
  const e = evento
  evento = null
  avisar()
  await e.prompt()
  await e.userChoice
  return true
}

/** El link para compartir: el dominio propio de BLUR, directo a la pantalla de instalar. */
export const LINK_INSTALAR = 'https://blur.mansoclub.com.ar/instalar'
