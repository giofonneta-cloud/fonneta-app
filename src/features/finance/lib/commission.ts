/**
 * Regla de comisiones por venta:
 *   base     = valor de la venta ANTES de IVA − previsión de renta (5 %)
 *   comisión = base × % de comisión
 * Ejemplo: $40.000.000 → base $38.000.000 → al 10 % = $3.800.000
 *
 * Excepción: comerciales con `aplica_prevision_renta = false` (por antigüedad)
 * liquidan sobre el 100 % del valor antes de IVA.
 */
export const PREVISION_RENTA_PCT = 5;

export interface CommissionBreakdown {
    previsionRenta: number;
    base: number;
    comision: number;
}

export interface CommissionInputs {
    valorAntesIva: number;
    porcentaje: number;
    comercialId?: string;
}

export interface StoredCommission {
    comision_pagada?: boolean;
    valor_venta_neto: number;
    porcentaje_comision?: number;
    comercial_id?: string;
}

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

export function calculateCommission(
    valorAntesIva: number,
    porcentaje: number,
    aplicaPrevisionRenta = true
): CommissionBreakdown {
    const valor = Number.isFinite(valorAntesIva) ? valorAntesIva : 0;
    const pct = Number.isFinite(porcentaje) && porcentaje > 0 ? porcentaje : 0;

    const previsionRenta = aplicaPrevisionRenta ? roundMoney(valor * (PREVISION_RENTA_PCT / 100)) : 0;
    const base = roundMoney(valor - previsionRenta);

    return { previsionRenta, base, comision: roundMoney(base * (pct / 100)) };
}

/**
 * Al editar una venta, la comisión guardada se conserva si ya está pagada o si no cambió
 * ninguno de sus datos (valor, %, comercial). Así, corregir un número de factura no
 * vuelve a liquidar comisiones antiguas.
 */
export function keepsStoredCommission(stored: StoredCommission, next: CommissionInputs): boolean {
    if (stored.comision_pagada) return true;
    return (
        Number(stored.valor_venta_neto) === next.valorAntesIva &&
        Number(stored.porcentaje_comision ?? 0) === next.porcentaje &&
        (stored.comercial_id ?? '') === (next.comercialId ?? '')
    );
}

/**
 * Base con la que realmente se liquidó una comisión guardada. Las ventas anteriores a la
 * regla de previsión de renta se liquidaron sobre el 100 % del valor antes de IVA, así que
 * se deduce de lo guardado en lugar de recalcularla.
 */
export function effectiveCommissionBase(valorComision: number, porcentaje: number): number {
    if (!porcentaje || porcentaje <= 0) return 0;
    return Math.round(valorComision / (porcentaje / 100));
}
