export interface VentaRow {
  id: string;
  cliente_id: string | null;
  numero_factura: string | null;
  fecha_cobro_estimada: string | null;
  valor_venta_neto: number | null;
  total_con_iva: number;
  valor_pagado: number | null;
  estado_pago: string;
  nota_credito: boolean | null;
  descripcion_factura: string | null;
  numero_oc: string | null;
  cliente: { business_name?: string; billing_email?: string | null; contact_email?: string | null } | null;
}

export interface FacturaGrupo {
  key: string;
  ventaIds: string[];
  numeroFactura: string;
  fechaCobro: string;
  cliente: VentaRow['cliente'];
  saldo: number;
  descripcion?: string;
  numeroOc?: string;
}

// Convención de Finanzas: una factura anulada se deja con valor de venta de $1.
const VALOR_FACTURA_ANULADA = 1;

export function esAnulada(row: Pick<VentaRow, 'valor_venta_neto'>): boolean {
  return Number(row.valor_venta_neto) <= VALOR_FACTURA_ANULADA;
}

/** El cobro va al correo de facturación y también al del contacto, sin repetir. */
export function correosDelCliente(cliente: VentaRow['cliente']): string[] {
  const correos = [cliente?.billing_email, cliente?.contact_email]
    .map((c) => c?.trim().toLowerCase())
    .filter((c): c is string => !!c);
  return Array.from(new Set(correos));
}

// Une valores distintos y no vacíos con ", " (para descripción/OC cuando la
// factura está dividida en varios ítems con datos distintos).
function unirDistintos(valores: (string | null | undefined)[]): string | undefined {
  const set = Array.from(new Set(valores.map((v) => v?.trim()).filter((v): v is string => !!v)));
  return set.length > 0 ? set.join(', ') : undefined;
}

// Agrupa filas de ventas que en realidad son UNA sola factura para el
// cliente, dividida internamente por centro de costo o producto. Se agrupan
// por (cliente, número de factura); las filas sin número de factura quedan
// como su propio grupo (no hay con qué agruparlas).
function agruparPorFactura(rows: VentaRow[]): FacturaGrupo[] {
  const grupos = new Map<string, VentaRow[]>();
  for (const row of rows) {
    const numero = row.numero_factura?.trim();
    const key = numero ? `${row.cliente_id ?? 'sin-cliente'}::${numero}` : `venta::${row.id}`;
    const arr = grupos.get(key);
    if (arr) arr.push(row);
    else grupos.set(key, [row]);
  }

  return Array.from(grupos.entries()).map(([key, items]) => ({
    key,
    ventaIds: items.map((r) => r.id),
    numeroFactura: items[0].numero_factura || 'N/A',
    fechaCobro: items[0].fecha_cobro_estimada as string,
    cliente: items[0].cliente,
    saldo: items.reduce((acc, r) => acc + (Number(r.total_con_iva) || 0) - (Number(r.valor_pagado) || 0), 0),
    descripcion: unirDistintos(items.map((r) => r.descripcion_factura)),
    numeroOc: unirDistintos(items.map((r) => r.numero_oc)),
  }));
}

/**
 * Facturas a las que se les puede enviar recordatorio de cobro: se excluyen notas crédito,
 * anuladas, sin fecha de cobro y las que no tienen saldo pendiente.
 */
export function facturasPorCobrar(rows: VentaRow[]): FacturaGrupo[] {
  const cobrables = rows.filter((r) => r.nota_credito !== true && !!r.fecha_cobro_estimada && !esAnulada(r));
  return agruparPorFactura(cobrables).filter((grupo) => grupo.saldo > 0);
}
