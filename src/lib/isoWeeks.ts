import {
    getISOWeeksInYear,
    getISOWeek,
    getISOWeekYear,
    startOfISOWeek,
    endOfISOWeek,
    addWeeks,
    format,
} from 'date-fns'

/**
 * Returns the number of ISO weeks in the given year (52 or 53).
 * Uses a mid-year date (July 1) to avoid timezone edge cases.
 */
export const getISOWeekCount = (year: number): number =>
    getISOWeeksInYear(new Date(year, 6, 1))

/**
 * Returns true for years with 53 ISO weeks (e.g. 2015, 2020, 2026, 2032).
 */
export const isWeek53Year = (year: number): boolean =>
    getISOWeekCount(year) === 53

/**
 * Returns all ISO week numbers for a given year: [1, 2, ..., 52] or [1, ..., 53].
 * Never returns 53 for a 52-week year.
 */
export const weekNumbers = (year: number): number[] =>
    Array.from({ length: getISOWeekCount(year) }, (_, i) => i + 1)

/** Current ISO week number (1–53) for today's date. */
export const currentISOWeek = (now: Date = new Date()): number =>
    getISOWeek(now)

/** Current ISO week-numbering year for today's date (may differ from calendar year near Jan 1 / Dec 31). */
export const currentISOWeekYear = (now: Date = new Date()): number =>
    getISOWeekYear(now)

/**
 * Highest week to display for a given display year:
 * - current ISO year → the current ISO week (don't render future weeks)
 * - past years → the full ISO week count (52 or 53)
 * Future display years (defensive) → 0 (nothing to show).
 */
export const lastWeekToDisplay = (displayYear: number, now: Date = new Date()): number => {
    const isoYear = currentISOWeekYear(now)
    if (displayYear < isoYear) return getISOWeekCount(displayYear)
    if (displayYear === isoYear) return currentISOWeek(now)
    return 0
}

/**
 * Start (Monday) and end (Sunday) calendar dates of ISO week `week` in `year`.
 *
 * ISO week 1 is the week containing Jan 4, so week 1's Monday = startOfISOWeek(Jan 4),
 * and week N's Monday = that + (N-1) weeks. End = the following Sunday. A week may span
 * a year boundary (e.g. week 1 can start in late December of the prior calendar year).
 */
export const isoWeekRange = (year: number, week: number): { start: Date; end: Date } => {
    const week1Monday = startOfISOWeek(new Date(year, 0, 4))
    const start = addWeeks(week1Monday, week - 1)
    const end = endOfISOWeek(start)
    return { start, end }
}

/** Compact date range for table cells, e.g. "2 Jun – 8 Jun". */
export const formatWeekRangeShort = (year: number, week: number): string => {
    const { start, end } = isoWeekRange(year, week)
    return `${format(start, 'd MMM')} – ${format(end, 'd MMM')}`
}

/** ISO date range for exports, e.g. "2026-06-02 – 2026-06-08". */
export const formatWeekRangeIso = (year: number, week: number): string => {
    const { start, end } = isoWeekRange(year, week)
    return `${format(start, 'yyyy-MM-dd')} – ${format(end, 'yyyy-MM-dd')}`
}
