import { CASES_DX_NEW, CASES_DX_OLD, REPORTING_RATE_DX } from '../../constants/dhis2Ids'

/**
 * Runtime-configurable indicator ID set.
 * Both parse functions accept an optional `indicatorIds` param so that admin-configured
 * UIDs (from the Settings page / DHIS2 dataStore) are used when parsing analytics rows.
 * When omitted, the compile-time defaults from dhis2Ids.ts are used (backwards compat).
 */
export interface IndicatorIds {
    casesDxNew: string
    casesDxOld: string
    reportingRateDx: string
}

/**
 * Shape of a single analytics response header entry.
 * The DHIS2 Analytics API returns a `headers` array whose `name` fields
 * define the column order for the positional `rows` array.
 */
export interface AnalyticsHeader {
    name: string
}

/**
 * Raw shape of a DHIS2 Analytics API response.
 * rows is string[][] — each row is positional, ordered by the `headers` array.
 */
export interface RawAnalyticsResponse {
    headers: AnalyticsHeader[]
    rows: string[][]
    metaData: Record<string, unknown>
}

/** Helper: period ID → week number (e.g. "2026W14" → 14) */
function weekNum(pe: string): number {
    return parseInt(pe.slice(pe.indexOf('W') + 1), 10)
}

/** Helper: period ID → year number (e.g. "2026W14" → 2026) */
function yearNum(pe: string): number {
    return parseInt(pe.slice(0, 4), 10)
}

/**
 * Canonical (padding-agnostic) period key, e.g. both "2026W01" and "2026W1" → "2026W1".
 *
 * The Analytics API normalizes weekly period IDs in its `rows`/`dimensions` to the
 * NON-padded form ("2026W1"), even when the request used the zero-padded form
 * ("2026W01") that `weekPeriodIdsForYear` generates. Matching rows to the expected
 * period set by raw string equality therefore silently misses every period and
 * yields all-null data. Normalizing both sides through this helper fixes that and
 * is robust regardless of which side carries zero-padding.
 */
function canonicalPe(pe: string): string {
    return `${yearNum(pe)}W${weekNum(pe)}`
}

/**
 * Parse the analytics API response into per-year, per-week maps.
 * null = missing report (no row in API response).
 * 0   = reported zero (row present with value "0").
 * Never coerces absent rows to 0.
 *
 * Reads rows positionally via `headers.findIndex` — robust to column reordering.
 * Prefers CASES_DX_NEW over CASES_DX_OLD when both present for a period.
 * Applies NaN guard to protect against unexpected non-numeric API strings.
 * Skips malformed rows where dx or pe column cannot be resolved.
 */
