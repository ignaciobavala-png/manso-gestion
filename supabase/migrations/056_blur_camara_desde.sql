-- ============================================================
-- BLUR · Analógica: la cámara se habilita el día del festival, y no antes.
--
-- La webapp ya muestra un cartel antes de la fecha del festival, pero eso
-- frena solo a la app: con el reloj del teléfono adelantado se pasaba. Esta
-- fecha la hace cumplir el servidor: antes de camara_desde, blur_fotos no
-- acepta ninguna foto.
--
--   camara_desde NULL → sin freno por fecha (como antes de esta migración).
--   Se programa desde el panel: /admin/blur/fotos → Rollos.
-- ============================================================

ALTER TABLE public.blur_config
  ADD COLUMN IF NOT EXISTS camara_desde timestamptz;

GRANT UPDATE (camara_desde) ON public.blur_config TO authenticated;

-- BLUR 2026: sábado 12/12, desde las 00:00 de Argentina.
UPDATE public.blur_config SET camara_desde = '2026-12-12 00:00:00-03' WHERE id;

CREATE OR REPLACE FUNCTION public.blur_fotos_tope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_desde timestamptz := (SELECT camara_desde FROM public.blur_config WHERE id);
BEGIN
  IF v_desde IS NOT NULL AND now() < v_desde THEN
    RAISE EXCEPTION 'camara_cerrada: la cámara se habilita el día del festival' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE((SELECT rollo_requiere_entrada FROM public.blur_config WHERE id), false)
     AND NOT EXISTS (SELECT 1 FROM public.blur_rollos
                      WHERE dispositivo = NEW.dispositivo AND entrada_id IS NOT NULL) THEN
    RAISE EXCEPTION 'rollo_no_activado: activá tu rollo con el código de tu entrada' USING ERRCODE = 'P0001';
  END IF;

  IF (SELECT count(*) FROM public.blur_fotos WHERE dispositivo = NEW.dispositivo) >= 10 THEN
    RAISE EXCEPTION 'rollo_completo: este dispositivo ya usó sus 10 fotos' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
