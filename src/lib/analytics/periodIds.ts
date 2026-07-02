import { getISOWeekCount } from '../isoWeeks'

/** All DHIS2 weekly period ID strings for one ISO year, e.g. ["2026W01",...,"2026W53"] */
export function weekPeriodIdsForYear(year: number): string[] {
    return Array.from(
        { length: getISOWeekCount(year) },
        (_, i) => `${year}W${(i + 1).toString().padStart(2, '0')}`
    )
}

/**
 * Period IDs for displayYear PLUS N prior years (for the analytics query).
 * Returns years in ascending order: [displayYear-N, ..., displayYear].
 * Total IDs = at most (N+1) × 53 = 318 for N=5.
 */
export function generateQueryPeriods(displayYear: number, priorYears: number): string[] {
    return Array.from(
        { length: priorYears + 1 },
        (_, i) => displayYear - priorYears + i
    ).flatMap(weekPeriodIdsForYear)
}

/**
 * Returns the years that constitute the baseline window:
 * the N years before displayYear (excludes displayYear).
 * Example: baselineYears(2026, 5) = [2021, 2022, 2023, 2024, 2025]
 */
export function baselineYears(displayYear: number, count: number): number[] {
    return Array.from({ length: count }, (_, i) => displayYear - count + i)
}