export function parseAnalyticsResponse(
    raw: RawAnalyticsResponse,
    allPeriodIds: string[],       // expected complete set (to detect missing)
    displayYear: number,
    priorYears: number[],         // e.g. [2021, 2022, 2023, 2024, 2025]
    indicatorIds?: IndicatorIds
): {
    displayYearData: Map<number, number | null>      // keyed by ISO week number
    priorYearsData: Array<{ year: number; weeks: Map<number, number | null> }>
    reportingRate: Map<number, number | null>         // week → rate (0–100)
} {
    // Resolve runtime UIDs, falling back to compile-time defaults when not provided.
    const dxNew = indicatorIds?.casesDxNew ?? CASES_DX_NEW
    const dxOld = indicatorIds?.casesDxOld ?? CASES_DX_OLD
    const dxRr  = indicatorIds?.reportingRateDx ?? REPORTING_RATE_DX

    // Resolve column positions once from headers — robust to column reordering.
    const dxIdx    = raw.headers.findIndex(h => h.name === 'dx')
    const peIdx    = raw.headers.findIndex(h => h.name === 'pe')
    const valueIdx = raw.headers.findIndex(h => h.name === 'value')

    // Build a lookup: periodId → { newUid, oldUid, rr }
    const byPeriod = new Map<string, {
        newUid: number | null
        oldUid: number | null
        rr: number | null
    }>()

    for (const row of raw.rows) {
        // Read dx and pe positionally; skip malformed rows.
        const dx    = dxIdx    >= 0 ? row[dxIdx]    : undefined
        const pe    = peIdx    >= 0 ? row[peIdx]     : undefined
        const value = valueIdx >= 0 ? row[valueIdx]  : undefined

        if (!dx || !pe) continue   // malformed row guard

        // Key by canonical (padding-agnostic) period so non-padded API rows
        // ("2026W1") match the padded expected set ("2026W01").
        const key = canonicalPe(pe)
        const existing = byPeriod.get(key) ?? { newUid: null, oldUid: null, rr: null }
        // Coerce value: empty string → null; numeric string → number; non-numeric → null
        const rawNum = value === undefined || value === '' ? null : Number(value)
        const v = rawNum === null || isNaN(rawNum) ? null : rawNum

        if (dx === dxNew) {
            existing.newUid = v
        } else if (dx === dxOld) {
            existing.oldUid = v
        } else if (dx === `${dxRr}.REPORTING_RATE`) {
            // Exact compound-id match — mirrors the dimension requested in useAnalyticsQuery.ts
            // ('FhEI5cBJsEv.REPORTING_RATE'). startsWith was too loose; a future UID sharing this
            // prefix would silently land in reportingRate.
            existing.rr = v
        }
        byPeriod.set(key, existing)
    }

    // Prefer newUid; fall back to oldUid.
    // If byPeriod has no entry for a period, it is missing → null
    const casesValue = (pe: string): number | null => {
        const entry = byPeriod.get(canonicalPe(pe))
        if (!entry) return null  // missing = null
        return entry.newUid !== null ? entry.newUid : entry.oldUid
    }

    const displayYearData = new Map<number, number | null>()
    for (const pe of allPeriodIds.filter(pe => yearNum(pe) === displayYear)) {
        displayYearData.set(weekNum(pe), casesValue(pe))
    }

    const priorYearsData = priorYears.map(year => ({
        year,
        weeks: new Map(
            allPeriodIds
                .filter(pe => yearNum(pe) === year)
                .map(pe => [weekNum(pe), casesValue(pe)])
        ),
    }))

    const reportingRate = new Map<number, number | null>()
    for (const pe of allPeriodIds.filter(pe => yearNum(pe) === displayYear)) {
        const entry = byPeriod.get(canonicalPe(pe))
        reportingRate.set(weekNum(pe), entry?.rr ?? null)
    }

    return { displayYearData, priorYearsData, reportingRate }
}

/**
 * Parse a multi-OU analytics response into a Map<ouId, {displayYearData, priorYearsData}>.
 *
 * Groups rows by org-unit ID (resolved positionally from headers).
 * For each org-unit, applies the same canonicalPe normalization as parseAnalyticsResponse
 * and the same CASES_DX_NEW preference + NaN guard.
 *
 * Left-join semantics: org units with NO rows in the response are NOT present in the
 * returned Map — the view layer is responsible for left-joining against the full OU list.
 *
 * Defensive: if the 'ou' header column cannot be resolved (ouIdx === -1), returns an
 * empty Map.
 *
 * Does NOT build a reportingRate map — sub-county/facility views do not need it.
 *
 * @param raw          Raw DHIS2 Analytics API response.
 * @param allPeriodIds Full set of period IDs (padded or non-padded — normalized internally).
 * @param displayYear  Year to populate displayYearData for.
 * @param priorYears   Years to populate priorYearsData for.
 */
