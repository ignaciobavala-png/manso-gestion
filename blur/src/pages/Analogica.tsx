import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import camara from '../assets/camara.webp'
import { Mock, Pagina, Rotulo, Titulo } from '../components/Mock'
import { Textura } from '../components/Textura'
import { ElegirPelicula } from '../components/analogica/Cartucho'
import { Contador } from '../components/analogica/Contador'
import { Rueda } from '../components/analogica/Rueda'
import { Sobre } from '../components/analogica/Sobre'
import { Tira } from '../components/analogica/Tira'
import { FOTOS_POR_PERSONA } from '../lib/mock'
import { FILTROS, aplicarFiltro, colorLatente, filtroPorId, marcoNegativo } from '../lib/filtros'
import {
  ContactoInvalido,
  RolloCompleto,
  RolloNoActivado,
  CamaraCerrada,
  SUBIDA_REAL,
  activarRollo,
  dejarContacto,
  estadoRollo,
  numeroRollo,
  subirFoto,
  type EstadoActivacion,
} from '../lib/fotos'
import { clic, vibrar } from '../lib/sonido'
import { useBlur } from '../lib/store'
import { useFestival } from '../lib/festival'
import { antesDelFestival, inicioDelFestival } from '../lib/lanchas'

/** Lado largo máximo de la foto guardada: alcanza para pantalla y pesa poco. */
const LADO_MAX = 1600
/** El visor es 3:4 vertical y la foto se recorta igual, para que salga lo que se vio. */
const RATIO = 3 / 4
/** Tope del bucket: 3 MB. Con margen. */
const PESO_MAX = 2.8 * 1024 * 1024

/** Deja pintar el frame actual (flash, contador) antes de un trabajo pesado en el hilo principal. */
const pintar = () => new Promise<void>((ok) => requestAnimationFrame(() => setTimeout(ok, 0)))

async function aJpeg(c: HTMLCanvasElement): Promise<Blob | null> {
  // El grano pesa mucho: si se pasa del tope del bucket, se baja la calidad.
  for (const q of [0.82, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q))
    if (!blob || blob.size <= PESO_MAX) return blob
  }
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.45))
}

export default function Analogica() {
  const { fotosSacadas, pelicula, rolloActivado, exigeActivar, marcarActivado, rolloDesde, reiniciarRollo } = useBlur()
  // null = todavía no se sabe si hay que activar el rollo con una entrada.
  const [hayQueActivar, setHayQueActivar] = useState<boolean | null>(rolloActivado ? false : null)

  useEffect(() => {
    if (rolloActivado || hayQueActivar !== null) return
    let vivo = true
    void estadoRollo().then((e) => {
      if (!vivo) return
      if (e.activado) marcarActivado()
      setHayQueActivar(e.requiere && !e.activado)
    })
    return () => {
      vivo = false
    }
  }, [rolloActivado, hayQueActivar, marcarActivado])

  // Antes del día del festival la cámara está cerrada para todos. La fecha es la
  // del festival (panel de manso-club). Si no se pudo leer, no se bloquea: el
  // día del festival, con mala señal, la cámara tiene que andar igual.
  const festival = useFestival()
  const fecha = !festival.cargando && festival.error === null ? (festival.data.config?.fecha ?? null) : null
  // Un rollo empezado antes del día del festival fue de prueba: el día del
  // festival este teléfono arranca con el rollo entero.
  const inicio = inicioDelFestival(fecha)
  const rolloViejo = inicio !== null && Date.now() >= inicio && (fotosSacadas > 0 || pelicula !== null) && (rolloDesde ?? 0) < inicio
  useEffect(() => {
    if (rolloViejo) reiniciarRollo()
  }, [rolloViejo, reiniciarRollo])

  if (festival.cargando || rolloViejo) {
    return (
      <Pagina>
        <Rotulo>Analógica</Rotulo>
        <p role="status" className="mt-6 text-sm text-apagado">
          Un momento…
        </p>
      </Pagina>
    )
  }
  if (antesDelFestival(fecha)) return <Cerrada />

  if (fotosSacadas >= FOTOS_POR_PERSONA) return <Entrega />
  if (!rolloActivado && (exigeActivar || hayQueActivar)) return <Activar />
  if (!rolloActivado && hayQueActivar === null) {
    return (
      <Pagina>
        <Rotulo>Rollo</Rotulo>
        <p role="status" className="mt-6 text-sm text-apagado">
          Un momento…
        </p>
      </Pagina>
    )
  }
  // Rollos empezados antes de que existiera la elección de película siguen su curso.
  if (pelicula === null && fotosSacadas === 0) return <Cargar />
  return <Camara />
}

