import { getISOWeekCount } from '../isoWeeks'
import { MIN_BASELINE_YEARS, OUTBREAK_CONSECUTIVE_WEEKS } from '../../constants/dhis2Ids'

/**
 * null = missing report (not present in analytics response)
 * number = cases (may be 0 = reported zero)
 */
export type WeekValues = (number | null)[]

export interface ThresholdInputs {
    yearValues: Array<{ year: number; value: number | null }>
    /** Years with non-null values that actually contributed to the calculation */
    usedYears: number[]
    alert: number | null
    action: number | null
}

export interface WeekThreshold {
    week: number
    alert: number | null
    action: number | null
    inputs: ThresholdInputs
    /** true when usedYears.length < MIN_BASELINE_YEARS — no threshold line should be drawn */
    insufficientHistory: boolean
}

/**
 * Excel QUARTILE.INC (R-7 linear interpolation at percentile p).
 *
 * Formula: h = 1 + (n-1)*p; result = x[floor(h)-1] + frac*(x[ceil(h)-1] - x[floor(h)-1])
 * where x is the ascending-sorted input, h is a 1-based position, and frac = h - floor(h).
 *
 * At p=0.5 this reproduces the standard median (even-N averages the two middles,
 * odd-N picks the exact middle). At p=0.75 it reproduces Excel QUARTILE.INC exactly.
 *
 * Pinned examples: [0,1,7,15]: Q2=4, Q3=9 | [6,11,16,28]: Q2=13.5, Q3=19 |
 * [10,20,30,40,50]: Q2=30, Q3=40
 */
export function quantileInclusive(sorted: number[], p: number): number {
    const n = sorted.length
    if (n === 0) throw new Error('quantileInclusive: empty input')
    if (n === 1) return sorted[0]
    const h = 1 + (n - 1) * p
    const lo = Math.floor(h) - 1
    const hi = Math.ceil(h) - 1
    const frac = h - Math.floor(h)
    return sorted[lo] + frac * (sorted[hi] - sorted[lo])
}

export type BreachLevel = 'none' | 'alert' | 'action'

/**
 * Classify a week's observed cases against its alert/action thresholds.
 * - 'action' when cases reach OR exceed the action threshold (highest severity)
 * - 'alert'  when cases reach the alert threshold but not the action threshold
 * - 'none'   otherwise, or when cases is missing, or when thresholds are null
 *            (insufficient history — no line drawn, so no breach classification).
 */
export function thresholdBreach(
    cases: number | null,
    alert: number | null,
    action: number | null
): BreachLevel {
    if (cases === null) return 'none'
    if (action !== null && cases >= action) return 'action'
    if (alert !== null && cases >= alert) return 'alert'
    return 'none'
}

/**
 * Compute per-week thresholds for the display year.
 *
 * @param priorYearData  Array of {year, weeks} for years BEFORE displayYear,
 *                       in ascending order. weeks: Map<isoWeek, number|null>.
 *                       Absent map key = missing report = null.
 *                       Map key present with value 0 = reported zero (valid data).
 * @param displayYear    Year being charted — determines week count via getISOWeekCount.
 * @param minYears       Min qualifying non-null years required (default MIN_BASELINE_YEARS = 2).
 */
export function computeThresholds(
    priorYearData: Array<{ year: number; weeks: Map<number, number | null> }>,
    displayYear: number,
    minYears = MIN_BASELINE_YEARS
): WeekThreshold[] {
    const displayWeekCount = getISOWeekCount(displayYear)
    const results: WeekThreshold[] = []

    for (let week = 1; week <= displayWeekCount; week++) {
        const yearValues = priorYearData.map(({ year, weeks }) => ({
            year,
            // Absent key = missing = null; present key (even 0) = valid data
            value: weeks.has(week) ? (weeks.get(week) as number | null) : null,
        }))

        // Only non-null values contribute to the baseline (missing ≠ zero)
        const contributing = yearValues
            .filter(yv => yv.value !== null)
            .map(yv => yv.value as number)

        const usedYears = yearValues
            .filter(yv => yv.value !== null)
            .map(yv => yv.year)

        const insufficientHistory = usedYears.length < minYears

        let alert: number | null = null
        let action: number | null = null

        if (!insufficientHistory) {
            const sorted = [...contributing].sort((a, b) => a - b)
            // Alert = Q2 (median); Action = median + Q3. Zero baselines correctly yield alert=action=0.
            alert = quantileInclusive(sorted, 0.5)
            action = quantileInclusive(sorted, 0.5) + quantileInclusive(sorted, 0.75)
        }

        results.push({
            week,
            alert,
            action,
            inputs: { yearValues, usedYears, alert, action },
            insufficientHistory,
        })
    }

    return results
}

/**
 * Detect whether an org unit is CURRENTLY in a possible outbreak — anchored to the latest
 * period, not the whole year. Returns true when the most recent >= consecutiveWeeks
 * *reported* epi-weeks are each at or above the action threshold.
 *
 * "Latest period" semantics: the run is evaluated from the most recent week backward, so a
 * breach run earlier in the year that has since subsided does NOT flag an outbreak — only an
 * ongoing one does. Walking back from the latest week:
 *   - trailing weeks with no report (cases === null) are skipped before the run starts — a
 *     not-yet-reported latest week (reporting lag) must not clear an otherwise-active outbreak;
 *   - the first reported week below the action line ends the trailing run (not currently in outbreak);
 *   - a null action threshold OR a null-cases gap after the run has started breaks it —
 *     incomplete data cannot confirm consecutive breaches.
 *
 * Called once per org-unit series (county, sub-county, or facility) after computeThresholds
 * resolves action thresholds for the display year. Defensively sorts by week so "latest" is
 * unambiguous regardless of the caller's array order.
 *
 * @param weeks            Per-week observations with pre-computed action thresholds.
 * @param consecutiveWeeks Min consecutive breaching weeks to flag an outbreak
 *                         (default OUTBREAK_CONSECUTIVE_WEEKS = 2).
 */
export function detectOutbreak(
    weeks: Array<{ week: number; cases: number | null; action: number | null }>,
    consecutiveWeeks = OUTBREAK_CONSECUTIVE_WEEKS
): boolean {
    // Sort ascending so index length-1 is the latest reported period.
    const ordered = [...weeks].sort((a, b) => a.week - b.week)
    let run = 0
    for (let i = ordered.length - 1; i >= 0; i--) {
        const entry = ordered[i]
        if (entry.cases === null) {
            // Skip not-yet-reported trailing weeks; a null gap after the run started ends it.
            if (run === 0) continue
            break
        }
        if (entry.action !== null && entry.cases >= entry.action) {
            run++
            if (run >= consecutiveWeeks) return true
        } else {
            // Latest reported week is below the action line → not currently in an outbreak.
            break
        }
    }
    return false
}
