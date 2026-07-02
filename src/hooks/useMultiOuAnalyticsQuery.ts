import { useDataQuery } from '@dhis2/app-runtime'
import { useEffect } from 'react'
import { IndicatorConfig } from './useAnalyticsQuery'
import { weekPeriodIdsForYear, baselineYears } from '../lib/analytics/periodIds'

// Multi-OU lazy split queries.
// Uses dimension:ou:LEVEL-N;{countyId} (not filter:ou) so each org unit is returned
// as a separate analytics row — enabling per-child-OU aggregation in the sub-county
// and facility views.

const MULTI_OU_CURRENT_QUERY = {
    current: {
        resource: 'analytics',
        params: ({
            countyId,
            level,
            periods,
            casesDxNew,
            casesDxOld,
        }: {
            countyId: string
            level: number
            periods: string[]
            casesDxNew: string
            casesDxOld: string
        }) => ({
            dimension: [
                `dx:${casesDxNew};${casesDxOld}`,
                `pe:${periods.join(';')}`,
                `ou:LEVEL-${level};${countyId}`,
            ],
            skipMeta: true,
        }),
    },
}

const MULTI_OU_BASELINE_QUERY = {
    baseline: {
        resource: 'analytics',
        params: ({
            countyId,
            level,
            periods,
            casesDxNew,
            casesDxOld,
        }: {
            countyId: string
            level: number
            periods: string[]
            casesDxNew: string
            casesDxOld: string
        }) => ({
            dimension: [
                // No reporting rate in baseline — reduces payload
                `dx:${casesDxNew};${casesDxOld}`,
                `pe:${periods.join(';')}`,
                `ou:LEVEL-${level};${countyId}`,
            ],
            skipMeta: true,
        }),
    },
}

interface MultiOuAnalyticsQueryResult {
    loading: boolean
    fetching: boolean
    error: Error | undefined
    currentData: Record<string, unknown> | null
    baselineData: Record<string, unknown> | null
    refetch: (countyId: string, level: number, year: number) => void
}

export function useMultiOuAnalyticsQuery(
    countyId: string | null,
    level: number,
    displayYear: number,
    indicatorConfig: IndicatorConfig
): MultiOuAnalyticsQueryResult {
    const current = useDataQuery(MULTI_OU_CURRENT_QUERY, { lazy: true })
    const baseline = useDataQuery(MULTI_OU_BASELINE_QUERY, { lazy: true })

    useEffect(() => {
        if (!countyId) return  // Guard: never fire with null countyId.

        const currentPeriods = weekPeriodIdsForYear(displayYear)
        // Use baselineYears().flatMap() — indicatorConfig.baselineYears distinct calendar years,
        // all strictly before displayYear, excluding displayYear itself.
        const baselinePeriods = baselineYears(displayYear, indicatorConfig.baselineYears).flatMap(weekPeriodIdsForYear)

        current.refetch({
            countyId,
            level,
            periods: currentPeriods,
            casesDxNew: indicatorConfig.casesDxNew,
            casesDxOld: indicatorConfig.casesDxOld,
        })
        baseline.refetch({
            countyId,
            level,
            periods: baselinePeriods,
            casesDxNew: indicatorConfig.casesDxNew,
            casesDxOld: indicatorConfig.casesDxOld,
        })
        // Depend on stable primitive config fields, not the indicatorConfig object identity.
        // App Runtime can return a fresh object reference with identical values across
        // re-renders, which would otherwise re-fire these analytics queries.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [countyId, level, displayYear,
        indicatorConfig.casesDxNew, indicatorConfig.casesDxOld,
        indicatorConfig.baselineYears])

    const refetch = (cId: string, lev: number, year: number) => {
        if (!cId) return
        current.refetch({
            countyId: cId,
            level: lev,
            periods: weekPeriodIdsForYear(year),
            casesDxNew: indicatorConfig.casesDxNew,
            casesDxOld: indicatorConfig.casesDxOld,
        })
        baseline.refetch({
            countyId: cId,
            level: lev,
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
