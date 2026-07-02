import { useDataQuery } from '@dhis2/app-runtime'
import { useEffect } from 'react'
import { weekPeriodIdsForYear, baselineYears } from '../lib/analytics/periodIds'

// Two parallel lazy queries: one for display year, one for baseline years.
// Each URL stays well under 2000 characters this way.
const CURRENT_YEAR_QUERY = {
    current: {
        resource: 'analytics',
        params: ({
            orgUnit,
            periods,
            casesDxNew,
            casesDxOld,
            reportingRateDx,
        }: {
            orgUnit: string
            periods: string[]
            casesDxNew: string
            casesDxOld: string
            reportingRateDx: string
        }) => ({
            dimension: [
                `dx:${casesDxNew};${casesDxOld};${reportingRateDx}.REPORTING_RATE`,
                `pe:${periods.join(';')}`,
            ],
            filter: `ou:${orgUnit}`,
        }),
    },
}

const BASELINE_QUERY = {
    baseline: {
        resource: 'analytics',
        params: ({
            orgUnit,
            periods,
            casesDxNew,
            casesDxOld,
        }: {
            orgUnit: string
            periods: string[]
            casesDxNew: string
            casesDxOld: string
        }) => ({
            dimension: [
                // No reporting rate in baseline — reduces payload
                `dx:${casesDxNew};${casesDxOld}`,
                `pe:${periods.join(';')}`,
            ],
            filter: `ou:${orgUnit}`,
        }),
    },
}

// Re-exported; useMultiOuAnalyticsQuery imports from here to avoid a circular import.
export interface IndicatorConfig {
    casesDxNew: string
    casesDxOld: string
    reportingRateDx: string
    baselineYears: number
}

interface AnalyticsQueryResult {
    loading: boolean
    fetching: boolean
    error: Error | undefined
    currentData: Record<string, unknown> | null
    baselineData: Record<string, unknown> | null
    refetch: (orgUnitId: string, year: number) => void
}

export function useAnalyticsQuery(
    orgUnitId: string | null,
    displayYear: number,
    indicatorConfig: IndicatorConfig
): AnalyticsQueryResult {
    const current = useDataQuery(CURRENT_YEAR_QUERY, { lazy: true })
    const baseline = useDataQuery(BASELINE_QUERY, { lazy: true })

    useEffect(() => {
        if (!orgUnitId) return  // Guard: never fire with null OU.

        const currentPeriods = weekPeriodIdsForYear(displayYear)
        // Use baselineYears().flatMap() — exactly indicatorConfig.baselineYears distinct calendar
        // years, all strictly before displayYear, excluding displayYear itself.
        const baselinePeriods = baselineYears(displayYear, indicatorConfig.baselineYears).flatMap(weekPeriodIdsForYear)

        current.refetch({
            orgUnit: orgUnitId,
            periods: currentPeriods,
            casesDxNew: indicatorConfig.casesDxNew,
            casesDxOld: indicatorConfig.casesDxOld,
            reportingRateDx: indicatorConfig.reportingRateDx,
        })
        baseline.refetch({
            orgUnit: orgUnitId,
            periods: baselinePeriods,
            casesDxNew: indicatorConfig.casesDxNew,
            casesDxOld: indicatorConfig.casesDxOld,
        })
        // Depend on stable primitive config fields, not the indicatorConfig object identity.
        // App Runtime can hand back a fresh object reference with identical values across
        // re-renders (e.g. when `fetching` toggles), which would otherwise re-fire these
        // analytics queries redundantly.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgUnitId, displayYear,
        indicatorConfig.casesDxNew, indicatorConfig.casesDxOld,
        indicatorConfig.reportingRateDx, indicatorConfig.baselineYears])

    const refetch = (ouId: string, year: number) => {
        if (!ouId) return
        current.refetch({
            orgUnit: ouId,
            periods: weekPeriodIdsForYear(year),
            casesDxNew: indicatorConfig.casesDxNew,
            casesDxOld: indicatorConfig.casesDxOld,
            reportingRateDx: indicatorConfig.reportingRateDx,
        })
        baseline.refetch({
            orgUnit: ouId,
            periods: baselineYears(year, indicatorConfig.baselineYears).flatMap(weekPeriodIdsForYear),
            casesDxNew: indicatorConfig.casesDxNew,
            casesDxOld: indicatorConfig.casesDxOld,
        })
    }

    return {
        loading: (current.loading || baseline.loading) as boolean,
        fetching: (current.fetching || baseline.fetching) as boolean,
        error: (current.error ?? baseline.error) as Error | undefined,
        currentData: (current.data as { current: Record<string, unknown> } | undefined)?.current ?? null,
        baselineData: (baseline.data as { baseline: Record<string, unknown> } | undefined)?.baseline ?? null,
        refetch,
    }
}