/** Antes del día del festival: la cámara se ve, pero no se usa. */
function Cerrada() {
  return (
    <div className="textura">
      <Textura tipo="pasto" suave />
      <Pagina>
        <Rotulo>Analógica</Rotulo>
        <Titulo className="mt-5">Se habilita el día del festival</Titulo>
        <img src={camara} alt="" className="mx-auto mt-8 w-[min(70vw,18rem)] opacity-60 grayscale-[40%]" />
        <p className="mt-8 max-w-[34ch] text-[15px] leading-snug">
          Ese día elegís tu película y tenés un rollo de {FOTOS_POR_PERSONA} fotos para sacar en el festival. Después, las
          revelamos.
        </p>
        <Link to="/lineup" className="mt-6 inline-flex items-center gap-2 font-mono text-[13px] font-bold uppercase tracking-[0.12em] text-acento">
          Mientras, mirá el line up <span aria-hidden className="chevron" />
        </Link>
      </Pagina>
    </div>
  )
}

const MENSAJE_ACTIVACION: Record<Exclude<EstadoActivacion, 'activado'>, string> = {
  codigo_invalido: 'Ese código no es válido. Son 10 letras y números, abajo del QR de tu entrada.',
  no_encontrada: 'No encontramos una entrada con ese código. Revisalo y probá de nuevo.',
  ambiguo: 'Ese código coincide con más de una entrada. Usá el link personal de tu entrada.',
  anulada: 'Esta entrada fue anulada.',
  sin_pago: 'Esta entrada todavía no tiene el pago confirmado.',
  sin_ingreso:
    'Tu cámara se activa cuando tu entrada pasa por la puerta del festival. Probá de nuevo después de entrar.',
  entrada_ya_activada: 'Esta entrada ya activó su cámara en otro teléfono.',
  dispositivo_con_otra_entrada: 'Este teléfono ya tiene el rollo de otra entrada.',
  demasiados_intentos: 'Probaste muchas veces. Esperá unos minutos y volvé a intentar.',
}

/**
 * 0 · Activar el rollo. Cada persona activa el suyo con el código de SU entrada
 * (los 10 caracteres abajo del QR) o con el link personal que trae el código
 * adentro (#e=...). No se pide el mail: con un mail se compran varias entradas.
 * Solo funciona si esa entrada ya pasó por la puerta, y un teléfono toma un solo rollo.
 */
function Activar() {
  const marcarActivado = useBlur((s) => s.marcarActivado)
  const [codigo, setCodigo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const delLink = useRef(false)

  const probar = useCallback(
    async (valor: string) => {
      setError('')
      setEnviando(true)
      try {
        const estado = await activarRollo(valor)
        if (estado === 'activado') marcarActivado()
        else setError(MENSAJE_ACTIVACION[estado])
      } catch {
        setError('No pudimos conectar. Revisá la señal y probá de nuevo.')
      }
      setEnviando(false)
    },
    [marcarActivado],
  )

  // Link personal: el código viaja en el fragmento (#e=...), que no llega a ningún servidor.
  useEffect(() => {
    if (delLink.current) return
    const e = new URLSearchParams(window.location.hash.slice(1)).get('e')
    if (!e) return
    delLink.current = true
    history.replaceState(null, '', window.location.pathname + window.location.search)
    void probar(e)
  }, [probar])

  return (
    <Pagina>
      <Rotulo>Rollo</Rotulo>
      <Titulo className="mt-5">Activá tu cámara</Titulo>
      <p className="mt-6 max-w-[30ch] text-sm">
        Cada entrada tiene su rollo de {FOTOS_POR_PERSONA} fotos. Poné el código que está abajo del QR de tu entrada.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void probar(codigo)
        }}
        className="mt-6"
      >
        <label htmlFor="codigo-entrada" className="sr-only">
          Código de tu entrada
        </label>
        <input
          id="codigo-entrada"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          placeholder="Código de tu entrada"
          className="w-full border-2 border-texto bg-transparent px-3 py-3 font-mono text-sm uppercase placeholder:normal-case placeholder:text-apagado"
        />
        <button className="btn mt-3" disabled={enviando}>
          {enviando ? 'Activando…' : 'Activar mi cámara'}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-4 max-w-[34ch] text-sm text-acento">
          {error}
        </p>
      )}
      <p className="mt-6 max-w-[34ch] text-xs text-apagado">
        Se activa cuando tu entrada ya pasó por la puerta del festival. Si venís con las entradas de tus amigos, cada
        uno activa la suya con su código.
      </p>
    </Pagina>
  )
}

