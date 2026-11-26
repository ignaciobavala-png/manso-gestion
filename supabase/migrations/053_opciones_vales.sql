-- ============================================================
-- Manso Gestión — Migración 053: opciones de los vales
-- ============================================================
-- Un vale puede tener opciones para elegir: la comida de Pluma es uno de
-- cuatro platos y la bebida es gaseosa, vino o cerveza. Cada QR elige la suya
-- al sacar la entrada, así la entrada sirve también de pedido: la cocina
-- sabe cuántos de cada plato preparar y la barra ve qué entregar.
--
-- - event_ticket_types.opciones_vales: {"comida": ["Tacos…", …], "bebida": […]}.
--   Un vale sin opciones (o con lista vacía) funciona como hasta ahora.
-- - ticket_registrations.eleccion_vales: {"comida": "Tacos…", "bebida": "Vino"}.
--   Se guarda al registrar; la valida api/_lib/registro.ts contra las
--   opciones del tipo. Cambiar las opciones después no toca lo ya elegido.
--
-- Compatibilidad: todo arranca en '{}'. Nada cambia para eventos sin opciones.
-- ============================================================

ALTER TABLE public.event_ticket_types
  ADD COLUMN IF NOT EXISTS opciones_vales JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.ticket_registrations
  ADD COLUMN IF NOT EXISTS eleccion_vales JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ------------------------------------------------------------
-- vales_estado: suma la elección para que la barra vea qué entregar
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.vales_estado(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_r   public.ticket_registrations%ROWTYPE;
  v_ev  public.events%ROWTYPE;
BEGIN
  IF NOT (COALESCE(auth.jwt() ->> 'email', '') = ANY (ARRAY['control@manso.internal', 'empleado@manso.internal', 'owner@manso.internal'])) THEN
    RAISE EXCEPTION 'sin_permiso: sólo staff' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.ticket_registrations WHERE token = p_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'qr_inexistente: el QR no corresponde a ninguna entrada' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_ev FROM public.events WHERE id = v_r.event_id;

  RETURN jsonb_build_object(
    'registration_id', v_r.id,
    'nombre',          v_r.name,
    'tipo_nombre',     v_r.ticket_type_nombre,
    'pack_pos',        v_r.pack_pos,
    'pack_size',       v_r.pack_size,
    'event_id',        v_r.event_id,
    'evento',          v_ev.name,
    'used_at',         v_r.used_at,
    'vendida',         public.entrada_vendida(v_r.is_banned, v_r.payment_provider, v_r.payment_verified),
    'is_banned',       COALESCE(v_r.is_banned, false),
    'eleccion',        COALESCE(v_r.eleccion_vales, '{}'::jsonb),
    'vales', jsonb_build_object(
      'comida', jsonb_build_object('total', v_r.vales_comida,
        'usados', (SELECT COUNT(*) FROM public.vale_canjes c WHERE c.registration_id = v_r.id AND c.tipo = 'comida')),
      'bebida', jsonb_build_object('total', v_r.vales_bebida,
        'usados', (SELECT COUNT(*) FROM public.vale_canjes c WHERE c.registration_id = v_r.id AND c.tipo = 'bebida')),
      'trago',  jsonb_build_object('total', v_r.vales_trago,
        'usados', (SELECT COUNT(*) FROM public.vale_canjes c WHERE c.registration_id = v_r.id AND c.tipo = 'trago'))
    )
  );
END;
$function$;

-- ------------------------------------------------------------
-- Elección de cada QR para "Mi entrada". Función aparte y no una columna
-- más en vales_por_token: cambiarle el retorno obliga a borrarla y
-- recrearla, y la de la 052 sigue sirviendo tal cual.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.eleccion_por_token(p_tokens TEXT[])
RETURNS TABLE (token TEXT, eleccion JSONB)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT r.token, r.eleccion_vales
  FROM public.ticket_registrations r
  WHERE r.token = ANY ((p_tokens)[1:50])
    AND r.eleccion_vales <> '{}'::jsonb;
$function$;

REVOKE ALL ON FUNCTION public.eleccion_por_token(TEXT[]) FROM public;
GRANT EXECUTE ON FUNCTION public.eleccion_por_token(TEXT[]) TO anon, authenticated, service_role;

-- ------------------------------------------------------------
-- Pedidos del evento: cuántos de cada opción eligieron (sólo entradas
-- vendidas) y cuántos ya se entregaron. Es lo que mira la cocina.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.vales_pedidos(p_event_id UUID)
RETURNS TABLE (tipo TEXT, opcion TEXT, pedidos INTEGER, entregados INTEGER)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NOT (COALESCE(auth.jwt() ->> 'email', '') = ANY (ARRAY['control@manso.internal', 'empleado@manso.internal', 'owner@manso.internal'])) THEN
    RAISE EXCEPTION 'sin_permiso: sólo staff' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  WITH filas AS (
    SELECT r.id, e.key AS tipo, e.value AS opcion,
           CASE e.key WHEN 'comida' THEN r.vales_comida
                      WHEN 'bebida' THEN r.vales_bebida
                      ELSE r.vales_trago END AS total
    FROM public.ticket_registrations r
    CROSS JOIN LATERAL jsonb_each_text(COALESCE(r.eleccion_vales, '{}'::jsonb)) e
    WHERE r.event_id = p_event_id
      AND public.entrada_vendida(r.is_banned, r.payment_provider, r.payment_verified)
      AND e.key IN ('comida', 'bebida', 'trago')
  )
  SELECT f.tipo, f.opcion,
         SUM(f.total)::INTEGER,
         SUM((SELECT COUNT(*) FROM public.vale_canjes c WHERE c.registration_id = f.id AND c.tipo = f.tipo))::INTEGER
  FROM filas f
  GROUP BY f.tipo, f.opcion
  ORDER BY f.tipo, f.opcion;
END;
$function$;

REVOKE ALL ON FUNCTION public.vales_pedidos(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.vales_pedidos(UUID) TO authenticated;
