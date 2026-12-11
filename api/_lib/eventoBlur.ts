/**
 * Qué evento es de BLUR: el que tiene "BLUR" en el nombre, en cualquier lugar.
 * No alcanza con que empiece así: "FREE BLUR" (los frees de artistas) y
 * "ANDES X BLUR FESTIVAL" también son de BLUR y quedaban afuera de la lista de
 * Invitados, del mail con la marca BLUR y de la activación en la app.
 *
 * Mismo criterio en src/lib/marcaEntrada.ts y en la función
 * blur_activar_rollo (migración 062). Cambiarlos juntos.
 */
export const ILIKE_EVENTO_BLUR = '%BLUR%'

export const esEventoBlur = (nombreEvento: string | null | undefined): boolean =>
  /blur/i.test(nombreEvento ?? '')
