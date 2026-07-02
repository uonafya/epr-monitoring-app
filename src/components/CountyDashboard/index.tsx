import React, { useEffect, useRef, useCallback } from 'react'
import { CircularLoader, NoticeBox, Card, Tag } from '@dhis2/ui'
import { OrgUnitCascade } from '../OrgUnitCascade'
import { YearPicker } from '../YearPicker'
import { OuPivotTable, findOutbreakOus } from '../OuPivotTable'
import { EprChart } from './EprChart'
import { ReportingRateTable } from './ReportingRateTable'
import { useOrgUnitCascade } from '../../hooks/useOrgUnitCascade'
import { useAnalyticsQuery } from '../../hooks/useAnalyticsQuery'
import { useMultiOuAnalyticsQuery } from '../../hooks/useMultiOuAnalyticsQuery'
import { computeThresholds, detectOutbreak } from '../../lib/threshold'
import {
    parseAnalyticsResponse,
    parseAnalyticsResponseByOu,
    RawAnalyticsResponse,
    AnalyticsHeader,
} from '../../lib/analytics/parse'
import { weekPeriodIdsForYear, baselineYears } from '../../lib/analytics/periodIds'
import { lastWeekToDisplay, formatWeekRangeIso } from '../../lib/isoWeeks'
import { AppConfig } from '../../hooks/useAppConfig'
import { usePageHeader } from '../../hooks/usePageHeader'
import { ExportToolbar } from '../ExportToolbar'
import { buildCsvBlob } from '../../lib/export/csv'
import { buildXlsxBlob } from '../../lib/export/xlsx'
import { buildPdfBlob } from '../../lib/export/pdf'
import { captureChartPng } from '../../lib/export/chart'
import { buildFilename, triggerDownload } from '../../lib/export/helpers'
import type { ExportMeta } from '../../lib/export/helpers'

/**
 * NOTE: @dhis2/ui's <Box> in this version does NOT accept padding/background/
 * marginBottom props (they were silently dropped, leaving the page with no
 * spacing). Layout surfaces are therefore plain elements styled with the tokens
 * directly so the spacing actually renders.
 */
const TOKENS = {
    canvas: '#f3f5f7',   // grey200 — page canvas
    surface: '#ffffff',  // white — card surfaces
    border: '#e8edf2',   // grey300 — card borders
    text: '#212934',     // grey900 — body text
    textMuted: '#4a5768' // grey700 — secondary/labels
}

const S = {
    page: {
        background: TOKENS.canvas,
        minHeight: 'calc(100vh - 48px)',
        padding: '24px 24px 48px',
        boxSizing: 'border-box',
        color: TOKENS.text,
        fontFamily: 'Roboto, sans-serif',
    } as React.CSSProperties,
    content: {
        maxWidth: 1600,
        margin: '0 auto',
    } as React.CSSProperties,
    title: {
        fontSize: 24,
        fontWeight: 500,
        margin: '0 0 4px',
        color: TOKENS.text,
    } as React.CSSProperties,
    subtitle: {
        fontSize: 14,
        fontWeight: 400,
        margin: '0 0 16px',
        color: TOKENS.textMuted,
    } as React.CSSProperties,
    cardInner: { padding: 24 } as React.CSSProperties,
    filterInner: {
        padding: 16,
        display: 'flex',
        gap: 16,
        flexWrap: 'wrap',
        alignItems: 'flex-end',
    } as React.CSSProperties,
    cardSpacer: { marginBottom: 24 } as React.CSSProperties,
    sectionHeading: {
        fontSize: 18,
        fontWeight: 500,
        margin: '0 0 16px',
        color: TOKENS.text,
    } as React.CSSProperties,
}

interface CountyDashboardProps {
    displayYear: number
    setDisplayYear: (y: number) => void
    cascade: ReturnType<typeof useOrgUnitCascade>
    indicatorConfig: AppConfig
}

/**
 * CountyDashboard — top-level County EPR Dashboard view.
 *
 * When no county is selected, shows a week × county pivot table (all reporting counties
 * as columns). When a county IS selected, shows the drillable single-OU chart +
 * reporting-rate table at the most specific selected OU level.
 *
 * Names are resolved from the cascade lists (counties/subcounties/facilities),
 * NOT from analytics metaData.items, because the analytics hooks set skipMeta:true
 * and the items map is empty in that mode.
 *
 * Render order (mandatory):
 * 1. loading → full-panel CircularLoader
 * 2. error → NoticeBox (session-expiry vs generic)
 * 3a. no county selected → county pivot table
 * 3b. county selected → drillable single-OU chart + table
 *
 * Rules of Hooks: both useAnalyticsQuery and useMultiOuAnalyticsQuery are called
 * unconditionally on every render; each hook only fires its internal queries when its
 * argument is non-null.
 */
