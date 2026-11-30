-- ============================================================
-- BLUR · Comandas: sistema interno de barra y cocina.
--
-- Cambio de modelo (30/11/2026): el público no pide desde la webapp. La barra
-- toma el pedido en persona, carga la comanda y la comida va a la cocina; se
-- cobra al entregar. Por eso:
--
--   · Se borran las funciones públicas de la 055 (blur_pedido_crear y
--     blur_pedidos_por_token): la clave pública ya no crea ni consulta pedidos.
--   · blur_comanda_crear: solo staff logueado. La comanda nace 'preparando'
--     (sin el paso "Tomar": la carga la misma barra).
--
-- La tabla blur_pedidos, blur_pedido_mover y el realtime quedan como estaban.
-- ============================================================

DROP FUNCTION IF EXISTS public.blur_pedido_crear(jsonb, text);
DROP FUNCTION IF EXISTS public.blur_pedidos_por_token(uuid[]);

CREATE FUNCTION public.blur_comanda_crear(p_items jsonb, p_nombre text DEFAULT NULL)
RETURNS TABLE (id uuid, numero integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_items  jsonb := '[]'::jsonb;
  v_total  numeric := 0;
  v_cocina boolean := false;
  v_linea  jsonb;
  v_cant   integer;
  v_prod   public.blur_carta_productos%ROWTYPE;
  v_nombre text := nullif(left(btrim(coalesce(p_nombre, '')), 40), '');
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'pedido_vacio';
  END IF;

  FOR v_linea IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_cant := (v_linea->>'cantidad')::integer;
    IF v_cant IS NULL OR v_cant < 1 OR v_cant > 50 THEN
      RAISE EXCEPTION 'cantidad_invalida';
    END IF;

    -- Cualquier producto activo de la carta; sin precio cargado cuenta $0.
    SELECT * INTO v_prod FROM public.blur_carta_productos
     WHERE blur_carta_productos.id = (v_linea->>'id')::uuid AND activo AND NOT vacante;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'producto_no_disponible';
    END IF;

    v_items := v_items || jsonb_build_object(
      'id', v_prod.id, 'nombre', v_prod.nombre, 'cantidad', v_cant,
      'precio', coalesce(v_prod.precio, 0), 'cocina', v_prod.va_a_cocina);
    v_total := v_total + coalesce(v_prod.precio, 0) * v_cant;
    v_cocina := v_cocina OR v_prod.va_a_cocina;
  END LOOP;

  RETURN QUERY
  INSERT INTO public.blur_pedidos (nombre, items, total, lleva_cocina, estado, tomado_at)
  VALUES (v_nombre, v_items, v_total, v_cocina, 'preparando', now())
  RETURNING blur_pedidos.id, blur_pedidos.numero;
END $$;

REVOKE ALL ON FUNCTION public.blur_comanda_crear(jsonb, text) FROM PUBLIC;
-- Supabase le da EXECUTE a anon directo (default privileges): se saca a mano.
REVOKE EXECUTE ON FUNCTION public.blur_comanda_crear(jsonb, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.blur_comanda_crear(jsonb, text) TO authenticated;
