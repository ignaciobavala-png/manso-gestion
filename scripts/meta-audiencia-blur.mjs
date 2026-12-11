#!/usr/bin/env node
// Sube el público de Manso a Meta Ads como audiencias personalizadas para la promo de BLUR.
//
//   node scripts/meta-audiencia-blur.mjs --dry        → solo cuenta, no sube nada
//   node scripts/meta-audiencia-blur.mjs              → crea y llena las dos audiencias
//   node scripts/meta-audiencia-blur.mjs --lookalike  → además crea una similar 1% Argentina
//
// Crea dos audiencias en la cuenta publicitaria:
//   1. "Manso — sin entrada BLUR": todos los mails de los eventos que no tienen entrada
//      de BLUR (incluye a los que se registraron y no pagaron). Es la que se segmenta.
//   2. "BLUR — compradores (excluir)": los que ya tienen entrada. Va en Excluir.
//
// Los mails salen de Supabase normalizados y hasheados (SHA-256): a Meta nunca le llega
// un mail en claro. El token, la clave de Supabase y la cuenta se pegan cuando el script
// los pide (no quedan en el historial de la terminal), o se pasan por variables de entorno:
// META_TOKEN, META_AD_ACCOUNT, SUPABASE_SERVICE_ROLE_KEY.

import { createHash } from 'node:crypto'
import readline from 'node:readline'
import { createClient } from '@supabase/supabase-js'

const API = `https://graph.facebook.com/${process.env.META_API_VERSION || 'v24.0'}`
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://oefbhdulibjduwqwaxoj.supabase.co'
const DRY = process.argv.includes('--dry')
const LOOKALIKE = process.argv.includes('--lookalike')
const LOTE = 10000 // máximo de Meta por llamada

try { process.loadEnvFile('.env.local') } catch { /* sin .env.local: se pide lo que falte */ }

function preguntar(texto, oculto = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (oculto) rl._writeToOutput = (s) => { if (s.includes(texto)) rl.output.write(texto) }
    rl.question(texto, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); resolve(r.trim()) })
  })
}

const normalizar = (m) => (m ?? '').trim().toLowerCase()
const esMail = (m) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)
const sha256 = (s) => createHash('sha256').update(s).digest('hex')

