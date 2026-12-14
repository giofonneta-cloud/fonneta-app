import { describe, expect, it } from 'vitest';
import { correosDelCliente, facturasPorCobrar, type VentaRow } from './agrupar-facturas';

function venta(overrides: Partial<VentaRow>): VentaRow {
  return {
    id: 'v1',
    cliente_id: 'c1',
    numero_factura: '15',
    fecha_cobro_estimada: '2026-06-26',
    valor_venta_neto: 500000,
    total_con_iva: 595000,
    valor_pagado: 0,
    estado_pago: 'pendiente',
    nota_credito: false,
    descripcion_factura: 'Publicidad revista abril',
    numero_oc: '19206',
    cliente: { business_name: 'Cliente de prueba' },
    ...overrides,
  };
}

describe('correosDelCliente', () => {
  it('incluye facturación y contacto', () => {
    const cliente = { billing_email: 'facturas@cliente.co', contact_email: 'ana@cliente.co' };

    expect(correosDelCliente(cliente)).toEqual(['facturas@cliente.co', 'ana@cliente.co']);
  });

  it('no repite el mismo correo ni incluye vacíos', () => {
    expect(correosDelCliente({ billing_email: 'Ana@Cliente.co ', contact_email: 'ana@cliente.co' })).toEqual(['ana@cliente.co']);
    expect(correosDelCliente({ billing_email: '', contact_email: 'ana@cliente.co' })).toEqual(['ana@cliente.co']);
    expect(correosDelCliente(null)).toEqual([]);
  });
});

describe('facturasPorCobrar', () => {
  it('excluye las facturas anuladas (valor de venta $1)', () => {
    const rows = [venta({ valor_venta_neto: 1, total_con_iva: 1.19 })];

    expect(facturasPorCobrar(rows)).toEqual([]);
  });

  it('en una factura dividida solo descarta el ítem anulado', () => {
    const rows = [venta({ id: 'a' }), venta({ id: 'b', valor_venta_neto: 1, total_con_iva: 1.19 })];

    const [grupo] = facturasPorCobrar(rows);

    expect(grupo.ventaIds).toEqual(['a']);
    expect(grupo.saldo).toBe(595000);
  });

  it('usa la descripción registrada en la factura y la omite si está vacía', () => {
    const [conTexto] = facturasPorCobrar([venta({})]);
    const [sinTexto] = facturasPorCobrar([venta({ descripcion_factura: '  ' })]);

    expect(conTexto.descripcion).toBe('Publicidad revista abril');
    expect(sinTexto.descripcion).toBeUndefined();
  });

  it('no cobra un saldo que corresponde a retenciones', () => {
    // 7.100.000 neto: retefuente 11% + ICA 9,66 por mil = 849.586 sin pagar
    const rows = [venta({ valor_venta_neto: 7100000, total_con_iva: 8449000, valor_pagado: 7599414 })];

    expect(facturasPorCobrar(rows)).toEqual([]);
  });

  it('sí cobra un abono parcial mayor a las retenciones y una factura sin abonos', () => {
    const abonada = venta({ id: 'a', numero_factura: '30', valor_venta_neto: 10000000, total_con_iva: 11900000, valor_pagado: 6000000 });
    const sinAbono = venta({ id: 'b', numero_factura: '31', valor_venta_neto: 10000000, total_con_iva: 11900000 });

    expect(facturasPorCobrar([abonada, sinAbono]).map((g) => g.saldo)).toEqual([5900000, 11900000]);
  });

  it('excluye notas crédito y facturas sin saldo pendiente', () => {
    const rows = [
      venta({ id: 'nc', numero_factura: '20', nota_credito: true }),
      venta({ id: 'saldada', numero_factura: '21', valor_pagado: 595000 }),
    ];

    expect(facturasPorCobrar(rows)).toEqual([]);
  });
});
