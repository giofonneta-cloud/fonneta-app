-- El gasto de una factura de proveedor lo crea la BD (antes lo creaba el navegador, solo al
-- "aprobar" con proyecto, y si fallaba no avisaba: quedaban facturas sin gasto).
--
-- Crea (o enlaza) el gasto cuando la factura pasa a aprobado/pagado con proyecto, o cuando se
-- le asigna el proyecto estando ya aprobada/pagada. Mantiene el estado "pagado" sincronizado.
-- SECURITY INVOKER: solo el personal interno puede insertar gastos (RLS).
CREATE OR REPLACE FUNCTION public.provider_invoice_sync_gasto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_gasto uuid;
  v_radicado date;
  v_valor numeric;
BEGIN
  -- Un proveedor no puede generar gastos aunque edite su propia factura
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') AND NOT public.is_staff() THEN
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('aprobado', 'pagado') THEN
    RETURN NEW;
  END IF;

  IF NEW.expense_id IS NOT NULL THEN
    IF NEW.status = 'pagado' THEN
      UPDATE public.gastos
      SET estado_pago = 'pagado', fecha_pago_real = NEW.payment_date, updated_at = now()
      WHERE id = NEW.expense_id
        AND (estado_pago IS DISTINCT FROM 'pagado' OR fecha_pago_real IS DISTINCT FROM NEW.payment_date);
    END IF;
    RETURN NEW;
  END IF;

  -- Solo en la transición: volver a guardar una factura antigua no crea gastos (evita duplicar
  -- los que se digitaron a mano).
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IN ('aprobado', 'pagado') AND OLD.project_id IS NOT NULL THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.project_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_valor := coalesce(NEW.valor_neto, NEW.amount);
  v_radicado := (coalesce(NEW.created_at, now()) AT TIME ZONE 'America/Bogota')::date;

  -- Si ya se digitó a mano (mismo proveedor, número y valor), se enlaza en vez de duplicar
  SELECT g.id INTO v_gasto
  FROM public.gastos g
  WHERE g.proveedor_id = NEW.provider_id
    AND g.valor_neto = v_valor
    AND coalesce(NEW.invoice_number, '') <> ''
    AND regexp_replace(lower(coalesce(g.numero_factura_proveedor, '')), '[\s-]', '', 'g')
        = regexp_replace(lower(NEW.invoice_number), '[\s-]', '', 'g')
    AND NOT EXISTS (SELECT 1 FROM public.provider_invoices o WHERE o.expense_id = g.id)
  LIMIT 1;

  IF v_gasto IS NULL THEN
    INSERT INTO public.gastos (
      proyecto_id, proveedor_id, valor_neto, iva_porcentaje, iva_valor, total_con_iva, categoria,
      numero_factura_proveedor, factura_url, fecha_radicado, fecha_limite_pago, estado_pago,
      fecha_pago_real, cost_center, observaciones
    ) VALUES (
      NEW.project_id, NEW.provider_id, v_valor, coalesce(NEW.iva_porcentaje, 0),
      coalesce(NEW.iva_valor, 0), coalesce(NEW.total_con_iva, NEW.amount),
      coalesce(nullif(NEW.categoria, ''), 'pendiente'), NEW.invoice_number, NEW.document_url,
      v_radicado, v_radicado + coalesce(nullif(NEW.plazo_pago, 0), 30),
      CASE WHEN NEW.status = 'pagado' THEN 'pagado' ELSE 'pendiente' END,
      CASE WHEN NEW.status = 'pagado' THEN NEW.payment_date END,
      NEW.cost_center,
      '[AUTO] Generado desde Radicado ' || coalesce(NEW.radicado_number, '') || '. ' || coalesce(NEW.admin_notes, '')
    )
    RETURNING id INTO v_gasto;
  END IF;

  NEW.expense_id := v_gasto;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.provider_invoice_sync_gasto() FROM PUBLIC, anon, authenticated;

-- El prefijo zz_ lo ejecuta después de set_radicado_number
DROP TRIGGER IF EXISTS zz_provider_invoice_sync_gasto ON public.provider_invoices;
CREATE TRIGGER zz_provider_invoice_sync_gasto
  BEFORE INSERT OR UPDATE ON public.provider_invoices
  FOR EACH ROW EXECUTE FUNCTION public.provider_invoice_sync_gasto();