// --- 1. Mails desde Supabase ---------------------------------------------------------
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || await preguntar('Service role key de Supabase (Gestión): ', true)
const sb = createClient(SUPABASE_URL, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

const { data: blur, error: errBlur } = await sb.from('events').select('id').eq('slug', 'blur').single()
if (errBlur) throw new Error(`No encontré el evento BLUR: ${errBlur.message}`)

// Paginado: Supabase corta en 1000 filas sin avisar.
const filas = []
for (let desde = 0; ; desde += 1000) {
  const { data, error } = await sb
    .from('ticket_registrations')
    .select('email, event_id, is_banned, payment_provider, payment_verified')
    .order('id')
    .range(desde, desde + 999)
  if (error) throw new Error(`Supabase: ${error.message}`)
  filas.push(...data)
  if (data.length < 1000) break
}

// Misma regla que public.entrada_vendida: MP y la web cuentan solo si se acreditó el pago.
const vendida = (r) => !r.is_banned &&
  ((r.payment_provider !== 'mercadopago' && r.payment_provider !== 'web') || r.payment_verified)

const compradores = new Set()
const bloqueados = new Set()
const todos = new Set()
for (const r of filas) {
  const m = normalizar(r.email)
  if (!esMail(m)) continue
  todos.add(m)
  if (r.is_banned) bloqueados.add(m)
  if (r.event_id === blur.id && vendida(r)) compradores.add(m)
}
const objetivo = [...todos].filter((m) => !compradores.has(m) && !bloqueados.has(m))

console.log(`\nFilas leídas:            ${filas.length}`)
console.log(`Mails únicos válidos:    ${todos.size}`)
console.log(`Con entrada de BLUR:     ${compradores.size}  → audiencia de exclusión`)
console.log(`Bloqueados (afuera):     ${bloqueados.size}`)
console.log(`Sin entrada de BLUR:     ${objetivo.length}  → audiencia a segmentar\n`)

if (DRY) { console.log('--dry: no se subió nada.'); process.exit(0) }

// --csv: arma los archivos para subirlos a mano en el Administrador de anuncios
// (Lista de clientes). Mails ya hasheados con SHA-256, que Meta acepta tal cual.
if (process.argv.includes('--csv')) {
  const { writeFileSync } = await import('node:fs')
  const { homedir } = await import('node:os')
  const dir = `${homedir()}/Escritorio`
  const csv = (mails) => 'email\n' + mails.map(sha256).join('\n') + '\n'
  writeFileSync(`${dir}/blur-meta-sin-entrada.csv`, csv(objetivo))
  writeFileSync(`${dir}/blur-meta-compradores-excluir.csv`, csv([...compradores]))
  console.log(`✓ ${dir}/blur-meta-sin-entrada.csv  (${objetivo.length} personas → segmentar)`)
  console.log(`✓ ${dir}/blur-meta-compradores-excluir.csv  (${compradores.size} personas → excluir)`)
  process.exit(0)
}

// --- 2. Meta -------------------------------------------------------------------------
const token = process.env.META_TOKEN || await preguntar('Token de Meta: ', true)
const cuenta = (process.env.META_AD_ACCOUNT || await preguntar('ID de la cuenta publicitaria (act_… o solo el número): ')).replace(/^act_/, '')

async function graph(ruta, campos) {
  const body = new URLSearchParams({ access_token: token })
  for (const [k, v] of Object.entries(campos)) body.set(k, typeof v === 'string' ? v : JSON.stringify(v))
  const res = await fetch(`${API}/${ruta}`, { method: 'POST', body })
  const json = await res.json()
  if (json.error) {
    const e = json.error
    let pista = ''
    if (/terms|tos/i.test(e.message ?? '') || e.code === 2663)
      pista = `\n  → Hay que aceptar los términos de audiencias personalizadas: https://business.facebook.com/ads/manage/customaudiences/tos.php?act=${cuenta}`
    if (e.code === 190) pista = '\n  → El token venció o es inválido: pedile uno nuevo a Fran.'
    if (e.code === 200 || e.code === 10) pista = '\n  → Al token le falta el permiso ads_management o acceso a esta cuenta.'
    throw new Error(`Meta (${e.code}${e.error_subcode ? '/' + e.error_subcode : ''}): ${e.error_user_msg || e.message}${pista}`)
  }
  return json
}

async function crearYLlenar(nombre, descripcion, mails) {
  const { id } = await graph(`act_${cuenta}/customaudiences`, {
    name: nombre,
    description: descripcion,
    subtype: 'CUSTOM',
    customer_file_source: 'USER_PROVIDED_ONLY',
  })
  const hashes = mails.map(sha256)
  const sesion = Date.now()
  let recibidos = 0
  for (let i = 0, n = 1; i < hashes.length; i += LOTE, n++) {
    const r = await graph(`${id}/users`, {
      payload: { schema: 'EMAIL_SHA256', data: hashes.slice(i, i + LOTE) },
      session: { session_id: sesion, batch_seq: n, last_batch_flag: i + LOTE >= hashes.length, estimated_num_total: hashes.length },
    })
    recibidos += r.num_received ?? 0
  }
  console.log(`✓ ${nombre}\n  id ${id} · ${recibidos} mails recibidos`)
  return id
}

const objetivoId = await crearYLlenar(
  'Manso — sin entrada BLUR (dic 2026)',
  'Público de eventos de Manso sin entrada de BLUR. Desde Gestión, mails hasheados.',
  objetivo,
)
await crearYLlenar(
  'BLUR — compradores (excluir)',
  'Ya tienen entrada de BLUR. Usar en Excluir.',
  [...compradores],
)

if (LOOKALIKE) {
  try {
    const { id } = await graph(`act_${cuenta}/customaudiences`, {
      name: 'Manso — similar 1% AR',
      subtype: 'LOOKALIKE',
      origin_audience_id: objetivoId,
      lookalike_spec: { ratio: 0.01, country: 'AR' },
    })
    console.log(`✓ Manso — similar 1% AR\n  id ${id}`)
  } catch (e) {
    console.log(`✗ La similar no se pudo crear todavía (${e.message}).\n  Meta tarda en cruzar los mails: probá desde el Administrador de anuncios en un rato.`)
  }
}

console.log('\nListo. Meta tarda entre 30 min y unas horas en mostrar cuántos encontró de cada audiencia.')
