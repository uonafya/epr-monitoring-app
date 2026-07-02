// Run with: cd new && yarn d2-app-scripts test src/lib/threshold/index.test.ts
import { computeThresholds, detectOutbreak, quantileInclusive, thresholdBreach, WeekThreshold } from '.'

describe('thresholdBreach', () => {
    it("returns 'action' when cases reach or exceed the action threshold", () => {
        expect(thresholdBreach(800, 300, 745)).toBe('action')
        expect(thresholdBreach(745, 300, 745)).toBe('action') // at-or-above: exactly on the line breaches
    })

    it("returns 'alert' when cases reach alert but not action", () => {
        expect(thresholdBreach(400, 300, 745)).toBe('alert')
        expect(thresholdBreach(300, 300, 745)).toBe('alert') // exactly on the alert line breaches
    })

    it("returns 'none' when cases are below the alert threshold", () => {
        expect(thresholdBreach(299, 300, 745)).toBe('none')
        expect(thresholdBreach(120, 300, 745)).toBe('none')
    })

    it("returns 'none' for missing cases or null thresholds (insufficient history)", () => {
        expect(thresholdBreach(null, 300, 745)).toBe('none')
        expect(thresholdBreach(900, null, null)).toBe('none')
    })
})

// Helper: build a priorYearData entry from a plain object mapping week -> value
function makeYear(year: number, weekValues: Record<number, number | null>): {
    year: number
    weeks: Map<number, number | null>
} {
    return { year, weeks: new Map(Object.entries(weekValues).map(([k, v]) => [Number(k), v])) }
}