export function CountyDashboard({ displayYear, setDisplayYear, cascade, indicatorConfig }: CountyDashboardProps) {
    const showCountyPivot = !cascade.selectedCountyId

    // Single-OU chart query — fires only when a county is selected (targetOuId non-null).
    // Pass null when in pivot mode so the hook's internal guard skips the fetch.
    const targetOuId = showCountyPivot
        ? null
        : (cascade.selectedFacilityId ?? cascade.selectedSubcountyId ?? cascade.selectedCountyId)
    const analytics = useAnalyticsQuery(targetOuId, displayYear, indicatorConfig)

    // Multi-OU county query — fires only when NO county is selected (nationalOuId non-null).
    // Pass null when a county is selected so the hook's internal guard skips the fetch.
    const countyAnalytics = useMultiOuAnalyticsQuery(
        showCountyPivot ? indicatorConfig.kenyaNationalOu : null,
        2,
        displayYear,
        indicatorConfig
    )

    // Build id→name Maps from the cascade lists for subtitle/column-name resolution.
    // Names MUST come from cascade lists, not analytics metaData (skipMeta:true means items is empty).
    const countyById = new Map(cascade.counties.map(c => [c.id, c]))
    const scById = new Map(cascade.subcounties.map(s => [s.id, s]))
    const facById = new Map(cascade.facilities.map(f => [f.id, f]))

    const resolveTargetName = (): string => {
        if (cascade.selectedFacilityId) {
            return facById.get(cascade.selectedFacilityId)?.name ?? ''
        }
        if (cascade.selectedSubcountyId) {
            return scById.get(cascade.selectedSubcountyId)?.name ?? ''
        }
        if (cascade.selectedCountyId) {
            return countyById.get(cascade.selectedCountyId)?.name ?? ''
        }
        return ''
    }

    // Compute targetOuName before early returns so it is available for the useEffect dep array.
    const targetOuName = resolveTargetName()

    const { setHeader } = usePageHeader()
    useEffect(() => {
        const subtitle = showCountyPivot ? 'All counties' : targetOuName
        setHeader({ title: 'EPR Monitoring Dashboard', subtitle })
    }, [showCountyPivot, targetOuName, setHeader])

    // Export callbacks — must run on every render before any early returns (Rules of Hooks).
    // Callbacks read from a ref refreshed in the data branch to avoid stale closures.
    const chartContainerRef = useRef<HTMLDivElement>(null)
    const exportPayloadRef = useRef<{
        meta: ExportMeta
        headers: string[]
        rows: (string | number | null)[][]
    } | null>(null)

    const handleTableCsv = useCallback(() => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = buildCsvBlob(p.meta, p.headers, p.rows)
        triggerDownload(blob, buildFilename(p.meta, 'csv'))
    }, [])

    const handleTableXlsx = useCallback(async () => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = await buildXlsxBlob('EPR Reporting Rate', p.meta, p.headers, p.rows)
        triggerDownload(blob, buildFilename(p.meta, 'xlsx'))
    }, [])

    const handleTablePdf = useCallback(() => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = buildPdfBlob(p.meta, p.headers, p.rows)
        triggerDownload(blob, buildFilename(p.meta, 'pdf'))
    }, [])

    const handleChartPng = useCallback(async () => {
        const p = exportPayloadRef.current
        if (p === null) return
        const dataUrl = await captureChartPng(chartContainerRef)
        if (dataUrl === null) throw new Error('Chart not ready')
        const a = document.createElement('a')
        a.href = dataUrl
        a.download = buildFilename(p.meta, 'png')
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
    }, [])

    // Pivot mode: no county selected
    if (showCountyPivot) {
        // 1. Initial load: full-panel CircularLoader
        if (countyAnalytics.loading) {
            return (
                <div style={S.page}>
                    <div style={{ ...S.content, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 48 }}>
                        <CircularLoader />
                        <p style={{ marginTop: 16, color: TOKENS.textMuted }}>{'Loading EPR data…'}</p>
                    </div>
                </div>
            )
        }

        // 2. Error state
        if (countyAnalytics.error) {
            const isSessionExpiry =
                countyAnalytics.error.message?.includes('401') ||
                countyAnalytics.error.message?.toLowerCase().includes('unauthorized')

            return (
                <div style={S.page}>
                    <div style={S.content}>
                        {isSessionExpiry ? (
                            <NoticeBox error title="Your DHIS2 session has expired.">
                                <p style={{ marginTop: 0 }}>
                                    Reload the page to sign back in to DHIS2, then return to this dashboard.
                                </p>
                                <button onClick={() => window.location.reload()}>Reload page</button>
                            </NoticeBox>
                        ) : (
                            <NoticeBox error title="Couldn't load EPR data.">
                                <p style={{ marginTop: 0 }}>
                                    Something went wrong fetching analytics. Check your connection and reload.
                                </p>
                                <button
                                    onClick={() => countyAnalytics.refetch(indicatorConfig.kenyaNationalOu, 2, displayYear)}
                                >
                                    Reload data
                                </button>
                            </NoticeBox>
                        )}
                    </div>
                </div>
            )
        }

        // 3. Data available — build per-county ouDataMap and render pivot
        const mergedRaw: RawAnalyticsResponse = {
            headers: (countyAnalytics.currentData?.headers as AnalyticsHeader[] | undefined) ?? [
                { name: 'dx' }, { name: 'pe' }, { name: 'ou' }, { name: 'value' },
            ],
            rows: [
                ...((countyAnalytics.currentData?.rows as string[][] | undefined) ?? []),
                ...((countyAnalytics.baselineData?.rows as string[][] | undefined) ?? []),
            ],
            metaData: (countyAnalytics.currentData?.metaData as Record<string, unknown>) ?? {},
        }

        const priorYrs = baselineYears(displayYear, indicatorConfig.baselineYears)
        const allPeriodIds = [
            ...weekPeriodIdsForYear(displayYear),
            ...priorYrs.flatMap(weekPeriodIdsForYear),
        ]

        // Pass kenyaNationalOu as the guard so the national-aggregate row is excluded.
        const ouDataMap = parseAnalyticsResponseByOu(mergedRaw, allPeriodIds, displayYear, priorYrs, indicatorConfig.kenyaNationalOu, indicatorConfig)

        // Resolve county names from cascade.counties (names from cascade list, not analytics metaData).
        const ouList = [...ouDataMap.keys()]
            .map(id => ({ id, name: countyById.get(id)?.name ?? id }))
            .sort((a, b) => a.name.localeCompare(b.name))

        // Outbreak detection for the page-top banner (mirrors Sub-county/Facility placement).
        // OuPivotTable renders only the per-column badges (showOutbreakBanner={false}).
        const outbreakCounties = findOutbreakOus(
            ouList,
            ouDataMap,
            displayYear,
            indicatorConfig.outbreakConsecutiveWeeks,
        )

        return (
            <div style={S.page}>
                <div style={S.content}>
                    {/* Non-blocking refetch indicator */}
                    {countyAnalytics.fetching && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, color: TOKENS.textMuted }}>
                            <CircularLoader small />
                            <span>{'Updating…'}</span>
                        </div>
                    )}

                    {/* Outbreak banner at the page top (mirrors the other pages) */}
                    {outbreakCounties.length > 0 && (
                        <div style={{ marginBottom: 32 }}>
                            <NoticeBox warning title="Possible outbreak">
                                {outbreakCounties.map(ou => ou.name).join(', ')}
                                {' reported cases at or above the action threshold for '}
                                &ge;&nbsp;{indicatorConfig.outbreakConsecutiveWeeks} consecutive weeks.
                            </NoticeBox>
                        </div>
                    )}

                    <div style={S.cardSpacer}>
                        <Card>
                            <div style={S.filterInner}>
                                <OrgUnitCascade {...cascade} />
                                <YearPicker value={displayYear} onChange={setDisplayYear} />
                            </div>
                        </Card>
                    </div>

                    {/* County pivot — banner lifted to page top; OuPivotTable shows badges + table */}
                    <Card>
                        <div style={S.cardInner}>
                            <h2 style={S.sectionHeading}>County summary</h2>
                            <OuPivotTable
                                ouList={ouList}
                                ouDataMap={ouDataMap}
                                displayYear={displayYear}
                                unitNoun="County"
                                outbreakConsecutiveWeeks={indicatorConfig.outbreakConsecutiveWeeks}
                                showOutbreakBanner={false}
                            />
                        </div>
                    </Card>
                </div>
            </div>
        )
    }

    // Chart mode: county selected

    // 1. Initial load: full-panel CircularLoader
    if (analytics.loading) {
        return (
            <div style={S.page}>
                <div style={{ ...S.content, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 48 }}>
                    <CircularLoader />
                    <p style={{ marginTop: 16, color: TOKENS.textMuted }}>Loading EPR data&hellip;</p>
                </div>
            </div>
        )
    }

    // 2. Error state — distinguish session expiry (401) from generic failures
    if (analytics.error) {
        const isSessionExpiry =
            analytics.error.message?.includes('401') ||
            analytics.error.message?.toLowerCase().includes('unauthorized')

        return (
            <div style={S.page}>
                <div style={S.content}>
                    {isSessionExpiry ? (
                        <NoticeBox error title="Your DHIS2 session has expired.">
                            <p style={{ marginTop: 0 }}>
                                Reload the page to sign back in to DHIS2, then return to this dashboard.
                            </p>
                            <button onClick={() => window.location.reload()}>Reload page</button>
                        </NoticeBox>
                    ) : (
                        <NoticeBox error title="Couldn't load EPR data.">
                            <p style={{ marginTop: 0 }}>
                                Something went wrong fetching analytics. Check your connection and reload.
                            </p>
                            <button
                                onClick={() => analytics.refetch(targetOuId ?? '', displayYear)}
                            >
                                Reload data
                            </button>
                        </NoticeBox>
                    )}
                </div>
            </div>
        )
    }

    // 3. Data available — parse + compute thresholds, then render chart + table

    // Merge currentData and baselineData rows for parseAnalyticsResponse.
    // Only currentData.headers/metaData are needed (baseline shares column structure).
    const mergedRaw: RawAnalyticsResponse = {
        headers: (analytics.currentData?.headers as AnalyticsHeader[] | undefined) ?? [
            { name: 'dx' }, { name: 'pe' }, { name: 'ou' }, { name: 'value' },
        ],
        rows: [
            ...((analytics.currentData?.rows as string[][] | undefined) ?? []),
            ...((analytics.baselineData?.rows as string[][] | undefined) ?? []),
        ],
        metaData: (analytics.currentData?.metaData as Record<string, unknown>) ?? {},
    }

    const priorYrs = baselineYears(displayYear, indicatorConfig.baselineYears)
    const allPeriodIds = [
        ...weekPeriodIdsForYear(displayYear),
        ...priorYrs.flatMap(weekPeriodIdsForYear),
    ]

    const { displayYearData, priorYearsData, reportingRate } =
        parseAnalyticsResponse(mergedRaw, allPeriodIds, displayYear, priorYrs, indicatorConfig)

    const thresholds = computeThresholds(priorYearsData, displayYear)

    // Don't render future weeks: for the current ISO year cap at the current week;
    // past years show all weeks. Trimming the shared thresholds array bounds the
    // chart bars, both threshold lines, and the reporting-rate table in one place.
    const maxWeek = lastWeekToDisplay(displayYear)
    const visibleThresholds = thresholds.filter(t => t.week <= maxWeek)

    // Build ExportMeta for the reporting-rate table (used by all three table serialisers).
    const orgUnitLevel = cascade.selectedFacilityId
        ? 'facility'
        : cascade.selectedSubcountyId
        ? 'sub-county'
        : 'county'

    const reportingTableMeta: ExportMeta = {
        reportName: 'Kenya EPR Surveillance',
        orgUnitName: targetOuName,
        orgUnitLevel,
        periodStart: `${displayYear}-W01`,
        periodEnd: `${displayYear}-W${String(maxWeek).padStart(2, '0')}`,
        indicatorName: indicatorConfig.indicatorName,
        generatedOn: new Date().toISOString().slice(0, 10),
    }

    // Table serialiser headers — column order matches ReportingRateTable exactly.
    const exportHeaders = [
        'Week',
        'Week dates',
        ...priorYrs.map(String),
        String(displayYear),
        'Reporting rate',
        'Alert Threshold',
        'Action Threshold',
    ]

    // Build table rows: latest week first (reverse, matching on-screen order).
    const exportRows = [...visibleThresholds].reverse().map(t => {
        // Baseline year cells
        const yearCells = priorYrs.map(year =>
            t.inputs.yearValues.find(yv => yv.year === year)?.value ?? null
        )

        // Display year cell
        const displayYearCell = displayYearData.get(t.week) ?? null

        // Reporting rate: treat rr === 0 as no-report (matches table display logic)
        const rr = reportingRate.get(t.week) ?? null
        const rrCell = (rr === null || rr === 0) ? null : `${rr.toFixed(1)}%`

        // Threshold: null for insufficient-history weeks.
        const alertCell = t.insufficientHistory ? null : (t.alert ?? null)
        const actionCell = t.insufficientHistory ? null : (t.action ?? null)

        return [t.week, formatWeekRangeIso(displayYear, t.week), ...yearCells, displayYearCell, rrCell, alertCell, actionCell] as (string | number | null)[]
    })

    // Refresh the export payload ref with this render's data so the stable export callbacks
    // (declared above the early returns) serialise the current view.
    exportPayloadRef.current = {
        meta: reportingTableMeta,
        headers: exportHeaders,
        rows: exportRows,
    }

    // Detect possible outbreak for the target OU series.
    const weekSeries = visibleThresholds.map(t => ({
        week: t.week,
        cases: displayYearData.get(t.week) ?? null,
        action: t.action,
    }))
    const countyOutbreak = detectOutbreak(weekSeries, indicatorConfig.outbreakConsecutiveWeeks)

    return (
        <div style={S.page}>
            <div style={S.content}>
                {/* Non-blocking refetch indicator */}
                {analytics.fetching && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, color: TOKENS.textMuted }}>
                        <CircularLoader small />
                        <span>Updating&hellip;</span>
                    </div>
                )}

                {/* Outbreak banner */}
                {countyOutbreak && (
                    <div style={{ marginBottom: 32 }}>
                        <NoticeBox warning title="Possible outbreak">
                            This county reported cases at or above the action threshold for
                            {' '}&ge;&nbsp;{indicatorConfig.outbreakConsecutiveWeeks} consecutive weeks.
                        </NoticeBox>
                    </div>
                )}

                <div style={S.cardSpacer}>
                    <Card>
                        <div style={S.filterInner}>
                            <OrgUnitCascade {...cascade} />
                            <YearPicker value={displayYear} onChange={setDisplayYear} />
                        </div>
                    </Card>
                </div>

                <div style={S.cardSpacer}>
                    <Card>
                        <div style={S.cardInner}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 0 }}>
                                {/* Outbreak badge inline after heading.
                                    Note: @dhis2/ui Tag does not have a `warning` variant; `negative`
                                    (red) is used as the closest semantic match for an outbreak alert. */}
                                <h2 style={{ ...S.sectionHeading, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                                    Weekly cases vs thresholds
                                    {countyOutbreak && (
                                        <span
                                            title={`Cases ≥ action threshold for ≥ ${indicatorConfig.outbreakConsecutiveWeeks} consecutive weeks`}
                                        >
                                            <Tag negative bold>
                                                Outbreak
                                            </Tag>
                                        </span>
                                    )}
                                </h2>
                                <ExportToolbar
                                    onChartPng={handleChartPng}
                                    chartReady={!analytics.loading}
                                />
                            </div>
                            {/* Wrap EprChart so captureChartPng can locate the SVG */}
                            <div ref={chartContainerRef}>
                                <EprChart
                                    displayYearData={displayYearData}
                                    thresholds={visibleThresholds}
                                    displayYear={displayYear}
                                />
                            </div>
                        </div>
                    </Card>
                </div>

                <Card>
                    <div style={S.cardInner}>
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 16,
                        }}>
                            <span style={{ ...S.subtitle, margin: 0, fontWeight: 600 }}>{targetOuName}</span>
                            <ExportToolbar
                                onCsv={handleTableCsv}
                                onXlsx={handleTableXlsx}
                                onPdf={handleTablePdf}
                            />
                        </div>
                        <ReportingRateTable
                            thresholds={visibleThresholds}
                            reportingRate={reportingRate}
                            displayYearData={displayYearData}
                            baselineYears={priorYrs}
                            displayYear={displayYear}
                        />
                    </div>
                </Card>
            </div>
        </div>
    )
}
