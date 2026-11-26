-- ============================================================
-- Manso Gestión — Migración 052: vales de comida, bebida y trago
-- ============================================================
-- Un tipo de entrada puede traer vales: "Entrada + 2 tragos", "Entrada +
-- comida y bebida"… Cada QR (cada persona, también dentro de un pack x3)
-- recibe los vales del tipo. En la barra se escanea el mismo QR de la
-- entrada y se descuenta de a un vale por vez.
--
--   comida  · lo que haya en la carta de comida
--   bebida  · sin alcohol: agua, gaseosa
--   trago   · con alcohol
--
-- El vale es por categoría, no por producto: la barra decide qué entrega.
-- No toca stock ni Ingresos (el vale ya se cobró con la entrada).
--
-- Compatibilidad: todo arranca en 0. Un evento sin vales no cambia en nada.
-- ============================================================

-- ============================================================
-- 1. Cuántos vales trae cada tipo
-- ============================================================
ALTER TABLE public.event_ticket_types
  ADD COLUMN IF NOT EXISTS vales_comida SMALLINT NOT NULL DEFAULT 0 CHECK (vales_comida >= 0),
  ADD COLUMN IF NOT EXISTS vales_bebida SMALLINT NOT NULL DEFAULT 0 CHECK (vales_bebida >= 0),
  ADD COLUMN IF NOT EXISTS vales_trago  SMALLINT NOT NULL DEFAULT 0 CHECK (vales_trago  >= 0);

-- ============================================================
-- 2. Snapshot en la entrada
-- ============================================================
-- Igual que ticket_type_nombre: lo que se vendió queda en la entrada aunque
-- después se edite el tipo. Lo escribe la base al insertar, nunca el cliente.
ALTER TABLE public.ticket_registrations
  ADD COLUMN IF NOT EXISTS vales_comida SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vales_bebida SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vales_trago  SMALLINT NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.vales_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  NEW.vales_comida := 0;
  NEW.vales_bebida := 0;
  NEW.vales_trago  := 0;

  IF NEW.ticket_type_id IS NOT NULL THEN
    SELECT t.vales_comida, t.vales_bebida, t.vales_trago
      INTO NEW.vales_comida, NEW.vales_bebida, NEW.vales_trago
    FROM public.event_ticket_types t
    WHERE t.id = NEW.ticket_type_id;

    NEW.vales_comida := COALESCE(NEW.vales_comida, 0);
    NEW.vales_bebida := COALESCE(NEW.vales_bebida, 0);
    NEW.vales_trago  := COALESCE(NEW.vales_trago, 0);
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.vales_snapshot() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS vales_snapshot ON public.ticket_registrations;
CREATE TRIGGER vales_snapshot
  BEFORE INSERT ON public.ticket_registrations
  FOR EACH ROW EXECUTE FUNCTION public.vales_snapshot();

-- ============================================================
-- 3. Canjes
-- ============================================================
-- Una fila por vale entregado. "Deshacer" (un toque de más) borra la fila.
CREATE TABLE IF NOT EXISTS public.vale_canjes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.ticket_registrations(id) ON DELETE CASCADE,
  event_id        UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  tipo            TEXT NOT NULL CHECK (tipo IN ('comida', 'bebida', 'trago')),
  canjeado_por    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vale_canjes_registration ON public.vale_canjes (registration_id);
CREATE INDEX IF NOT EXISTS idx_vale_canjes_event ON public.vale_canjes (event_id, created_at);

ALTER TABLE public.vale_canjes ENABLE ROW LEVEL SECURITY;

-- El staff lee (para contar). Se escribe sólo por las RPC de abajo.
DROP POLICY IF EXISTS vale_canjes_staff_select ON public.vale_canjes;
CREATE POLICY vale_canjes_staff_select
  ON public.vale_canjes
  FOR SELECT
  USING ((auth.jwt() ->> 'email') = ANY (ARRAY['control@manso.internal', 'empleado@manso.internal', 'owner@manso.internal']));

-- ============================================================
-- 4. RPC
-- ============================================================
-- Estado de los vales de un QR. Devuelve una fila JSON o error con prefijo
-- estable ('<codigo>: <detalle>').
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

-- Canjea UN vale. La fila de la entrada se bloquea: dos barras escaneando el
-- mismo QR a la vez quedan en fila y la segunda ve el canje de la primera.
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

-- Deshace un canje (toque de más). Sólo los de los últimos 10 minutos: más
-- tarde ya no es un error de dedo y lo resuelve control a mano.
CREATE OR REPLACE FUNCTION public.deshacer_canje_vale(p_canje_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NOT (COALESCE(auth.jwt() ->> 'email', '') = ANY (ARRAY['control@manso.internal', 'empleado@manso.internal', 'owner@manso.internal'])) THEN
    RAISE EXCEPTION 'sin_permiso: sólo staff' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.vale_canjes
  WHERE id = p_canje_id
    AND created_at > now() - interval '10 minutes';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_se_puede: el canje no existe o ya pasaron más de 10 minutos' USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.vales_estado(TEXT) FROM public, anon;
REVOKE ALL ON FUNCTION public.canjear_vale(TEXT, TEXT) FROM public, anon;
REVOKE ALL ON FUNCTION public.deshacer_canje_vale(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.vales_estado(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.canjear_vale(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_canje_vale(UUID) TO authenticated;

-- ============================================================
-- 5. Vales en "Mi entrada" (público, por token)
-- ============================================================
-- Mismo criterio que get_tickets_por_token (041): quien pregunta ya tiene el
-- QR, así que sólo se entera de cuántos vales le quedan. Tope de 50 tokens.
-- Sólo devuelve las entradas que traen algún vale.
CREATE OR REPLACE FUNCTION public.vales_por_token(p_tokens TEXT[])
RETURNS TABLE (
  token         TEXT,
  comida_total  SMALLINT,
  comida_usados INTEGER,
  bebida_total  SMALLINT,
  bebida_usados INTEGER,
  trago_total   SMALLINT,
  trago_usados  INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT r.token,
         r.vales_comida,
         (SELECT COUNT(*)::INTEGER FROM public.vale_canjes c WHERE c.registration_id = r.id AND c.tipo = 'comida'),
         r.vales_bebida,
         (SELECT COUNT(*)::INTEGER FROM public.vale_canjes c WHERE c.registration_id = r.id AND c.tipo = 'bebida'),
         r.vales_trago,
         (SELECT COUNT(*)::INTEGER FROM public.vale_canjes c WHERE c.registration_id = r.id AND c.tipo = 'trago')
  FROM public.ticket_registrations r
  WHERE r.token = ANY ((p_tokens)[1:50])
    AND (r.vales_comida + r.vales_bebida + r.vales_trago) > 0;
$function$;

REVOKE ALL ON FUNCTION public.vales_por_token(TEXT[]) FROM public;
GRANT EXECUTE ON FUNCTION public.vales_por_token(TEXT[]) TO anon, authenticated, service_role;
