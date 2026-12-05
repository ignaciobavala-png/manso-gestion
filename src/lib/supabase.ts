import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl || '', supabaseAnonKey || '')

/**
 * Cliente sin sesión, para las lecturas públicas por token (/mi-entrada#t=…).
 * El de arriba, antes de cada consulta, revisa y renueva la sesión guardada:
 * en un teléfono con la sesión del staff abierta en otra pestaña esa espera
 * podía no terminar nunca, y el link del mail quedaba en negro. Las lecturas
 * por token no necesitan sesión (son de anon).
 */
export const supabasePublico = createClient(supabaseUrl || '', supabaseAnonKey || '', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'sb-publico' },
})

// Database types based on our schema
export interface Database {
  public: {
    Tables: {
      products: {
        Row: {
          id: string
          name: string
          stock: number
          price: number
          category: 'bebida' | 'comida' | 'otro'
          subcategory: string | null
          sort_order: number
          visible_en_carta: boolean | null
          container_product_id: string | null
          units_per_container: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          stock?: number
          price: number
          category: 'bebida' | 'comida' | 'otro'
          subcategory?: string | null
          sort_order?: number
          visible_en_carta?: boolean | null
          container_product_id?: string | null
          units_per_container?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          stock?: number
          price?: number
          category?: 'bebida' | 'comida' | 'otro'
          subcategory?: string | null
          sort_order?: number
          visible_en_carta?: boolean | null
          container_product_id?: string | null
          units_per_container?: number | null
          created_at?: string
          updated_at?: string
        }
      }
      guests: {
        Row: {
          id: string
          name: string
          type: 'invitado' | 'regular'
          event_id?: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          type: 'invitado' | 'regular'
          event_id?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          type?: 'invitado' | 'regular'
          event_id?: string
          created_at?: string
          updated_at?: string
        }
      }
      sales: {
        Row: {
          id: string
          product_id: string
          product_name: string
          quantity: number
          total: number
          payment_method: 'efectivo' | 'tarjeta' | 'transferencia'
          event_id?: string
          created_at: string
        }
        Insert: {
          id?: string
          product_id: string
          product_name: string
          quantity: number
          total: number
          payment_method: 'efectivo' | 'tarjeta' | 'transferencia'
          event_id?: string
          created_at?: string
        }
        Update: {
          id?: string
          product_id?: string
          product_name?: string
          quantity?: number
          total?: number
          payment_method?: 'efectivo' | 'tarjeta' | 'transferencia'
          event_id?: string
          created_at?: string
        }
      }
      ticket_sales: {
        Row: {
          id: string
          guest_id?: string
          guest_name: string
          type: 'regular' | 'invitado'
          price: number
          event_id?: string
          created_at: string
        }
        Insert: {
          id?: string
          guest_id?: string
          guest_name: string
          type: 'regular' | 'invitado'
          price: number
          event_id?: string
          created_at?: string
        }
        Update: {
          id?: string
          guest_id?: string
          guest_name?: string
          type?: 'regular' | 'invitado'
          price?: number
          event_id?: string
          created_at?: string
        }
      }
      events: {
        Row: {
          id: string
          name: string
          description?: string
          regular_ticket_price: number
          invited_ticket_price: number
          is_active: boolean
          is_paid: boolean
          registrations_open: boolean
          max_capacity: number | null
          start_date?: string
          end_date?: string
          flyer_url?: string | null
          background_url?: string | null
          direccion?: string | null
          ticket_alias_pago?: string | null
          ticket_cbu_pago?: string | null
          slug?: string | null
          is_private: boolean
          private_token: string
          one_ticket_per_email: boolean
          require_instagram: boolean
          require_phone: boolean
          accepts_wildcard_qr: boolean
          cowork_day: boolean
          payment_mode: 'transferencia' | 'mercadopago' | 'ambos'
          mp_surcharge_pct: number
          exterior_habilitado: boolean
          exterior_datos_usd: string | null
          exterior_datos_eur: string | null
          precio_usd: number | null
          precio_eur: number | null
          closed_at?: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          description?: string
          regular_ticket_price?: number
          invited_ticket_price?: number
          is_active?: boolean
          is_paid?: boolean
          registrations_open?: boolean
          max_capacity?: number | null
          start_date?: string
          end_date?: string
          flyer_url?: string | null
          background_url?: string | null
          direccion?: string | null
          ticket_alias_pago?: string | null
          ticket_cbu_pago?: string | null
          slug?: string | null
          is_private?: boolean
          private_token?: string
          one_ticket_per_email?: boolean
          require_instagram?: boolean
          require_phone?: boolean
          accepts_wildcard_qr?: boolean
          cowork_day?: boolean
          payment_mode?: 'transferencia' | 'mercadopago' | 'ambos'
          mp_surcharge_pct?: number
          exterior_habilitado?: boolean
          exterior_datos_usd?: string | null
          exterior_datos_eur?: string | null
          precio_usd?: number | null
          precio_eur?: number | null
          closed_at?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          description?: string
          regular_ticket_price?: number
          invited_ticket_price?: number
          is_active?: boolean
          is_paid?: boolean
          registrations_open?: boolean
          max_capacity?: number | null
          start_date?: string
          end_date?: string
          flyer_url?: string | null
          background_url?: string | null
          direccion?: string | null
          ticket_alias_pago?: string | null
          ticket_cbu_pago?: string | null
          slug?: string | null
          is_private?: boolean
          private_token?: string
          one_ticket_per_email?: boolean
          require_instagram?: boolean
          require_phone?: boolean
          accepts_wildcard_qr?: boolean
          cowork_day?: boolean
          payment_mode?: 'transferencia' | 'mercadopago' | 'ambos'
          mp_surcharge_pct?: number
          exterior_habilitado?: boolean
          exterior_datos_usd?: string | null
          exterior_datos_eur?: string | null
          precio_usd?: number | null
          precio_eur?: number | null
          closed_at?: string
          created_at?: string
          updated_at?: string
        }
      }
      ticket_registrations: {
        Row: {
          id: string
          event_id: string
          name: string
          email: string
          token: string
          receipt_url?: string | null
          payment_verified: boolean
          registered_at: string
          used_at?: string | null
          instagram?: string | null
          phone?: string | null
          payment_provider?: 'transferencia' | 'mercadopago' | null
          mp_external_reference?: string | null
          mp_preference_id?: string | null
          mp_payment_id?: string | null
          mp_status?: string | null
          mp_fee_amount?: number | null
          mp_net_amount?: number | null
          mp_expires_at?: string | null
          paid_at?: string | null
          is_banned?: boolean
          recordatorio_enviado_at?: string | null
        }
        Insert: {
          id?: string
          event_id: string
          name: string
          email: string
          token: string
          receipt_url?: string | null
          payment_verified?: boolean
          registered_at?: string
          used_at?: string
          instagram?: string | null
          phone?: string | null
          payment_provider?: 'transferencia' | 'mercadopago' | null
          mp_external_reference?: string | null
          mp_preference_id?: string | null
          mp_payment_id?: string | null
          mp_status?: string | null
          mp_fee_amount?: number | null
          mp_net_amount?: number | null
          mp_expires_at?: string | null
          paid_at?: string | null
          is_banned?: boolean
          recordatorio_enviado_at?: string | null
        }
        Update: {
          id?: string
          event_id?: string
          name?: string
          email?: string
          token?: string
          receipt_url?: string | null
          payment_verified?: boolean
          registered_at?: string
          used_at?: string
          instagram?: string | null
          phone?: string | null
          payment_provider?: 'transferencia' | 'mercadopago' | null
          mp_external_reference?: string | null
          mp_preference_id?: string | null
          mp_payment_id?: string | null
          mp_status?: string | null
          mp_fee_amount?: number | null
          mp_net_amount?: number | null
          mp_expires_at?: string | null
          paid_at?: string | null
          is_banned?: boolean
          recordatorio_enviado_at?: string | null
        }
      }
      wildcard_qr_redemptions: {
        Row: {
          id: string
          ticket_registration_id: string
          event_id: string
          used_at: string
        }
        Insert: {
          id?: string
          ticket_registration_id: string
          event_id: string
          used_at?: string
        }
        Update: {
          id?: string
          ticket_registration_id?: string
          event_id?: string
          used_at?: string
        }
      }
      cineclub_polls: {
        Row: {
          id: string
          status: 'voting' | 'closed'
          closes_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          status?: 'voting' | 'closed'
          closes_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          status?: 'voting' | 'closed'
          closes_at?: string | null
        }
      }
      cineclub_movies: {
        Row: {
          id: string
          poll_id: string
          title: string
          synopsis: string
          flyer_url: string | null
          sort_order: number
          created_at: string
        }
        Insert: {
          id?: string
          poll_id: string
          title: string
          synopsis?: string
          flyer_url?: string | null
          sort_order?: number
          created_at?: string
        }
        Update: {
          id?: string
          poll_id?: string
          title?: string
          synopsis?: string
          flyer_url?: string | null
          sort_order?: number
        }
      }
      cineclub_votes: {
        Row: {
          id: string
          poll_id: string
          movie_id: string
          voter_fingerprint: string
          created_at: string
        }
        Insert: {
          id?: string
          poll_id: string
          movie_id: string
          voter_fingerprint: string
          created_at?: string
        }
        Update: never
      }
      venue_config: {
        Row: {
          id: number
          alias_pago: string | null
          cbu_pago: string | null
          carta_activa: boolean | null
          cineclub_activo: boolean | null
          cowork_activo: boolean | null
          barra_activa: boolean | null
          background_url: string | null
          direccion: string
          barra_visibilidad: string | null
          cineclub_visibilidad: string | null
          cowork_visibilidad: string | null
          cowork_landing: unknown
          current_event_id: string | null
        }
        Update: {
          alias_pago?: string | null
          cbu_pago?: string | null
          carta_activa?: boolean | null
          cineclub_activo?: boolean | null
          cowork_activo?: boolean | null
          barra_activa?: boolean | null
          background_url?: string | null
          direccion?: string
          barra_visibilidad?: string | null
          cineclub_visibilidad?: string | null
          cowork_visibilidad?: string | null
          cowork_landing?: unknown
          current_event_id?: string | null
        }
      }
    }
    Views: {
      // Contadores por evento con la definición canónica de "vendida"
      // (migración 020). Es la fuente de los números del panel: contar filas
      // crudas hacía que una entrada rechazada siguiera sumando.
      event_ticket_counts: {
        Row: {
          event_id: string
          vendidas: number
          reservadas: number
          rechazadas: number
          mp_sin_pagar: number
          total: number
        }
      }
      active_event: {
        Row: {
          id: string
          name: string
          description?: string
          regular_ticket_price: number
          invited_ticket_price: number
          is_active: boolean
          start_date?: string
          end_date?: string
          created_at: string
          updated_at: string
        }
      }
    }
    Functions: {
      get_current_balance: {
        Args: {
          p_event_id?: string
        }
        Returns: number
      }
      get_sales_by_payment_method: {
        Args: {
          p_event_id?: string
        }
        Returns: Array<{
          payment_method: 'efectivo' | 'tarjeta' | 'transferencia'
          total_amount: number
          transaction_count: number
        }>
      }
    }
  }
}
