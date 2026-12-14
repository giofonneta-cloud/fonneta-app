/**
 * Filtro de proyecto compartido por las listas, KPIs y gráficos de Finanzas.
 * Sin selección pasa todo; con selección, lo que no tiene proyecto queda fuera.
 */
export function matchesProject(projectName: string | null | undefined, selected?: string[]): boolean {
    if (!selected || selected.length === 0) return true;
    return selected.includes(projectName ?? '');
}

/** Opciones del filtro: proyectos con ventas y/o con gastos, sin repetir y ordenados. */
export function projectFilterOptions(...names: Array<Array<string | null | undefined>>): string[] {
    return [...new Set(names.flat().filter((name): name is string => Boolean(name)))].sort((a, b) =>
        a.localeCompare(b, 'es')
    );
}
