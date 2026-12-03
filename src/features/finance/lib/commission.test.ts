import { describe, expect, it } from 'vitest'
import { calculateCommission, effectiveCommissionBase, keepsStoredCommission } from './commission'

describe('calculateCommission', () => {
    it('discounts the 5% income tax provision before applying the percentage', () => {
        // Arrange
        const valorAntesIva = 40_000_000

        // Act
        const result = calculateCommission(valorAntesIva, 10)

        // Assert
        expect(result).toEqual({ previsionRenta: 2_000_000, base: 38_000_000, comision: 3_800_000 })
    })

    it('does not discount the provision for exempt salespeople', () => {
        expect(calculateCommission(40_000_000, 10, false)).toEqual({
            previsionRenta: 0,
            base: 40_000_000,
            comision: 4_000_000,
        })
    })

    it('rounds to cents', () => {
        expect(calculateCommission(1_000_001, 7.5).comision).toBe(71_250.07)
    })

    it('returns no commission without a percentage', () => {
        expect(calculateCommission(40_000_000, 0).comision).toBe(0)
        expect(calculateCommission(40_000_000, Number.NaN).comision).toBe(0)
    })
})

describe('keepsStoredCommission', () => {
    const stored = { valor_venta_neto: 40_000_000, porcentaje_comision: 10, comercial_id: 'a' }
    const same = { valorAntesIva: 40_000_000, porcentaje: 10, comercialId: 'a' }

    it('keeps it when nothing that affects the commission changed', () => {
        expect(keepsStoredCommission(stored, same)).toBe(true)
    })

    it('recalculates when value, percentage or salesperson change', () => {
        expect(keepsStoredCommission(stored, { ...same, valorAntesIva: 41_000_000 })).toBe(false)
        expect(keepsStoredCommission(stored, { ...same, porcentaje: 8 })).toBe(false)
        expect(keepsStoredCommission(stored, { ...same, comercialId: 'b' })).toBe(false)
    })

    it('never recalculates a paid commission', () => {
        expect(keepsStoredCommission({ ...stored, comision_pagada: true }, { ...same, porcentaje: 8 })).toBe(true)
    })
})

describe('effectiveCommissionBase', () => {
    it('recovers the base used for new and historical commissions', () => {
        expect(effectiveCommissionBase(3_800_000, 10)).toBe(38_000_000)
        expect(effectiveCommissionBase(4_000_000, 10)).toBe(40_000_000)
        expect(effectiveCommissionBase(0, 0)).toBe(0)
    })
})