export function parseAnalyticsResponseByOu(
    raw: RawAnalyticsResponse,
    allPeriodIds: string[],
    displayYear: number,
    priorYears: number[],
    countyId?: string,
    indicatorIds?: IndicatorIds
): Map<string, {
    displayYearData: Map<number, number | null>
    priorYearsData: Array<{ year: number; weeks: Map<number, number | null> }>
}> {
    // Resolve runtime UIDs, falling back to compile-time defaults when not provided.
    const dxNew = indicatorIds?.casesDxNew ?? CASES_DX_NEW
    const dxOld = indicatorIds?.casesDxOld ?? CASES_DX_OLD
    const dxRr  = indicatorIds?.reportingRateDx ?? REPORTING_RATE_DX

    // Resolve column positions once — positional, robust to column reordering.
    const dxIdx    = raw.headers.findIndex(h => h.name === 'dx')
    const peIdx    = raw.headers.findIndex(h => h.name === 'pe')
    const valueIdx = raw.headers.findIndex(h => h.name === 'value')
    const ouIdx    = raw.headers.findIndex(h => h.name === 'ou')

    // Guard: missing 'ou' column in response headers → return empty Map.
    if (ouIdx === -1) return new Map()

    // Group rows by ouId: ouId → canonical-period → { newUid, oldUid }
    const byOu = new Map<string, Map<string, { newUid: number | null; oldUid: number | null }>>()

    for (const row of raw.rows) {
        const dx    = dxIdx    >= 0 ? row[dxIdx]    : undefined
        const pe    = peIdx    >= 0 ? row[peIdx]     : undefined
        const value = valueIdx >= 0 ? row[valueIdx]  : undefined
        const ou    = row[ouIdx]

        if (!dx || !pe || !ou) continue   // malformed row guard

        /**
         * Skip county aggregate row — DHIS2 ou:LEVEL-N;{countyId} dimension may return a row
         * where ou equals the county id itself (county-wide aggregate). This guard ensures the
         * county aggregate is never thresholded as if it were a child OU, which would produce
         * wildly inflated case counts and false outbreak flags.
         */
        if (countyId && ou === countyId) continue  // skip county aggregate row

        // Skip reporting-rate rows — not needed for sub-county/facility views
        // Exact compound-id match (same fix as parseAnalyticsResponse — see above).
        if (dx === `${dxRr}.REPORTING_RATE`) continue

        // Only process known cases dx UIDs
        if (dx !== dxNew && dx !== dxOld) continue

        const key = canonicalPe(pe)
        // Coerce value: empty string → null; numeric string → number; non-numeric → null
        const rawNum = value === undefined || value === '' ? null : Number(value)
        const v = rawNum === null || isNaN(rawNum) ? null : rawNum

        if (!byOu.has(ou)) byOu.set(ou, new Map())
        const ouMap = byOu.get(ou)!
        const existing = ouMap.get(key) ?? { newUid: null, oldUid: null }

        if (dx === dxNew) {
            existing.newUid = v
        } else if (dx === dxOld) {
            existing.oldUid = v
        }
        ouMap.set(key, existing)
    }

    const result = new Map<string, {
        displayYearData: Map<number, number | null>
        priorYearsData: Array<{ year: number; weeks: Map<number, number | null> }>
    }>()

    for (const [ouId, ouMap] of byOu) {
        // Prefer CASES_DX_NEW; fall back to CASES_DX_OLD.
        const casesValue = (pe: string): number | null => {
            const entry = ouMap.get(canonicalPe(pe))
            if (!entry) return null   // missing = null
            return entry.newUid !== null ? entry.newUid : entry.oldUid
        }

        const displayYearData = new Map<number, number | null>()
        for (const pe of allPeriodIds.filter(pe => yearNum(pe) === displayYear)) {
            displayYearData.set(weekNum(pe), casesValue(pe))
        }

        const priorYearsData = priorYears.map(year => ({
            year,
            weeks: new Map(
                allPeriodIds
                    .filter(pe => yearNum(pe) === year)
                    .map(pe => [weekNum(pe), casesValue(pe)])
            ),
        }))

        result.set(ouId, { displayYearData, priorYearsData })
    }

    return result
}
