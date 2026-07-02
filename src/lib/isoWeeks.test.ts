// Run with: cd new && yarn d2-app-scripts test src/lib/isoWeeks.test.ts
import {
    getISOWeekCount,
    isWeek53Year,
    weekNumbers,
    currentISOWeek,
    lastWeekToDisplay,
} from './isoWeeks'

describe('getISOWeekCount', () => {
    it('returns 53 for 2026 (53-week year)', () => {
        expect(getISOWeekCount(2026)).toBe(53)
    })

    it('returns 52 for 2025 (52-week year)', () => {
        expect(getISOWeekCount(2025)).toBe(52)
    })

    it('returns 53 for 2020 (53-week year)', () => {
        expect(getISOWeekCount(2020)).toBe(53)
    })

    it('returns 53 for 2015 (53-week year)', () => {
        expect(getISOWeekCount(2015)).toBe(53)
    })

    it('returns 52 for 2024 (52-week year)', () => {
        expect(getISOWeekCount(2024)).toBe(52)
    })
})

describe('isWeek53Year', () => {
    it('returns true for 2026', () => {
        expect(isWeek53Year(2026)).toBe(true)
    })

    it('returns true for 2020', () => {
        expect(isWeek53Year(2020)).toBe(true)
    })

    it('returns true for 2015', () => {
        expect(isWeek53Year(2015)).toBe(true)
    })

    it('returns false for 2025', () => {
        expect(isWeek53Year(2025)).toBe(false)
    })

    it('returns false for 2024', () => {
        expect(isWeek53Year(2024)).toBe(false)
    })
})

describe('weekNumbers', () => {
    it('returns array of length 53 for 2026', () => {
        expect(weekNumbers(2026).length).toBe(53)
    })

    it('returns array of length 52 for 2025', () => {
        expect(weekNumbers(2025).length).toBe(52)
    })

    it('always starts at 1', () => {
        expect(weekNumbers(2026)[0]).toBe(1)
        expect(weekNumbers(2025)[0]).toBe(1)
    })

    it('last element of 2026 is 53', () => {
        const weeks = weekNumbers(2026)
        expect(weeks[weeks.length - 1]).toBe(53)
    })

    it('last element of 2025 is 52', () => {
        const weeks = weekNumbers(2025)
        expect(weeks[weeks.length - 1]).toBe(52)
    })
})

describe('currentISOWeek', () => {
    it('returns the ISO week for a fixed date (2026-06-02 → week 23)', () => {
        // 2026-06-02 falls in ISO week 23 (Mon 2026-06-01 starts week 23)
        expect(currentISOWeek(new Date(2026, 5, 2))).toBe(23)
    })

    it('returns week 1 for early January (2025-01-02)', () => {
        expect(currentISOWeek(new Date(2025, 0, 2))).toBe(1)
    })
})

describe('lastWeekToDisplay', () => {
    const now = new Date(2026, 5, 2) // 2026-06-02, ISO week 23

    it('caps the current ISO year at the current week (no future weeks)', () => {
        expect(lastWeekToDisplay(2026, now)).toBe(23)
    })

    it('shows all weeks for a past 52-week year', () => {
        expect(lastWeekToDisplay(2025, now)).toBe(52)
    })

    it('shows all weeks for a past 53-week year', () => {
        expect(lastWeekToDisplay(2020, now)).toBe(53)
    })

    it('returns 0 for a future display year (defensive)', () => {
        expect(lastWeekToDisplay(2027, now)).toBe(0)
    })
})
