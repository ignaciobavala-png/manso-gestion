-- ============================================================
-- Pago desde el exterior: transferencia en USD (ACH) o EUR (SEPA).
--
-- Tercer método de pago para extranjeros (pedido para BLUR, 01/12/2026). Es
-- una transferencia como cualquier otra: la persona transfiere, sube el
-- comprobante y la entrada queda pendiente hasta que el staff verifica el
-- pago. Por eso las filas se guardan con payment_provider = 'transferencia'
-- (cuentan igual que hoy en entrada_vendida, Contabilidad, etc.) y lo único
-- nuevo es la moneda.
--
--   events.exterior_habilitado   apagado por defecto: se prende cuando están
--                                los precios cargados.
--   events.exterior_datos_usd    datos de la cuenta, una línea por dato
--   events.exterior_datos_eur    ("Etiqueta: valor"). Vacío = esa moneda no
--                                se ofrece. Los datos no van en el repo.
--   events.precio_usd / _eur     precio de un evento sin tipos de entrada.
--   event_ticket_types.precio_usd / _eur   precio por tipo (o pack). NULL =
--                                ese tipo no se vende en esa moneda.
--   ticket_registrations.moneda  'ARS' | 'USD' | 'EUR'. price_per_ticket
--                                queda en ESA moneda: lo que sume plata tiene
--                                que separar por moneda.
-- ============================================================

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS exterior_habilitado BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS exterior_datos_usd TEXT,
  ADD COLUMN IF NOT EXISTS exterior_datos_eur TEXT,
  ADD COLUMN IF NOT EXISTS precio_usd NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS precio_eur NUMERIC(10,2);

ALTER TABLE public.event_ticket_types
  ADD COLUMN IF NOT EXISTS precio_usd NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS precio_eur NUMERIC(10,2);

ALTER TABLE public.ticket_registrations
  ADD COLUMN IF NOT EXISTS moneda TEXT NOT NULL DEFAULT 'ARS';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_precio_exterior_check') THEN
    ALTER TABLE public.events ADD CONSTRAINT events_precio_exterior_check
      CHECK ((precio_usd IS NULL OR precio_usd > 0) AND (precio_eur IS NULL OR precio_eur > 0));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_ticket_types_precio_exterior_check') THEN
    ALTER TABLE public.event_ticket_types ADD CONSTRAINT event_ticket_types_precio_exterior_check
      CHECK ((precio_usd IS NULL OR precio_usd > 0) AND (precio_eur IS NULL OR precio_eur > 0));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ticket_registrations_moneda_check') THEN
    ALTER TABLE public.ticket_registrations ADD CONSTRAINT ticket_registrations_moneda_check
      CHECK (moneda IN ('ARS', 'USD', 'EUR'));
  END IF;
END $$;