describe('computeThresholds', () => {
    // -------------------------------------------------------------------------
    // Fixture 1: standard 5-value baseline, week 14
    // sorted = [10, 20, 30, 40, 50]
    // alert (Q2/median of all 5) = 30
    // action (median+Q3 per D-14: 30+40) = 70
    // -------------------------------------------------------------------------
    describe('Fixture 1: 5-value baseline, week 14', () => {
        const priorYears = [
            makeYear(2021, { 14: 10 }),
            makeYear(2022, { 14: 20 }),
            makeYear(2023, { 14: 30 }),
            makeYear(2024, { 14: 40 }),
            makeYear(2025, { 14: 50 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week14 = results.find(r => r.week === 14)!

        it('alert equals Q2/median (30) for sorted [10,20,30,40,50]', () => {
            expect(week14.alert).toBe(30)
        })

        it('action equals median+Q3 (70) for sorted [10,20,30,40,50] (D-14)', () => {
            expect(week14.action).toBe(70)
        })

        it('insufficientHistory is false with 5 contributing years', () => {
            expect(week14.insufficientHistory).toBe(false)
        })

        it('inputs.usedYears contains all 5 years', () => {
            expect(week14.inputs.usedYears).toEqual([2021, 2022, 2023, 2024, 2025])
        })
    })

    // -------------------------------------------------------------------------
    // Fixture 2: Anti-regression — action is median+Q3 (D-14), NOT pure Q3
    // For [10,20,30,40,50]: median=30, Q3=40, action=median+Q3=70
    // -------------------------------------------------------------------------
    it('action threshold is median+Q3 (70), NOT pure Q3 (40) — anti-regression (D-14)', () => {
        const priorYears = [
            makeYear(2021, { 1: 10 }),
            makeYear(2022, { 1: 20 }),
            makeYear(2023, { 1: 30 }),
            makeYear(2024, { 1: 40 }),
            makeYear(2025, { 1: 50 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week1 = results.find(r => r.week === 1)!
        // Must be 70 (median+Q3 = 30+40 per D-14)
        expect(week1.action).toBe(70)
    })

    // -------------------------------------------------------------------------
    // Fixture 3: D-16 LOWER BOUNDARY — exactly 2 non-null years IS sufficient.
    // With MIN_BASELINE_YEARS=2: usedYears.length=2, 2 < 2 = false → sufficient.
    // priorYears week 7 has values: [null, null, null, 15, 22], sorted=[15,22]
    // alert  = quantileInclusive([15,22], 0.5) = 15 + 0.5*(22-15) = 18.5
    // action = alert + quantileInclusive([15,22], 0.75) = 18.5 + (15 + 0.75*7=20.25) = 38.75
    // -------------------------------------------------------------------------
    it('D-16 boundary: exactly 2 non-null years → insufficientHistory=false, computes real threshold (D-16)', () => {
        const priorYears = [
            makeYear(2021, {}),        // week 7 absent = null
            makeYear(2022, {}),        // week 7 absent = null
            makeYear(2023, {}),        // week 7 absent = null
            makeYear(2024, { 7: 15 }),
            makeYear(2025, { 7: 22 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week7 = results.find(r => r.week === 7)!
        // 2 years meets the ≥2 threshold (D-16: 2 years is the minimum-sufficient boundary)
        expect(week7.insufficientHistory).toBe(false)
        expect(week7.alert).toBe(18.5)
        expect(week7.action).toBe(38.75)
    })

    // -------------------------------------------------------------------------
    // n=1 boundary: exactly 1 non-null year → insufficient (1 < 2 = true)
    // -------------------------------------------------------------------------
    it('D-16 boundary: exactly 1 non-null year → insufficientHistory=true (<2 yrs)', () => {
        const priorYears = [
            makeYear(2021, {}),        // week 7 absent = null
            makeYear(2022, {}),        // week 7 absent = null
            makeYear(2023, {}),        // week 7 absent = null
            makeYear(2024, {}),        // week 7 absent = null
            makeYear(2025, { 7: 10 }), // only this year contributes
        ]
        const results = computeThresholds(priorYears, 2025)
        const week7 = results.find(r => r.week === 7)!
        expect(week7.insufficientHistory).toBe(true)
        expect(week7.alert).toBeNull()
        expect(week7.action).toBeNull()
    })

    // -------------------------------------------------------------------------
    // Fixture 4: D-13 missing vs zero — all reported zeros contribute
    // priorYears week 5 has values: [0, 0, 0, 0, 0]
    // -------------------------------------------------------------------------
    it('treats reported zero (0) as valid contributing data, not missing (D-13)', () => {
        const priorYears = [
            makeYear(2021, { 5: 0 }),
            makeYear(2022, { 5: 0 }),
            makeYear(2023, { 5: 0 }),
            makeYear(2024, { 5: 0 }),
            makeYear(2025, { 5: 0 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week5 = results.find(r => r.week === 5)!
        expect(week5.insufficientHistory).toBe(false)
        expect(week5.alert).toBe(0)
        expect(week5.action).toBe(0)
    })

    // -------------------------------------------------------------------------
    // Fixture 5: D-13 null excluded from baseline
    // priorYears week 9: [10, null, 30, null, 50]
    // contributing = [10, 30, 50], sorted = [10,30,50]
    // alert = 30 (median of 3), action = median+Q3 = 30+40 = 70 (D-14)
    // -------------------------------------------------------------------------
    describe('Fixture 5: null excluded from baseline (D-13)', () => {
        const priorYears = [
            makeYear(2021, { 9: 10 }),
            makeYear(2022, {}),        // week 9 absent = null
            makeYear(2023, { 9: 30 }),
            makeYear(2024, {}),        // week 9 absent = null
            makeYear(2025, { 9: 50 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week9 = results.find(r => r.week === 9)!

        it('insufficientHistory is false with 3 qualifying years', () => {
            expect(week9.insufficientHistory).toBe(false)
        })

        it('alert = 30 (median of [10,30,50])', () => {
            expect(week9.alert).toBe(30)
        })

        it('action = 70 (median=30, Q3=40, action=median+Q3 per D-14)', () => {
            expect(week9.action).toBe(70)
        })

        it('inputs.usedYears.length = 3 (nulls excluded)', () => {
            expect(week9.inputs.usedYears.length).toBe(3)
        })

        it('inputs.yearValues.length = 5 (all years including nulls — D-09)', () => {
            expect(week9.inputs.yearValues.length).toBe(5)
        })
    })

    // -------------------------------------------------------------------------
    // Fixture 6: week-53 in 53-week display year (2026)
    // Prior years 2021-2025 all have 52 weeks → absent W53 → all null
    // Result: insufficientHistory=true for week 53
    // -------------------------------------------------------------------------
    it('week 53 in 2026 with no prior 53-week years → insufficientHistory=true (D-01)', () => {
        // 2021-2025 are all 52-week years; week 53 absent in all → null
        const priorYears = [
            makeYear(2021, {}),   // no week 53
            makeYear(2022, {}),   // no week 53
            makeYear(2023, {}),   // no week 53
            makeYear(2024, {}),   // no week 53
            makeYear(2025, {}),   // no week 53
        ]
        const results = computeThresholds(priorYears, 2026)  // 2026 is a 53-week year
        const week53 = results.find(r => r.week === 53)!
        expect(week53).toBeDefined()
        expect(week53.insufficientHistory).toBe(true)
        expect(week53.alert).toBeNull()
        expect(week53.action).toBeNull()
    })

    // -------------------------------------------------------------------------
    // Fixture 7: display year determines result count (D-02)
    // -------------------------------------------------------------------------
    it('computeThresholds returns 53 entries for displayYear=2026 (D-02)', () => {
        const priorYears = [
            makeYear(2021, {}),
            makeYear(2022, {}),
            makeYear(2023, {}),
            makeYear(2024, {}),
            makeYear(2025, {}),
        ]
        const results2026 = computeThresholds(priorYears, 2026)
        expect(results2026.length).toBe(53)
    })

    it('computeThresholds returns 52 entries for displayYear=2025 (D-02)', () => {
        const priorYears = [
            makeYear(2020, {}),
            makeYear(2021, {}),
            makeYear(2022, {}),
            makeYear(2023, {}),
            makeYear(2024, {}),
        ]
        const results2025 = computeThresholds(priorYears, 2025)
        expect(results2025.length).toBe(52)
    })

    // -------------------------------------------------------------------------
    // Fixture 8: yearValues includes ALL prior years (including nulls) for D-09 audit transparency
    // -------------------------------------------------------------------------
    it('inputs.yearValues includes all prior years regardless of null (D-09)', () => {
        const priorYears = [
            makeYear(2021, { 3: 100 }),
            makeYear(2022, {}),         // null for week 3
            makeYear(2023, { 3: 200 }),
            makeYear(2024, {}),         // null for week 3
            makeYear(2025, { 3: 300 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week3 = results.find(r => r.week === 3)!
        // All 5 years must appear in yearValues (even the two with null)
        expect(week3.inputs.yearValues.length).toBe(5)
        // Null values are present in yearValues
        const nullEntries = week3.inputs.yearValues.filter(yv => yv.value === null)
        expect(nullEntries.length).toBe(2)
    })

    // -------------------------------------------------------------------------
    // D-14 canonical 5-year fixture [3,4,5,10,14] from reference workbook
    // sorted = [3,4,5,10,14]
    // alert  = quantileInclusive([3,4,5,10,14], 0.5) = sorted[2] = 5 (odd-N exact middle)
    // Q3     = quantileInclusive([3,4,5,10,14], 0.75) = 10
    // action = median+Q3 = 5+10 = 15
    // -------------------------------------------------------------------------
    describe('D-14 canonical 5-year fixture [3,4,5,10,14] from reference workbook', () => {
        const priorYears = [
            makeYear(2021, { 20: 3 }),
            makeYear(2022, { 20: 4 }),
            makeYear(2023, { 20: 5 }),
            makeYear(2024, { 20: 10 }),
            makeYear(2025, { 20: 14 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week20 = results.find(r => r.week === 20)!

        it('alert = 5 (median, odd-N exact middle)', () => {
            expect(week20.alert).toBe(5)
        })

        it('action = 15 (median 5 + Q3 10)', () => {
            expect(week20.action).toBe(15)
        })

        it('insufficientHistory is false with 5 contributing years', () => {
            expect(week20.insufficientHistory).toBe(false)
        })
    })

    // -------------------------------------------------------------------------
    // D-14 even-N Nginyang reference workbook [0,1,7,15] → alert=4, action=13
    // sorted = [0,1,7,15]
    // alert  = quantileInclusive([0,1,7,15], 0.5): h=2.5 → 1+0.5*(7-1) = 4
    // Q3     = quantileInclusive([0,1,7,15], 0.75): h=3.25 → 7+0.25*(15-7) = 9
    // action = median+Q3 = 4+9 = 13
    // -------------------------------------------------------------------------
    describe('D-14 even-N Nginyang reference workbook [0,1,7,15] → alert=4, action=13', () => {
        const priorYears = [
            makeYear(2021, { 1: 0 }),
            makeYear(2022, { 1: 1 }),
            makeYear(2023, { 1: 7 }),
            makeYear(2024, { 1: 15 }),
            makeYear(2025, {}),         // no week-1 entry → null
        ]
        const results = computeThresholds(priorYears, 2025)
        const week1 = results.find(r => r.week === 1)!

        it('alert = 4', () => {
            expect(week1.alert).toBe(4)
        })

        it('action = 13', () => {
            expect(week1.action).toBe(13)
        })

        it('insufficientHistory is false with 4 contributing years', () => {
            expect(week1.insufficientHistory).toBe(false)
        })

        it('inputs.usedYears.length = 4 (2025 null excluded)', () => {
            expect(week1.inputs.usedYears.length).toBe(4)
        })
    })

    // -------------------------------------------------------------------------
    // D-14 even-N [6,11,16,28] → alert=13.5, action=32.5
    // sorted = [6,11,16,28]
    // alert  = quantileInclusive([6,11,16,28], 0.5): h=2.5 → 11+0.5*(16-11) = 13.5
    // Q3     = quantileInclusive([6,11,16,28], 0.75): h=3.25 → 16+0.25*(28-16) = 19
    // action = median+Q3 = 13.5+19 = 32.5
    // -------------------------------------------------------------------------
    describe('D-14 even-N [6,11,16,28] → alert=13.5, action=32.5', () => {
        const priorYears = [
            makeYear(2022, { 2: 6 }),
            makeYear(2023, { 2: 11 }),
            makeYear(2024, { 2: 16 }),
            makeYear(2025, { 2: 28 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week2 = results.find(r => r.week === 2)!

        it('alert = 13.5', () => {
            expect(week2.alert).toBe(13.5)
        })

        it('action = 32.5', () => {
            expect(week2.action).toBe(32.5)
        })

        it('insufficientHistory is false with 4 contributing years', () => {
            expect(week2.insufficientHistory).toBe(false)
        })
    })

    // -------------------------------------------------------------------------
    // D-14 n=2 [0,1] — exactly MIN_BASELINE_YEARS=2 is sufficient (D-16)
    // sorted = [0,1]
    // alert  = quantileInclusive([0,1], 0.5): h=1.5 → 0+0.5*(1-0) = 0.5
    // Q3     = quantileInclusive([0,1], 0.75): h=1.75 → 0+0.75*(1-0) = 0.75
    // action = median+Q3 = 0.5+0.75 = 1.25
    // -------------------------------------------------------------------------
    describe('D-14 n=2 [0,1] — exactly MIN_BASELINE_YEARS=2 is sufficient (D-16)', () => {
        const priorYears = [
            makeYear(2024, { 3: 0 }),
            makeYear(2025, { 3: 1 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week3 = results.find(r => r.week === 3)!

        it('insufficientHistory is false (2 years meets the ≥2 minimum)', () => {
            expect(week3.insufficientHistory).toBe(false)
        })

        it('alert = 0.5', () => {
            expect(week3.alert).toBe(0.5)
        })

        it('action = 1.25', () => {
            expect(week3.action).toBe(1.25)
        })
    })

    // -------------------------------------------------------------------------
    // D-14 ALERT Chesirimion spot-check [2,3,31,32,13] → median=13
    // sorted = [2,3,13,31,32]
    // alert  = quantileInclusive([2,3,13,31,32], 0.5) = sorted[2] = 13 (odd-N exact middle)
    // -------------------------------------------------------------------------
    it('D-14 ALERT Chesirimion [2,3,31,32,13] → median=13', () => {
        const priorYears = [
            makeYear(2021, { 5: 2 }),
            makeYear(2022, { 5: 3 }),
            makeYear(2023, { 5: 31 }),
            makeYear(2024, { 5: 32 }),
            makeYear(2025, { 5: 13 }),
        ]
        const results = computeThresholds(priorYears, 2025)
        const week5 = results.find(r => r.week === 5)!
        expect(week5.alert).toBe(13)
    })
})

// ---------------------------------------------------------------------------
// quantileInclusive contract (WR-G1): lock the empty-input and n=1 edge cases
// directly. The helper is otherwise only exercised transitively via
// computeThresholds; pinning its domain contract prevents a future caller
// (or a minYears=0 / MIN_BASELINE_YEARS=0 edit) silently producing NaN
// thresholds — the silent-failure class this module must resist.
// ---------------------------------------------------------------------------
describe('quantileInclusive contract (WR-G1)', () => {
    it('throws on empty input rather than returning NaN', () => {
        expect(() => quantileInclusive([], 0.5)).toThrow('quantileInclusive: empty input')
        expect(() => quantileInclusive([], 0.75)).toThrow('quantileInclusive: empty input')
    })

    it('returns the single value for n=1 (any p)', () => {
        expect(quantileInclusive([42], 0.5)).toBe(42)
        expect(quantileInclusive([42], 0.75)).toBe(42)
        expect(quantileInclusive([0], 0.5)).toBe(0)
    })
})

// ---------------------------------------------------------------------------
// detectOutbreak: consecutive action-threshold breach detector (D-08 / THRS-03)
// ---------------------------------------------------------------------------

/** Helper to build a week entry for detectOutbreak fixtures */
function w(week: number, cases: number | null, action: number | null) {
    return { week, cases, action }
}

describe('detectOutbreak', () => {
    // Fixture 1: >= 2 consecutive action breaches (default N=2) → true (D-08)
    it('returns true for >= 2 consecutive action breaches (default N=2)', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, 10, 5),
        ])).toBe(true)
    })

    // Fixture 2: run of exactly 1 (below default N=2) → false
    it('returns false for run of exactly 1 consecutive breach (below N=2)', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, 3, 5),
        ])).toBe(false)
    })

    // Fixture 3: 2 breaches separated by a non-breach week → false (run resets)
    it('returns false for 2 breaches separated by a non-breach week', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, 1, 5),
            w(3, 10, 5),
        ])).toBe(false)
    })

    // Fixture 4: null-action week between two action breaches → false (D-09 — null action breaks run)
    it('returns false when a null-action week interrupts two action breaches (D-09)', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, 10, null),
            w(3, 10, 5),
        ])).toBe(false)
    })

    // Fixture 5: null-cases week between two action breaches → false (D-09 — null cases breaks run)
    it('returns false when a null-cases week interrupts two action breaches (D-09)', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, null, 5),
            w(3, 10, 5),
        ])).toBe(false)
    })

    // Fixture 6: all-null series → false
    it('returns false for an all-null series', () => {
        expect(detectOutbreak([
            w(1, null, null),
            w(2, null, null),
        ])).toBe(false)
    })

    // Fixture 7: exactly N=3 consecutive breaches with consecutiveWeeks=3 → true
    it('returns true for exactly N=3 consecutive breaches when consecutiveWeeks=3', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, 10, 5),
            w(3, 10, 5),
        ], 3)).toBe(true)
    })

    // Fixture 8: N=2 consecutive breaches when consecutiveWeeks=3 → false (need 3 but have only 2)
    it('returns false for N=2 consecutive breaches when consecutiveWeeks=3', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, 10, 5),
        ], 3)).toBe(false)
    })

    // Fixture 9 (D-20): a breach run EARLIER in the year that has since subsided → false.
    // weeks 1-2 breach but the latest reported week (3) is below action → NOT currently in outbreak.
    it('returns false when an earlier breach run has subsided by the latest week (D-20)', () => {
        expect(detectOutbreak([
            w(1, 10, 5),
            w(2, 10, 5),
            w(3, 1, 5),
        ])).toBe(false)
    })

    // Fixture 10 (D-20): an ongoing outbreak through the latest weeks → true.
    // The run ends at the latest week (5), even though earlier weeks were calm.
    it('returns true for an outbreak ongoing through the latest week (D-20)', () => {
        expect(detectOutbreak([
            w(1, 1, 5),
            w(2, 1, 5),
            w(3, 1, 5),
            w(4, 10, 5),
            w(5, 10, 5),
        ])).toBe(true)
    })

    // Fixture 11 (D-20): reporting lag — the latest week has no report yet, but the most recent
    // REPORTED weeks (3-4) are breaching → still flagged. A not-yet-reported week must not clear it.
    it('returns true when latest week is unreported but prior reported weeks breach (D-20 lag)', () => {
        expect(detectOutbreak([
            w(1, 1, 5),
            w(2, 1, 5),
            w(3, 10, 5),
            w(4, 10, 5),
            w(5, null, 5),
        ])).toBe(true)
    })

    // Fixture 12 (D-20): order-independence — same data shuffled still anchors on the true latest week.
    it('is order-independent: sorts by week so the latest period is unambiguous (D-20)', () => {
        expect(detectOutbreak([
            w(3, 1, 5),
            w(1, 10, 5),
            w(2, 10, 5),
        ])).toBe(false) // latest week (3) is below action despite weeks 1-2 breaching
    })
})
