import { describe, expect, it } from 'vitest'
import { matchesProject, projectFilterOptions } from './filters'

describe('matchesProject', () => {
    it('lets everything through when nothing is selected', () => {
        expect(matchesProject('A', [])).toBe(true)
        expect(matchesProject(undefined, undefined)).toBe(true)
    })

    it('keeps only the selected projects', () => {
        expect(matchesProject('A', ['A'])).toBe(true)
        expect(matchesProject('B', ['A'])).toBe(false)
        expect(matchesProject(null, ['A'])).toBe(false)
    })
})

describe('projectFilterOptions', () => {
    it('includes projects that only have expenses, without duplicates', () => {
        // Arrange
        const fromSales = ['Revista', 'Evento', undefined]
        const fromExpenses = ['Evento', 'Solo gastos', null]

        // Act
        const options = projectFilterOptions(fromSales, fromExpenses)

        // Assert
        expect(options).toEqual(['Evento', 'Revista', 'Solo gastos'])
    })
})
