/* Service worker de BLUR (scope /blur/).

   No cachea nada todavía. Existe para dos cosas:
   - Que BLUR sea su propia app instalable, aparte de Manso.
   - Que en manso-gestion.vercel.app las páginas de /blur/ las atienda este
     worker y no el de Manso (scope /), que con mala señal servía la app de
     Manso en lugar de BLUR.
   Sin handler de fetch: todo va directo a la red. */

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