function AvisoMock() {
  return SUBIDA_REAL ? null : (
    <div className="mt-3">
      <Mock>Las fotos no se suben a ningún lado</Mock>
    </div>
  )
}

/** 1 · Portada (la cámara sobre los trazos del festival) y después elegir la película para cargar el rollo. */
function Cargar() {
  const cargarPelicula = useBlur((s) => s.cargarPelicula)
  const [paso, setPaso] = useState<'portada' | 'elegir'>('portada')

  if (paso === 'portada') {
    return (
      <section className="tema-verde textura flex min-h-[calc(100svh-6.5rem)] flex-col justify-between overflow-hidden pb-10 pt-10">
        <Textura tipo="pasto" suave />
        <div className="relative px-4">
          <Rotulo>Rollo</Rotulo>
          <Titulo className="mt-4">Analógica</Titulo>
        </div>

        <div className="relative mx-auto my-6 w-full max-w-sm px-6">
          <img
            src={camara}
            alt="La cámara descartable de BLUR, vista desde atrás"
            width={676}
            height={482}
            className="acerca block w-full -rotate-3"
            style={{ filter: 'drop-shadow(0 20px 24px rgb(0 0 0 / 0.45))' }}
          />
        </div>

        <div className="entra relative px-4" style={{ animationDelay: '600ms' }}>
          <p className="max-w-[28ch] text-sm text-apagado">
            {FOTOS_POR_PERSONA} fotos para todo el festival. Sin vista previa, sin borrar.
          </p>
          <div className="mt-5 flex items-center gap-6">
            <button className="btn" onClick={() => setPaso('elegir')}>
              Cargar rollo
            </button>
            <Link to="/analogica/revelado" className="enlace">
              Revelado
            </Link>
          </div>
          <AvisoMock />
        </div>
      </section>
    )
  }

  return (
    <Pagina>
      <Rotulo>Rollo</Rotulo>
      <Titulo className="mt-5">Analógica</Titulo>
      <AvisoMock />
      <p className="mt-6 max-w-[28ch] text-sm text-apagado">
        {FOTOS_POR_PERSONA} fotos para todo el festival. Sin vista previa, sin borrar. Una película, y un solo cambio.
      </p>
      <div className="mt-1">
        <ElegirPelicula inicial={FILTROS[0].id} boton="Cargar rollo" onConfirmar={cargarPelicula} />
      </div>
    </Pagina>
  )
}

