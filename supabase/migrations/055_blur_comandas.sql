-- ============================================================
-- BLUR · Comandas: el pedido de la webapp llega a la barra y a la cocina.
--
-- Recorrido de un pedido (columna estado):
--
--   nuevo         la persona lo mandó desde la webapp; la barra todavía no lo tomó
--   preparando    la barra lo tomó. Si lleva comida, la cocina lo ve entrar
--   cocinando     la cocina empezó a hacer la comida
--   cocina_lista  la comida salió al pase; la barra junta las bebidas
--   listo         la barra avisa: "retiralo" (la persona lo ve en su teléfono)
--   entregado     retirado
--   cancelado     la barra lo anuló
--
-- Un pedido sin comida salta de preparando a listo. El cobro no pasa por acá:
-- lo hace la financiera con su link. Por eso un pedido nuevo no llega a la
-- cocina hasta que la barra lo toma: un pedido falso no hace cocinar a nadie.
--
--   anon          → no toca la tabla. Crea con blur_pedido_crear() y consulta
--                   los suyos con blur_pedidos_por_token() (solo con el token).
--   authenticated → staff: lee todo (y por realtime) y mueve con blur_pedido_mover().
-- ============================================================

-- 1. Qué productos de la carta pasan por la cocina
ALTER TABLE public.blur_carta_productos
  ADD COLUMN IF NOT EXISTS va_a_cocina BOOLEAN NOT NULL DEFAULT false;

UPDATE public.blur_carta_productos
   SET va_a_cocina = true
 WHERE lower(categoria) LIKE 'comida%';

-- 2. Los pedidos
CREATE TABLE public.blur_pedidos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Número corto que se canta en la barra y se lee en la pantalla de la persona.
  numero          INTEGER GENERATED ALWAYS AS IDENTITY UNIQUE,
  -- Lo que guarda el teléfono para seguir su pedido. No sale nunca en una lista.
  token           uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  nombre          TEXT CHECK (nombre IS NULL OR length(nombre) <= 40),
  -- Copia de lo pedido: [{id, nombre, cantidad, precio, cocina}]. Si después
  -- cambia la carta, la comanda sigue diciendo lo que se pidió.
  items           JSONB NOT NULL,
  total           NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  lleva_cocina    BOOLEAN NOT NULL,
  estado          TEXT NOT NULL DEFAULT 'nuevo'
                  CHECK (estado IN ('nuevo','preparando','cocinando','cocina_lista','listo','entregado','cancelado')),
  creado_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  tomado_at       TIMESTAMPTZ,
  cocinando_at    TIMESTAMPTZ,
  cocina_lista_at TIMESTAMPTZ,
  listo_at        TIMESTAMPTZ,
  entregado_at    TIMESTAMPTZ,
  actualizado_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX blur_pedidos_abiertos_idx ON public.blur_pedidos (creado_at)
  WHERE estado NOT IN ('entregado','cancelado');

ALTER TABLE public.blur_pedidos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.blur_pedidos FROM anon, authenticated;
GRANT SELECT ON public.blur_pedidos TO authenticated;

CREATE POLICY blur_pedidos_staff_lee ON public.blur_pedidos
  FOR SELECT TO authenticated USING (true);

-- 3. La persona arma el pedido. El precio y el nombre salen de la carta, no del teléfono.
CREATE FUNCTION public.blur_pedido_crear(p_items jsonb, p_nombre text DEFAULT NULL)
RETURNS TABLE (token uuid, numero integer)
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
    IF v_cant IS NULL OR v_cant < 1 OR v_cant > 20 THEN
      RAISE EXCEPTION 'cantidad_invalida';
    END IF;

    SELECT * INTO v_prod FROM public.blur_carta_productos
     WHERE id = (v_linea->>'id')::uuid AND activo AND NOT vacante AND precio IS NOT NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'producto_no_disponible';
    END IF;

    v_items := v_items || jsonb_build_object(
      'id', v_prod.id, 'nombre', v_prod.nombre, 'cantidad', v_cant,
      'precio', v_prod.precio, 'cocina', v_prod.va_a_cocina);
    v_total := v_total + v_prod.precio * v_cant;
    v_cocina := v_cocina OR v_prod.va_a_cocina;
  END LOOP;

  RETURN QUERY
  INSERT INTO public.blur_pedidos (nombre, items, total, lleva_cocina)
  VALUES (v_nombre, v_items, v_total, v_cocina)
  RETURNING blur_pedidos.token, blur_pedidos.numero;
END $$;

-- 4. La persona sigue sus pedidos con los tokens que guardó su teléfono.
CREATE FUNCTION public.blur_pedidos_por_token(p_tokens uuid[])
RETURNS TABLE (
  token uuid, numero integer, nombre text, items jsonb, total numeric,
  lleva_cocina boolean, estado text, creado_at timestamptz, listo_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.token, p.numero, p.nombre, p.items, p.total, p.lleva_cocina, p.estado, p.creado_at, p.listo_at
    FROM public.blur_pedidos p
   WHERE p.token = ANY (p_tokens[1:20])
   ORDER BY p.creado_at DESC;
$$;

-- 5. El staff mueve un pedido. p_desde evita que dos personas lo muevan a la
--    vez: si alguien ya lo cambió, no hace nada y devuelve false.
CREATE FUNCTION public.blur_pedido_mover(p_id uuid, p_desde text, p_hacia text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
BEGIN
  IF p_hacia NOT IN ('nuevo','preparando','cocinando','cocina_lista','listo','entregado','cancelado') THEN
    RAISE EXCEPTION 'estado_invalido';
  END IF;

  UPDATE public.blur_pedidos SET
    estado          = p_hacia,
    actualizado_at  = now(),
    tomado_at       = CASE WHEN p_hacia = 'preparando'   AND tomado_at IS NULL THEN now() ELSE tomado_at END,
    cocinando_at    = CASE WHEN p_hacia = 'cocinando'    THEN coalesce(cocinando_at, now()) ELSE cocinando_at END,
    cocina_lista_at = CASE WHEN p_hacia = 'cocina_lista' THEN now() ELSE cocina_lista_at END,
    listo_at        = CASE WHEN p_hacia = 'listo'        THEN now() ELSE listo_at END,
    entregado_at    = CASE WHEN p_hacia = 'entregado'    THEN now() ELSE NULL END
  WHERE id = p_id AND estado = p_desde;

  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n = 1;
END $$;

REVOKE ALL ON FUNCTION public.blur_pedido_crear(jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.blur_pedidos_por_token(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.blur_pedido_mover(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.blur_pedido_crear(jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.blur_pedidos_por_token(uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.blur_pedido_mover(uuid, text, text) TO authenticated;
-- Supabase le da EXECUTE a anon de forma directa (default privileges): el
-- REVOKE FROM PUBLIC no se lo saca. Sin esto, cualquiera mueve pedidos.
REVOKE EXECUTE ON FUNCTION public.blur_pedido_mover(uuid, text, text) FROM anon;

-- 6. Barra y cocina se enteran al instante.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND tablename = 'blur_pedidos'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.blur_pedidos;
  END IF;
END $$;
