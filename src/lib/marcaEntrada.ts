import QRCode from 'qrcode'
import { fechaEntrada } from './entradasStorage'

/**
 * Marca con la que se viste una entrada (la tarjeta en pantalla, la imagen
 * que se descarga y el mail). Los eventos BLUR son otra marca: llevan el logo
 * y los colores de BLUR, no los de Manso.
 *
 * BLUR se reconoce porque el evento tiene "BLUR" en el nombre, en cualquier
 * lugar: "BLUR", "BLUR + LANCHA", pero también "FREE BLUR" y
 * "ANDES X BLUR FESTIVAL". El mismo criterio está en api/_lib/eventoBlur.ts
 * (que lo usan el mail y la activación en la app) y en la función
 * blur_activar_rollo: cambiarlos juntos.
 */
export type Marca = 'manso' | 'blur'

/** Para `.ilike('name', …)`: los eventos de BLUR. */
export const ILIKE_EVENTO_BLUR = '%BLUR%'

export const esEventoBlur = (nombreEvento: string | null | undefined): boolean =>
  /blur/i.test(nombreEvento ?? '')

export const marcaDeEvento = (nombreEvento: string | null | undefined): Marca =>
  esEventoBlur(nombreEvento) ? 'blur' : 'manso'

/** La app de BLUR ("Mi cuenta" en /cuenta#t=…). Mismo valor que api/_lib/mailEntradas.ts. */
export const URL_APP_BLUR = 'https://blur.mansoclub.com.ar'

/** Colores de BLUR (los mismos de .panel-blur en index.css). */
export const BLUR = {
  verde: '#003009',
  verdeClaro: '#0a3d16',
  crema: '#fffcdc',
  naranja: '#f65200',
  gris: '#b9c4a6',
  logo: '/marcas/blur-logo.svg',
}

function cargarImagen(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

interface DatosTarjeta {
  token: string
  name: string
  eventName?: string | null
  eventStart?: string | null
  /** Línea chica arriba del nombre del evento. Default "Entrada digital". */
  etiqueta?: string
}

/** PNG de la entrada (400×520), listo para descargar. */
export async function tarjetaEntradaPng(d: DatosTarjeta): Promise<Blob> {
  const marca = marcaDeEvento(d.eventName)
  const blur = marca === 'blur'
  const card = document.createElement('canvas')
  card.width = 400
  card.height = 520
  const ctx = card.getContext('2d')!
  const mono = 'ui-monospace, SFMono-Regular, Menlo, monospace'
  const sans = 'system-ui, sans-serif'

  const fondo = blur ? BLUR.verde : '#0a0a0a'
  const acento = blur ? BLUR.naranja : '#065f46'
  const texto = blur ? BLUR.crema : '#ffffff'
  const gris = blur ? BLUR.gris : '#6b7280'

  ctx.fillStyle = fondo
  ctx.fillRect(0, 0, 400, 520)
  ctx.fillStyle = acento
  ctx.fillRect(0, 0, 400, blur ? 8 : 5)
  ctx.textAlign = 'center'

  if (blur) {
    try {
      const logo = await cargarImagen(BLUR.logo)
      const ancho = 170
      const alto = (logo.naturalHeight / logo.naturalWidth) * ancho || 29
      ctx.drawImage(logo, 200 - ancho / 2, 28, ancho, alto)
    } catch {
      ctx.fillStyle = texto
      ctx.font = `bold 30px ${mono}`
      ctx.fillText('BLUR', 200, 54)
    }
  } else {
    ctx.fillStyle = texto
    ctx.font = `bold 28px ${sans}`
    ctx.fillText('MANSO', 200, 52)
  }

  const etiqueta = d.etiqueta ?? 'Entrada digital'
  ctx.fillStyle = gris
  ctx.font = blur ? `bold 10px ${mono}` : `10px ${sans}`
  // letterSpacing no está en todos los navegadores: sin él, sale junto.
  const conEspaciado = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
  if (blur) conEspaciado.letterSpacing = '3px'
  ctx.fillText(etiqueta.toUpperCase(), 200, 76)
  if (blur) conEspaciado.letterSpacing = '0px'

  let y = 98
  if (d.eventName) {
    ctx.fillStyle = blur ? BLUR.naranja : '#34d399'
    ctx.font = blur ? `bold 13px ${mono}` : `13px ${sans}`
    ctx.fillText(blur ? d.eventName.toUpperCase() : d.eventName, 200, y)
    y += 20
  }
  if (d.eventStart) {
    ctx.fillStyle = blur ? BLUR.crema : '#d1d5db'
    ctx.font = `12px ${blur ? mono : sans}`
    ctx.fillText(fechaEntrada(d.eventStart), 200, y)
    y += 16
  }

  const qr = document.createElement('canvas')
  await QRCode.toCanvas(qr, `manso-ticket|${d.token}`, {
    width: 220,
    margin: 2,
    color: { dark: '#000000', light: '#ffffff' },
  })
  const qrY = Math.max(y, 116)
  if (blur) {
    // Marco crema de esquinas rectas, como el resto de BLUR.
    ctx.fillStyle = BLUR.crema
    ctx.fillRect(200 - 118, qrY - 8, 236, 236)
  }
  ctx.drawImage(qr, 200 - 110, qrY, 220, 220)

  const nombreY = qrY + 220 + 44
  ctx.fillStyle = texto
  ctx.font = blur ? `bold 18px ${mono}` : `bold 18px ${sans}`
  ctx.fillText(blur ? d.name.toUpperCase() : d.name, 200, nombreY)

  ctx.fillStyle = gris
  ctx.font = `11px ${blur ? mono : sans}`
  ctx.fillText('Guardá esta imagen. No necesitás internet en la puerta.', 200, nombreY + 26)

  ctx.fillStyle = acento
  ctx.fillRect(0, 520 - (blur ? 8 : 5), 400, blur ? 8 : 5)

  return new Promise((resolve, reject) => card.toBlob(b => (b ? resolve(b) : reject(new Error('sin imagen'))), 'image/png'))
}

export function descargarBlob(blob: Blob, nombreArchivo: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombreArchivo
  a.click()
  URL.revokeObjectURL(url)
}

export const slugArchivo = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
