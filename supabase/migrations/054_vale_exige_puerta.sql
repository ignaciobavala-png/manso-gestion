-- ============================================================
-- Manso Gestión — Migración 054: el vale exige haber pasado por la puerta
-- ============================================================
-- El flujo es puerta -> barra. Hasta ahora canjear_vale no miraba used_at y
-- la barra sólo mostraba un aviso: con el QR de otro, o sin haber entrado,
-- se podía consumir igual. Ahora el servidor rechaza el canje si la entrada
-- no tiene ingreso registrado.
--
-- Sólo cambia canjear_vale. vales_estado ya devuelve used_at y la barra
-- muestra el cartel "no pasó por la puerta" (CanjeVales.tsx). Los permisos
-- (GRANT) de la 052 se conservan con CREATE OR REPLACE.
-- ============================================================

CREATE OR REPLACE FUNCTION public.canjear_vale(p_token TEXT, p_tipo TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_email  TEXT := auth.jwt() ->> 'email';
  v_r      public.ticket_registrations%ROWTYPE;
  v_total  INTEGER;
  v_usados INTEGER;
  v_id     UUID;
BEGIN
  IF NOT (COALESCE(v_email, '') = ANY (ARRAY['control@manso.internal', 'empleado@manso.internal', 'owner@manso.internal'])) THEN
    RAISE EXCEPTION 'sin_permiso: sólo staff' USING ERRCODE = 'P0001';
  END IF;

  IF p_tipo NOT IN ('comida', 'bebida', 'trago') THEN
    RAISE EXCEPTION 'datos_invalidos: tipo de vale desconocido' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.ticket_registrations WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'qr_inexistente: el QR no corresponde a ninguna entrada' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.entrada_vendida(v_r.is_banned, v_r.payment_provider, v_r.payment_verified) THEN
    RAISE EXCEPTION 'entrada_invalida: la entrada no está pagada o fue rechazada' USING ERRCODE = 'P0001';
  END IF;

  IF v_r.used_at IS NULL THEN
    RAISE EXCEPTION 'sin_ingreso: esta entrada no pasó por la puerta' USING ERRCODE = 'P0001';
  END IF;

  v_total := CASE p_tipo WHEN 'comida' THEN v_r.vales_comida
                         WHEN 'bebida' THEN v_r.vales_bebida
                         ELSE v_r.vales_trago END;

  SELECT COUNT(*) INTO v_usados
  FROM public.vale_canjes
  WHERE registration_id = v_r.id AND tipo = p_tipo;

  IF v_usados >= v_total THEN
    RAISE EXCEPTION 'sin_vales: no le quedan vales de %', p_tipo USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.vale_canjes (registration_id, event_id, tipo, canjeado_por)
  VALUES (v_r.id, v_r.event_id, p_tipo, v_email)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('canje_id', v_id, 'quedan', v_total - v_usados - 1);
END;
$function$;