/** 2 · La cámara. */
function Camara() {
  const { fotosSacadas, fotoSacada, rolloLleno, pedirActivacion, pelicula, cambiarPelicula, cambioUsado, tira } = useBlur()
  const filtro = filtroPorId(pelicula ?? FILTROS[0].id)
  const restantes = FOTOS_POR_PERSONA - fotosSacadas

  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [lista, setLista] = useState(false)
  const [frente, setFrente] = useState(false)
  const [armado, setArmado] = useState(false)
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [flash, setFlash] = useState(false)
  const [cambiando, setCambiando] = useState(false)

  const apagar = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    setLista(false)
  }, [])

  // Al salir de la pantalla (o al gastar la última foto) la cámara se apaga sola.
  useEffect(() => apagar, [apagar])

  const prender = async (deFrente = frente) => {
    setAviso('')
    apagar()
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: deFrente ? 'user' : 'environment', width: { ideal: 1600 } },
        audio: false,
      })
      if (video.current) video.current.srcObject = stream.current
      setLista(true)
    } catch {
      setAviso('No pudimos abrir el visor. Revisá el permiso de la cámara en el navegador.')
    }
  }

  const girar = () => {
    const nuevo = !frente
    setFrente(nuevo)
    if (lista) void prender(nuevo)
  }

  const disparar = async () => {
    const v = video.current
    if (!v || !armado || enviando || !v.videoWidth) return
    setAviso('')
    setEnviando(true)
    setArmado(false)
    clic()
    vibrar(25)
    setFlash(true)
    setTimeout(() => setFlash(false), 140)
    await pintar()

    // Recorte 3:4 centrado: lo mismo que mostraba el visor.
    const vw = v.videoWidth
    const vh = v.videoHeight
    let sw = vw
    let sh = vh
    let sx = 0
    let sy = 0
    if (vw / vh > RATIO) {
      sw = vh * RATIO
      sx = (vw - sw) / 2
    } else {
      sh = vw / RATIO
      sy = (vh - sh) / 2
    }
    const escala = Math.min(1, LADO_MAX / Math.max(sw, sh))
    const c = document.createElement('canvas')
    c.width = Math.round(sw * escala)
    c.height = Math.round(sh * escala)
    c.getContext('2d')!.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height)
    aplicarFiltro(c, filtro, new Date())
    const latente = colorLatente(c)
    const blob = await aJpeg(marcoNegativo(c, filtro, fotosSacadas + 1))

    if (blob) {
      try {
        await subirFoto(blob, filtro.id)
        fotoSacada({ f: filtro.id, c: latente })
      } catch (e) {
        // Si no se pudo enviar, la foto no se gasta: queda armada para volver a disparar.
        if (e instanceof RolloCompleto) rolloLleno()
        else if (e instanceof RolloNoActivado) pedirActivacion()
        else if (e instanceof CamaraCerrada) {
          setArmado(true)
          setAviso('La cámara se habilita el día del festival.')
        } else {
          setArmado(true)
          setAviso('No se pudo enviar la foto. Revisá la conexión y probá de nuevo.')
        }
      }
    } else {
      setArmado(true)
      setAviso('No se pudo procesar la foto. Probá de nuevo.')
    }
    setEnviando(false)
  }

  const pista = !lista
    ? 'Abrí el visor para empezar'
    : enviando
      ? 'Guardando…'
      : armado
        ? 'Lista. Apuntá y disparás, sin ver el resultado'
        : 'Arrastrá la rueda para armar la próxima foto'

  return (
    <Pagina className="pt-5">
      <div
        className="entra bg-[#f65200] p-5 text-[#003009]"
        style={{ borderRadius: 28, boxShadow: '0 10px 0 rgba(0,0,0,0.4)' }}
      >
        <div className="entra flex items-end justify-between" style={{ animationDelay: '120ms' }}>
          <Contador valor={restantes} tam={34} />
          <p className="pb-1 font-mono text-[11px] font-bold uppercase tracking-[0.22em]">Analógica</p>
        </div>

        {/* El ancho sale del alto disponible para que la cámara entre sin scroll. */}
        <div
          className="entra mx-auto mt-5"
          style={{ width: 'min(100%, calc(52svh * 0.75))', animationDelay: '200ms' }}
        >
          <div
            className={`relative aspect-[3/4] overflow-hidden bg-[#0b0b0b] ${flash ? 'obturar' : ''}`}
            style={{ border: '3px solid #003009', borderRadius: 6 }}
          >
            <video
              ref={video}
              autoPlay
              playsInline
              muted
              style={{ filter: filtro.css, transform: frente ? 'scaleX(-1)' : undefined }}
              className={`h-full w-full object-cover ${lista ? 'iris' : 'opacity-0'}`}
            />
            {/* Viñeta del visor: solo una pista, la foto real se procesa al disparar. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${filtro.vineta}) 100%)` }}
            />
            {/* Marcas de encuadre en las cuatro esquinas. */}
            {['left-3 top-3 border-l-2 border-t-2', 'right-3 top-3 border-r-2 border-t-2', 'bottom-3 left-3 border-b-2 border-l-2', 'bottom-3 right-3 border-b-2 border-r-2'].map(
              (c) => (
                <span key={c} aria-hidden className={`pointer-events-none absolute h-5 w-5 border-[#fffcdc] ${c}`} />
              ),
            )}
            {flash && <div aria-hidden className="absolute inset-0 bg-[#fffcdc]" />}
            {!lista && (
              <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                <button onClick={() => void prender()} className="btn">
                  Abrir visor
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="entra mt-5" style={{ animationDelay: '280ms' }}>
          <Rueda armado={armado} bloqueada={!lista || enviando} onArmar={() => setArmado(true)} />
        </div>

        <div className="entra mt-6 grid grid-cols-3 items-center" style={{ animationDelay: '360ms' }}>
          <button
            onClick={() => setCambiando(true)}
            disabled={cambioUsado}
            className="justify-self-start py-3 text-left font-mono text-[11px] font-bold uppercase leading-snug tracking-[0.12em] disabled:opacity-60"
          >
            {filtro.nombre}
            <span className="block font-normal">{cambioUsado ? 'película fija' : 'cambiar · 1'}</span>
          </button>
          <div className="relative h-[84px] w-[84px] justify-self-center">
            {armado && !enviando && <span aria-hidden className="anillo absolute inset-0 rounded-full" />}
            <button
              onClick={() => void disparar()}
              disabled={!armado || !lista || enviando}
              aria-label="Sacar foto"
              className="relative h-full w-full rounded-full border-[5px] border-[#fffcdc] bg-[#111] transition-[transform,opacity] duration-150 active:scale-95 disabled:opacity-40"
              style={{ boxShadow: '0 4px 0 rgba(0,0,0,0.45)' }}
            />
          </div>
          <button
            onClick={girar}
            className="justify-self-end py-3 font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
          >
            Girar
          </button>
        </div>
      </div>

      <p
        key={pista}
        role="status"
        className="entra mt-8 text-center font-mono text-[11px] uppercase tracking-[0.18em] text-apagado"
      >
        {pista}
      </p>
      {aviso && <p className="mt-3 text-center text-sm text-acento">{aviso}</p>}

      <div className="entra mt-10" style={{ animationDelay: '440ms' }}>
        <Tira frames={tira} sacadas={fotosSacadas} />
      </div>
      <div className="mt-6 flex flex-col items-center gap-3">
        <Link to="/analogica/revelado" className="enlace">
          Revelado
        </Link>
        <AvisoMock />
      </div>

      {cambiando && (
        <div className="tema-verde fixed inset-0 z-50 overflow-y-auto">
          <Pagina>
            <Rotulo>Cambiar película</Rotulo>
            <p className="mt-4 text-sm text-apagado">
              Es el único cambio del rollo. Las {fotosSacadas} fotos que ya sacaste quedan como están.
            </p>
            <div className="mt-2">
              <ElegirPelicula
                inicial={filtro.id}
                boton="Cargar esta"
                onConfirmar={(id) => {
                  if (id !== filtro.id) cambiarPelicula(id)
                  setCambiando(false)
                }}
                onCancelar={() => setCambiando(false)}
              />
            </div>
          </Pagina>
        </div>
      )}
    </Pagina>
  )
}

/** 3 · Rollo completo: sobre de entrega. */
function Entrega() {
  const { fotosSacadas, tira } = useBlur()
  return (
    <Pagina>
      <Rotulo>Rollo completo</Rotulo>
      <Titulo className="mt-5">Entregado</Titulo>
      <AvisoMock />
      <Sobre numero={numeroRollo()} />
      <p className="mt-10 text-sm text-apagado">
        Se acabó el rollo. Las {FOTOS_POR_PERSONA} fotos ya están con la organización, que las revisa y elige cuáles
        publicar. Gracias por mirar con nosotros.
      </p>
      <Link to="/analogica/revelado" className="enlace mt-6">
        Ver el revelado
      </Link>
      <ContactoRollo />
      <div className="mt-6">
        <Tira frames={tira} sacadas={Math.min(fotosSacadas, FOTOS_POR_PERSONA)} />
      </div>
    </Pagina>
  )
}

/**
 * Al entregar el rollo la persona puede dejar su mail para recibir sus fotos.
 * Es opcional y se dice: sin mail, después del festival las encuentra en
 * Revelado desde el mismo teléfono. El mail no se guarda en el teléfono (solo
 * la marca de que ya lo dejó) y lo único que lo usa es la organización.
 */
function ContactoRollo() {
  const { contactoDejado, marcarContacto } = useBlur()
  const [mail, setMail] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  if (contactoDejado) {
    return (
      <p role="status" className="entra mt-10 border-t border-linea pt-6 font-mono text-[11px] uppercase tracking-[0.14em] text-apagado">
        Anotado. Te mandamos tus fotos cuando estén reveladas.
      </p>
    )
  }

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      await dejarContacto(mail)
      marcarContacto()
    } catch (err) {
      setError(err instanceof ContactoInvalido ? 'Ese mail no parece válido.' : 'No pudimos guardarlo. Probá de nuevo.')
    }
    setEnviando(false)
  }

  return (
    <form onSubmit={(e) => void enviar(e)} className="entra mt-10 border-t border-linea pt-6" style={{ animationDelay: '1700ms' }}>
      <p className="rotulo">Tus fotos</p>
      <p className="mt-4 max-w-[30ch] text-sm">¿Querés que te las mandemos cuando estén reveladas?</p>
      <label htmlFor="mail-rollo" className="sr-only">
        Tu mail
      </label>
      <input
        id="mail-rollo"
        type="email"
        required
        autoComplete="email"
        inputMode="email"
        value={mail}
        onChange={(e) => setMail(e.target.value)}
        placeholder="tu@mail.com"
        className="mt-4 w-full border-2 border-texto bg-transparent px-3 py-3 font-mono text-sm placeholder:text-apagado"
      />
      <button className="btn mt-3" disabled={enviando}>
        {enviando ? 'Guardando…' : 'Dejar mi mail'}
      </button>
      <p className="mt-3 max-w-[34ch] text-xs text-apagado">
        Lo usamos solo para mandarte las fotos de tu rollo. Es opcional: si no lo dejás, después del festival las
        encontrás en Revelado, desde este mismo teléfono.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-acento">
          {error}
        </p>
      )}
    </form>
  )
}
