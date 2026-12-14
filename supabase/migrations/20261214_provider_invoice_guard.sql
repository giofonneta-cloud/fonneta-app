-- La RLS dejaba a un proveedor escribir cualquier columna de sus facturas (incluido
-- marcarlas "pagado"). Para quien no es personal interno:
--   * al radicar: queda "pendiente", sin proyecto, categoría, pago ni gasto;
--   * después: solo puede corregir una factura "devuelta", que vuelve a "pendiente".
CREATE OR REPLACE FUNCTION public.provider_invoice_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Fuera de la API (migraciones, service_role) o personal interno: sin restricciones
  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated') OR public.is_staff() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pendiente';
    NEW.radicado_number := NULL; -- lo asigna set_radicado_number
    NEW.project_id := NULL;
    NEW.categoria := NULL;
    NEW.payment_date := NULL;
    NEW.expense_id := NULL;
    NEW.admin_notes := NULL;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'devuelto' THEN
    RAISE EXCEPTION 'Solo puedes corregir facturas devueltas' USING ERRCODE = '42501';
  END IF;

  IF NEW.status NOT IN ('devuelto', 'pendiente')
     OR NEW.provider_id IS DISTINCT FROM OLD.provider_id
     OR NEW.radicado_number IS DISTINCT FROM OLD.radicado_number
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.categoria IS DISTINCT FROM OLD.categoria
     OR NEW.cost_center IS DISTINCT FROM OLD.cost_center
     OR NEW.plazo_pago IS DISTINCT FROM OLD.plazo_pago
     OR NEW.payment_date IS DISTINCT FROM OLD.payment_date
     OR NEW.expense_id IS DISTINCT FROM OLD.expense_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR (NEW.admin_notes IS NOT NULL AND NEW.admin_notes IS DISTINCT FROM OLD.admin_notes) THEN
    RAISE EXCEPTION 'No autorizado para cambiar el estado o la gestión de la factura' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.provider_invoice_guard() FROM PUBLIC, anon, authenticated;

-- El prefijo aa_ lo ejecuta antes de set_radicado_number y de zz_provider_invoice_sync_gasto
DROP TRIGGER IF EXISTS aa_provider_invoice_guard ON public.provider_invoices;
CREATE TRIGGER aa_provider_invoice_guard
  BEFORE INSERT OR UPDATE ON public.provider_invoices
  FOR EACH ROW EXECUTE FUNCTION public.provider_invoice_guard();
