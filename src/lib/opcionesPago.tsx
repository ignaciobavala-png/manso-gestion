import { ArrowLeftRight, Layers, Wallet } from 'lucide-react'
import type { Opcion } from '../components/formEvento'

/** Medios de pago de un evento, como tarjetas para OpcionTarjetas. */

export type PaymentMode = 'transferencia' | 'mercadopago' | 'ambos'

export const OPCIONES_PAGO: Opcion<PaymentMode>[] = [
  { valor: 'transferencia', icono: <ArrowLeftRight size={18} />, titulo: 'Transferencia', ayuda: 'Suben el comprobante y lo verificás a mano.' },
  { valor: 'mercadopago', icono: <Wallet size={18} />, titulo: 'Mercado Pago', ayuda: 'Se verifica sola al acreditarse.' },
  { valor: 'ambos', icono: <Layers size={18} />, titulo: 'Ambos', ayuda: 'El asistente elige cómo pagar.' },
]
