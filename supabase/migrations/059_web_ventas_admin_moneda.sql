-- ============================================================
-- web_ventas_admin informa la moneda de cada entrada (058): una pagada desde
-- el exterior tiene el precio en USD/EUR y la web de Manso Club la mostraba
-- como pesos. Agregar una columna de salida obliga a DROP + CREATE (CREATE OR
-- REPLACE no cambia el RETURNS TABLE). Mismo cuerpo que la 044 + r.moneda.
-- ============================================================

BEGIN;

DROP FUNCTION IF EXISTS public.web_ventas_admin(UUID[]);

CREATE FUNCTION public.web_ventas_admin(p_event_ids UUID[])
RETURNS TABLE(
  registro_id uuid, event_id uuid, evento text, order_ref text, nombre text,
  email text, phone text, origen text, payment_provider text,
  payment_verified boolean, vendida boolean, reservada boolean,
  rechazada boolean, tipo text, precio numeric, tiene_comprobante boolean,
  registered_at timestamptz, paid_at timestamptz, mp_expires_at timestamptz,
  qr_mail_enviado_at timestamptz, used_at timestamptz, moneda text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT r.id, r.event_id, e.name, r.order_ref, r.name, r.email, r.phone,
         r.origen, r.payment_provider, COALESCE(r.payment_verified, false),
         public.entrada_vendida(r.is_banned, r.payment_provider, r.payment_verified),
         public.entrada_reservada(r.is_banned, r.payment_provider, r.payment_verified, r.mp_expires_at),
         COALESCE(r.is_banned, false),
         r.ticket_type_nombre, r.price_per_ticket,
         (r.receipt_url IS NOT NULL),
         r.registered_at, r.paid_at, r.mp_expires_at,
         r.qr_mail_enviado_at, r.used_at, r.moneda
  FROM public.ticket_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE r.event_id = ANY (p_event_ids)
  ORDER BY r.registered_at DESC
  LIMIT 2000;
$function$;

REVOKE ALL ON FUNCTION public.web_ventas_admin(UUID[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.web_ventas_admin(UUID[]) TO service_role;

COMMIT;
