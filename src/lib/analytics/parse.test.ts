import { parseAnalyticsResponse, parseAnalyticsResponseByOu } from './parse'
import type { RawAnalyticsResponse } from './parse'

// Helper to build a minimal RawAnalyticsResponse from positional string[][] rows.
// Rows are passed UNCHANGED — no conversion to named objects — matching the live
// Analytics API contract (01-RESEARCH.md:472-490).
function makeResponse(rows: string[][]): RawAnalyticsResponse {
    return {
        headers: [
            { name: 'dx' }, { name: 'pe' }, { name: 'ou' }, { name: 'value' },
        ],
        rows,
        metaData: {},
    }
}

describe('parseAnalyticsResponse', () => {
    /**
     * Fixture 1: absent row is null (D-13 — missing report, not coerced to 0)
     * Input: only 2026W01 has a row; 2026W02 is absent
     * Expected: week 1 = 15, week 2 = null
     */
    it('treats absent period row as null (missing report, not 0) [D-13]', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W01', 'OU123', '15'],
        ])
        const allPeriodIds = ['2026W01', '2026W02']
        const { displayYearData } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [])

        expect(displayYearData.get(1)).toBe(15)
        expect(displayYearData.get(2)).toBeNull()
    })

    /**
     * Fixture 2: reported zero is 0 (not null) [D-13]
     * Input: 2026W03 has a row with value '0'
     * Expected: week 3 = 0 (not null — it was a reported zero)
     */
    it('treats row with value "0" as reported zero (0, not null) [D-13]', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W03', 'OU123', '0'],
        ])
        const allPeriodIds = ['2026W03']
        const { displayYearData } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [])

        expect(displayYearData.get(3)).toBe(0)
    })

    /**
     * Fixture 3: UID preference — CASES_DX_NEW wins over CASES_DX_OLD [Pitfall 3]
     * Input: both UIDs present for 2026W04 (new=10, old=20)
     * Expected: week 4 = 10 (new UID preferred)
     */
    it('prefers CASES_DX_NEW (Ak6JvvdNbSB) over CASES_DX_OLD when both present for same period [Pitfall 3]', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W04', 'OU123', '10'],
            ['gzxF71bqYP8', '2026W04', 'OU123', '20'],
        ])
        const allPeriodIds = ['2026W04']
        const { displayYearData } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [])

        expect(displayYearData.get(4)).toBe(10)
    })

    /**
     * Fixture 4: old UID falls back when new UID absent
     * Input: only gzxF71bqYP8='30' for 2021W05, displayYear=2026, priorYears=[2021]
     * Expected: priorYearsData[0].weeks.get(5) = 30
     */
    it('falls back to CASES_DX_OLD (gzxF71bqYP8) when CASES_DX_NEW absent for a period', () => {
        const raw = makeResponse([
            ['gzxF71bqYP8', '2021W05', 'OU123', '30'],
        ])
        const allPeriodIds = ['2021W05']
        const { priorYearsData } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [2021])

        expect(priorYearsData).toHaveLength(1)
        expect(priorYearsData[0].year).toBe(2021)
        expect(priorYearsData[0].weeks.get(5)).toBe(30)
    })

    /**
     * Fixture 5: reporting rate parsed for displayYear periods
     * Input: FhEI5cBJsEv.REPORTING_RATE row for 2026W01 = '85.7'
     * Expected: reportingRate.get(1) = 85.7
     */
    it('parses reporting rate rows into reportingRate map for displayYear [DATA-03]', () => {
        const raw = makeResponse([
            ['FhEI5cBJsEv.REPORTING_RATE', '2026W01', 'OU123', '85.7'],
        ])
        const allPeriodIds = ['2026W01']
        const { reportingRate } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [])

        expect(reportingRate.get(1)).toBeCloseTo(85.7)
    })

    /**
     * Fixture A (regression — crash reproducer): live Analytics API returns
     * positional string[][] rows, NOT named objects. With the OLD parse.ts that reads
     * row.dx, row.pe, row.value (named keys), this test would throw or return wrong
     * values. After the GREEN fix, it returns displayYearData.get(1) === 15.
     */
    it('reads positional string[][] rows correctly (live Analytics contract) [regression]', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W01', 'OU123', '15'],
        ])
        const allPeriodIds = ['2026W01']
        const { displayYearData } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [])

        expect(displayYearData.get(1)).toBe(15)
    })

    /**
     * Fixture B (reporting-rate positional — crash reproducer): With OLD code,
     * row.dx was undefined and row.dx.startsWith() threw — reproducing the original
     * white-screen crash. After the GREEN fix, reportingRate.get(1) is ~85.7.
     */
    it('reads positional reporting-rate row without crashing [regression — crash reproducer]', () => {
        const raw = makeResponse([
            ['FhEI5cBJsEv.REPORTING_RATE', '2026W01', 'OU123', '85.7'],
        ])
        const allPeriodIds = ['2026W01']
        const { reportingRate } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [])

        expect(reportingRate.get(1)).toBeCloseTo(85.7)
    })

    /**
     * Fixture C (regression — period-ID padding mismatch): the live Analytics API
     * normalizes weekly period IDs in `rows` to the NON-padded form ("2026W1",
     * "2026W10") even though the request and `weekPeriodIdsForYear` use the padded
     * form ("2026W01", "2026W10"). Before the canonicalPe fix, byPeriod was keyed by
     * the raw non-padded row pe while lookups used the padded allPeriodIds — so every
     * single-digit week (1–9) missed and resolved to null, rendering an empty
     * dashboard. After the fix, padded lookups match non-padded rows.
     */
    it('matches non-padded API row periods ("2026W1") against padded expected set ("2026W01") [regression — padding]', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W1', 'OU123', '242'],   // non-padded (live API form)
            ['Ak6JvvdNbSB', '2026W9', 'OU123', '243'],   // single-digit week
            ['Ak6JvvdNbSB', '2026W10', 'OU123', '149'],  // double-digit week
            ['FhEI5cBJsEv.REPORTING_RATE', '2026W1', 'OU123', '84.8'],
        ])
        // Expected set is zero-padded, as weekPeriodIdsForYear generates it.
        const allPeriodIds = ['2026W01', '2026W09', '2026W10']
        const { displayYearData, reportingRate } = parseAnalyticsResponse(
            raw,
            allPeriodIds,
            2026,
            []
        )

        // Before the fix these were all null (mismatched padding).
        expect(displayYearData.get(1)).toBe(242)
        expect(displayYearData.get(9)).toBe(243)
        expect(displayYearData.get(10)).toBe(149)
        expect(reportingRate.get(1)).toBeCloseTo(84.8)
    })

    /**
     * Fixture D (regression — padding in prior/baseline years): baseline rows also
     * arrive non-padded from the live API. Confirms the canonical-period fix applies
     * to priorYearsData lookups, not just the display year — otherwise threshold
     * baselines would silently compute from all-null data.
     */
    it('matches non-padded baseline row periods against padded expected set [regression — padding, baseline]', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2021W1', 'OU123', '153'],   // non-padded baseline row
            ['gzxF71bqYP8', '2021W5', 'OU123', '92'],
        ])
        const allPeriodIds = ['2021W01', '2021W05']
        const { priorYearsData } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [2021])

        expect(priorYearsData[0].weeks.get(1)).toBe(153)
        expect(priorYearsData[0].weeks.get(5)).toBe(92)
    })

    /**
     * Fixture E (CR-03 same-prefix non-RR): a dx that starts with the same 11-char UID
     * prefix as REPORTING_RATE_DX but ends with a different suffix must NOT be classified
     * as a reporting-rate row.
     * Input: dx='FhEI5cBJsEv.SOMETHING_ELSE' (same prefix, different suffix), value='99'
     * Expected: reportingRate.get(1) is null — it was never treated as RR.
     */
    it('does NOT classify same-prefix non-RR dx as a reporting rate row (CR-03)', () => {
        const raw = makeResponse([
            ['FhEI5cBJsEv.SOMETHING_ELSE', '2026W01', 'OU123', '99'],
        ])
        const allPeriodIds = ['2026W01']
        const { reportingRate } = parseAnalyticsResponse(raw, allPeriodIds, 2026, [])

        expect(reportingRate.get(1)).toBeNull()
    })
})

