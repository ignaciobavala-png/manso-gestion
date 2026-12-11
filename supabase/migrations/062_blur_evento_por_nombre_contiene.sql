-- BLUR = evento con "BLUR" en cualquier parte del nombre, no solo al principio.
-- Con 'BLUR%', "FREE BLUR" (frees de artistas) y "ANDES X BLUR FESTIVAL"
-- quedaban afuera: sus entradas no activaban el rollo en la app de BLUR.
-- Mismo criterio que api/_lib/eventoBlur.ts y src/lib/marcaEntrada.ts.
-- Igual a la 048 salvo el ILIKE.

CREATE OR REPLACE FUNCTION public.blur_activar_rollo(p_dispositivo uuid, p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cod  text := upper(regexp_replace(coalesce(p_codigo, ''), '[^0-9A-Za-z]', '', 'g'));
  v_ids  uuid[];
  v_row  public.ticket_registrations%ROWTYPE;
  v_n    integer;
BEGIN
  IF p_dispositivo IS NULL OR v_cod !~ '^[0-9A-F]+$' OR length(v_cod) NOT IN (10, 32) THEN
    RETURN jsonb_build_object('estado', 'codigo_invalido');
  END IF;

  SELECT array_agg(r.id) INTO v_ids
  FROM public.ticket_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE e.name ILIKE '%BLUR%'
    AND CASE WHEN length(v_cod) = 32
             THEN upper(replace(r.token, '-', '')) = v_cod
             ELSE upper(left(replace(r.token, '-', ''), 10)) = v_cod END;

  v_n := COALESCE(cardinality(v_ids), 0);
  IF v_n = 0 THEN RETURN jsonb_build_object('estado', 'no_encontrada'); END IF;
  IF v_n > 1 THEN RETURN jsonb_build_object('estado', 'ambiguo'); END IF;

  SELECT * INTO v_row FROM public.ticket_registrations WHERE id = v_ids[1];

  IF COALESCE(v_row.is_banned, false) THEN RETURN jsonb_build_object('estado', 'anulada'); END IF;
  IF NOT public.entrada_vendida(v_row.is_banned, v_row.payment_provider, v_row.payment_verified) THEN
    RETURN jsonb_build_object('estado', 'sin_pago');
  END IF;
  IF v_row.used_at IS NULL THEN RETURN jsonb_build_object('estado', 'sin_ingreso'); END IF;

  INSERT INTO public.blur_rollos (dispositivo) VALUES (p_dispositivo) ON CONFLICT DO NOTHING;

  BEGIN
    UPDATE public.blur_rollos
       SET entrada_id = v_row.id, activado_at = now()
     WHERE dispositivo = p_dispositivo AND entrada_id IS NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  EXCEPTION WHEN unique_violation THEN
    IF EXISTS (SELECT 1 FROM public.blur_rollos WHERE dispositivo = p_dispositivo AND entrada_id = v_row.id) THEN
      RETURN jsonb_build_object('estado', 'activado');
    END IF;
    RETURN jsonb_build_object('estado', 'entrada_ya_activada');
  END;

  IF v_n = 1 THEN RETURN jsonb_build_object('estado', 'activado'); END IF;

  IF EXISTS (SELECT 1 FROM public.blur_rollos WHERE dispositivo = p_dispositivo AND entrada_id = v_row.id) THEN
    RETURN jsonb_build_object('estado', 'activado');
  END IF;
  RETURN jsonb_build_object('estado', 'dispositivo_con_otra_entrada');
END $function$;
