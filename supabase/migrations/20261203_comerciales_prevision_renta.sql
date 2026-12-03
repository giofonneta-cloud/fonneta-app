-- Regla de comisiones: la base es el valor antes de IVA menos la previsión de renta (5 %).
-- Excepción configurable por comercial (p. ej. por antigüedad).
ALTER TABLE public.comerciales
  ADD COLUMN IF NOT EXISTS aplica_prevision_renta boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.comerciales.aplica_prevision_renta IS
  'Si es true, la comisión se calcula sobre el valor antes de IVA menos el 5 % de previsión de renta.';

-- Paula Sanmiguel: por antigüedad no se le descuenta la previsión de renta
UPDATE public.comerciales
SET aplica_prevision_renta = false, updated_at = now()
WHERE id = '925f9b41-a592-487c-9a7d-86cd31e93308';