describe('parseAnalyticsResponseByOu', () => {
    /**
     * Fixture 1: two OUs with data for the same period → Map has 2 entries with correct buckets.
     * OU-A: week 1 = 10; OU-B: week 1 = 20. displayYear=2026, priorYears=[].
     */
    it('splits rows by ouId — two OUs produce 2 Map entries with correct displayYearData', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W01', 'OU-A', '10'],
            ['Ak6JvvdNbSB', '2026W01', 'OU-B', '20'],
        ])
        const allPeriodIds = ['2026W01']
        const result = parseAnalyticsResponseByOu(raw, allPeriodIds, 2026, [])

        expect(result.size).toBe(2)
        expect(result.get('OU-A')?.displayYearData.get(1)).toBe(10)
        expect(result.get('OU-B')?.displayYearData.get(1)).toBe(20)
    })

    /**
     * Fixture 2: OU absent from analytics entirely → NOT in Map.
     * Left-join is the view layer's responsibility, not the parser's.
     */
    it('does NOT include absent OUs in the result Map (left-join is view-layer responsibility)', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W01', 'OU-A', '10'],
            ['Ak6JvvdNbSB', '2026W01', 'OU-B', '20'],
        ])
        const allPeriodIds = ['2026W01']
        const result = parseAnalyticsResponseByOu(raw, allPeriodIds, 2026, [])

        expect(result.has('OU-C')).toBe(false)
    })

    /**
     * Fixture 3: non-padded period ID normalization (Pitfall 3 regression guard).
     * Row uses '2026W1'; allPeriodIds uses '2026W01'. canonicalPe must match them.
     */
    it('matches non-padded row period IDs against padded allPeriodIds via canonicalPe (Pitfall 3)', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W1', 'OU-A', '10'],   // non-padded (live API form)
        ])
        const allPeriodIds = ['2026W01']
        const result = parseAnalyticsResponseByOu(raw, allPeriodIds, 2026, [])

        // Must be 10, not null — canonicalPe normalization works in multi-OU parser
        expect(result.get('OU-A')?.displayYearData.get(1)).toBe(10)
    })

    /**
     * Fixture 4: prior-year bucketing.
     * Row for OU-A in year 2025 week 3 → priorYearsData entry for year=2025, weeks.get(3)=value.
     */
    it('buckets prior-year rows into priorYearsData per ouId', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2025W03', 'OU-A', '42'],
        ])
        const allPeriodIds = ['2025W03']
        const result = parseAnalyticsResponseByOu(raw, allPeriodIds, 2026, [2025])

        const ouA = result.get('OU-A')
        expect(ouA).toBeDefined()
        const priorYear = ouA?.priorYearsData.find(y => y.year === 2025)
        expect(priorYear).toBeDefined()
        expect(priorYear?.weeks.get(3)).toBe(42)
    })

    /**
     * Fixture 5 (CR-01 county exclusion): when countyId='COUNTY-X' is passed,
     * a row whose ou === 'COUNTY-X' must NOT appear in the returned Map.
     * The sub-county row (ou='SC-A') MUST still appear — only the county aggregate
     * is excluded.
     */
    it('excludes the county-aggregate row when countyId guard is passed (CR-01)', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W01', 'COUNTY-X', '999'],
            ['Ak6JvvdNbSB', '2026W01', 'SC-A', '42'],
        ])
        const allPeriodIds = ['2026W01']
        const result = parseAnalyticsResponseByOu(raw, allPeriodIds, 2026, [], 'COUNTY-X')

        expect(result.has('COUNTY-X')).toBe(false)
        expect(result.get('SC-A')).toBeDefined()
        expect(result.get('SC-A')?.displayYearData.get(1)).toBe(42)
    })

    /**
     * Fixture 6 (CR-01 backward compat): calling parseAnalyticsResponseByOu without
     * the fifth countyId argument must still return ALL OU rows as before.
     * No county row is silently dropped when no guard is provided.
     */
    it('returns all OU rows when no countyId guard is provided (CR-01 backward compat)', () => {
        const raw = makeResponse([
            ['Ak6JvvdNbSB', '2026W01', 'COUNTY-X', '999'],
            ['Ak6JvvdNbSB', '2026W01', 'SC-A', '42'],
        ])
        const allPeriodIds = ['2026W01']
        const result = parseAnalyticsResponseByOu(raw, allPeriodIds, 2026, [])

        expect(result.has('COUNTY-X')).toBe(true)
        expect(result.get('COUNTY-X')?.displayYearData.get(1)).toBe(999)
        expect(result.has('SC-A')).toBe(true)
    })
})
