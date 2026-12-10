-- ============================================================
-- Manso Gestión — Migración 060: transferencia sin verificar = sin QR
-- ============================================================
-- Bug (10/12): con transferencia, el comprador subía cualquier imagen como
-- comprobante y /mi-entrada le mostraba el QR como válido al instante. El
-- mail salía recién al verificar, pero la app ya se lo había dado: el token
-- volvía en la respuesta de api/registro-entrada.ts y get_tickets_por_token
-- lo marcaba 'valida', porque entrada_vendida cuenta la transferencia como
-- vendida desde que se registra.
--
-- entrada_vendida NO cambia: sigue siendo la regla de cupo y de contadores
-- (una transferencia con comprobante ocupa lugar mientras se revisa). Lo que
-- se agrega es otra pregunta, más estricta: ¿esta entrada da QR?
--
--   evento gratis        → sí (no hay pago que verificar)
--   evento pago          → sólo con payment_verified, sea cual sea el medio
--
-- Espejo en TS: daQr (api/_lib/mailEntradas.ts) y src/lib/entradas.ts.
-- Aditiva: se puede aplicar antes o después del deploy.
-- ============================================================

CREATE OR REPLACE FUNCTION public.entrada_con_qr(
  p_evento_pago     BOOLEAN,
  p_payment_verified BOOLEAN
) RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT COALESCE(p_evento_pago, false) = false
      OR COALESCE(p_payment_verified, false);
$function$;

-- 'pendiente' ahora también para la transferencia sin verificar de un evento
-- pago. /mi-entrada y la cuenta de BLUR esconden el QR en ese estado, así que
-- las que ya quedaron guardadas en algún teléfono dejan de verse válidas en
-- cuanto la pantalla consulta el estado.
CREATE OR REPLACE FUNCTION public.get_tickets_por_token(p_tokens TEXT[])
RETURNS TABLE (
  token              TEXT,
  name               TEXT,
  event_id           UUID,
  ticket_type_nombre TEXT,
  pack_pos           SMALLINT,
  pack_size          SMALLINT,
  estado             TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT r.token,
         r.name,
         r.event_id,
         r.ticket_type_nombre,
         r.pack_pos,
         r.pack_size,
         CASE
           WHEN r.is_banned THEN 'anulada'
           WHEN NOT public.entrada_vendida(r.is_banned, r.payment_provider, r.payment_verified) THEN 'pendiente'
           WHEN r.used_at IS NOT NULL THEN 'usada'
           WHEN NOT public.entrada_con_qr(e.is_paid, r.payment_verified) THEN 'pendiente'
           ELSE 'valida'
         END
  FROM public.ticket_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE r.token = ANY ((p_tokens)[1:50]);
$function$;

REVOKE ALL ON FUNCTION public.get_tickets_por_token(TEXT[]) FROM public;
GRANT EXECUTE ON FUNCTION public.get_tickets_por_token(TEXT[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.entrada_con_qr(BOOLEAN, BOOLEAN) TO anon, authenticated, service_role;

-- ============================================================
-- Verificación
-- ============================================================
SELECT 'anon ejecuta get_tickets_por_token' AS item,
       has_function_privilege('anon', 'public.get_tickets_por_token(text[])', 'EXECUTE') AS ok
UNION ALL
SELECT 'anon ejecuta entrada_con_qr',
       has_function_privilege('anon', 'public.entrada_con_qr(boolean,boolean)', 'EXECUTE')
UNION ALL
SELECT 'evento pago sin verificar no da QR', NOT public.entrada_con_qr(true, false)
UNION ALL
SELECT 'evento gratis da QR', public.entrada_con_qr(false, false);
