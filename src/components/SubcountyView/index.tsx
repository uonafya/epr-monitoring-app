import React, { useEffect, useCallback, useRef } from 'react'
import { CircularLoader, NoticeBox, Card } from '@dhis2/ui'
import { OrgUnitCascade } from '../OrgUnitCascade'
import { YearPicker } from '../YearPicker'
import { OuPivotTable, findOutbreakOus } from '../OuPivotTable'
import { ExportToolbar } from '../ExportToolbar'
import { buildCsvBlob } from '../../lib/export/csv'
import { buildXlsxBlob } from '../../lib/export/xlsx'
import { buildPdfBlob } from '../../lib/export/pdf'
import { buildFilename, triggerDownload } from '../../lib/export/helpers'
import type { ExportMeta } from '../../lib/export/helpers'
import {
    parseAnalyticsResponseByOu,
    RawAnalyticsResponse,
    AnalyticsHeader,
} from '../../lib/analytics/parse'
import { weekPeriodIdsForYear, baselineYears } from '../../lib/analytics/periodIds'
import { lastWeekToDisplay, formatWeekRangeIso } from '../../lib/isoWeeks'
import { useMultiOuAnalyticsQuery } from '../../hooks/useMultiOuAnalyticsQuery'
import { useOrgUnitCascade } from '../../hooks/useOrgUnitCascade'
import { AppConfig } from '../../hooks/useAppConfig'
import { usePageHeader } from '../../hooks/usePageHeader'

const TOKENS = {
    canvas: '#f3f5f7',
    text: '#212934',
    textMuted: '#4a5768',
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
        margin: '0 0 16px',
        color: TOKENS.text,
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

interface SubcountyViewProps {
    displayYear: number
    setDisplayYear: (y: number) => void
    cascade: ReturnType<typeof useOrgUnitCascade>
    indicatorConfig: AppConfig
}

/**
 * SubcountyView — period × sub-county pivot table.
 *
 * Rows = epi-weeks of the display year; columns = LEVEL-3 sub-counties that appear
 * in the analytics response (reporting sub-counties only).
 *
 * Columns are sourced exclusively from the analytics ouDataMap keys.
 * Non-reporting sub-counties are intentionally excluded for performance.
 * Sub-county display names come from cascade.subcounties (light metadata list);
 * fall back to the id if absent.
 *
 * Each cell is tinted against THAT sub-county's own alert/action line.
 * Missing reports: em-dash with title="No report". Reported zeros: "0".
 * Insufficient history: no tint, explicit "Insufficient history" Tag.
 * Outbreak banner + per-column badge when >= consecutive action breaches per sub-county.
 *
 * Render order (mandatory):
 * 1. loading  → full-panel CircularLoader
 * 2. error    → session-expiry (401) / generic NoticeBox
 * 3. no county selected → empty-state NoticeBox
 * 4. data available → pivot table
 */
export function SubcountyView({ displayYear, setDisplayYear, cascade, indicatorConfig }: SubcountyViewProps) {
    const analytics = useMultiOuAnalyticsQuery(cascade.selectedCountyId, 3, displayYear, indicatorConfig)

    const { setHeader } = usePageHeader()
    useEffect(() => {
        setHeader({ title: 'Sub-county EPR' })
    }, [setHeader])

    // Export callbacks — declared before early returns (Rules of Hooks).
    // Callbacks read from a ref refreshed in the data branch to avoid stale closures.
    const exportPayloadRef = useRef<{
        meta: ExportMeta
        wideHeaders: string[]
        wideRows: (string | number | null)[][]
        longHeaders: string[]
        longRows: (string | number | null)[][]
    } | null>(null)

    const handleCsv = useCallback(() => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = buildCsvBlob(p.meta, p.wideHeaders, p.wideRows)
        triggerDownload(blob, buildFilename(p.meta, 'csv'))
    }, [])

    const handleXlsxWide = useCallback(async () => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = await buildXlsxBlob('Sub-county (wide)', p.meta, p.wideHeaders, p.wideRows)
        triggerDownload(blob, buildFilename(p.meta, 'xlsx'))
    }, [])

    const handleXlsxLong = useCallback(async () => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = await buildXlsxBlob('Sub-county (long)', p.meta, p.longHeaders, p.longRows)
        triggerDownload(blob, buildFilename(p.meta, 'xlsx'))
    }, [])

    const handlePdf = useCallback(() => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = buildPdfBlob(p.meta, p.wideHeaders, p.wideRows)
        triggerDownload(blob, buildFilename(p.meta, 'pdf'))
    }, [])

    // --- Render order 1: Initial load ---
    if (analytics.loading) {
        return (
            <div style={S.page}>
                <div
                    style={{
                        ...S.content,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        paddingTop: 48,
                    }}
                >
                    <CircularLoader />
                    <p style={{ marginTop: 16, color: TOKENS.textMuted }}>
                        {'Loading EPR data…'}
                    </p>
                </div>
            </div>
        )
    }

    // --- Render order 2: Error state ---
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
                                Reload the page to sign back in to DHIS2, then return to this
                                view.
                            </p>
                            <button onClick={() => window.location.reload()}>
                                Reload page
                            </button>
                        </NoticeBox>
                    ) : (
                        <NoticeBox error title="Couldn't load EPR data.">
                            <p style={{ marginTop: 0 }}>
                                Something went wrong fetching analytics. Check your connection
                                and reload.
                            </p>
                            <button
                                onClick={() =>
                                    analytics.refetch(
                                        cascade.selectedCountyId ?? '',
                                        3,
                                        displayYear
                                    )
                                }
                            >
                                Reload data
                            </button>
                        </NoticeBox>
                    )}
                </div>
            </div>
        )
    }

    // --- Render order 3: No county selected — empty state ---
    if (!cascade.selectedCountyId) {
        return (
            <div style={S.page}>
                <div style={S.content}>

                    <div style={S.cardSpacer}>
                        <Card>
                            <div style={S.filterInner}>
                                <OrgUnitCascade {...cascade} showSubcounty={false} showFacility={false} />
                                <YearPicker value={displayYear} onChange={setDisplayYear} />
                            </div>
                        </Card>
                    </div>
                    <NoticeBox title="Select a county to view its sub-counties">
                        These tables break the selected county down by sub-county and highlight
                        weeks at or above the alert and action thresholds. Choose a county from
                        the cascade above to load its data.
                    </NoticeBox>
                </div>
            </div>
        )
    }

    // --- Render order 4: Data branch ---

    // Merge currentData and baselineData rows (same pattern as CountyDashboard).
    const mergedRaw: RawAnalyticsResponse = {
        headers: (analytics.currentData?.headers as AnalyticsHeader[] | undefined) ?? [
            { name: 'dx' },
            { name: 'pe' },
            { name: 'ou' },
            { name: 'value' },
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

    // Pass selectedCountyId as the countyId guard so parseAnalyticsResponseByOu skips the
    // county-aggregate row that DHIS2 LEVEL-3 dimension may include.
    const ouDataMap = parseAnalyticsResponseByOu(mergedRaw, allPeriodIds, displayYear, priorYrs, cascade.selectedCountyId ?? undefined, indicatorConfig)

    // Resolve sub-county names from cascade.subcounties (light metadata list).
    // Names MUST come from cascade lists, not analytics metaData, because
    // useMultiOuAnalyticsQuery sets skipMeta:true so metaData.items is empty.
    const scNameById = new Map(cascade.subcounties.map(s => [s.id, s.name]))

    // Columns sourced from analytics ouDataMap keys (reporting sub-counties only).
    // Sort sub-counties alphabetically by resolved name.
    const sortedSubcounties = [...ouDataMap.keys()]
        .map(id => ({ id, name: scNameById.get(id) ?? id }))
        .sort((a, b) => a.name.localeCompare(b.name))

    // Export setup

    const lastWeek = lastWeekToDisplay(displayYear)

    const subCountyMeta: ExportMeta = {
        reportName: 'Kenya EPR Surveillance',
        orgUnitName: cascade.counties.find(c => c.id === cascade.selectedCountyId)?.name ?? cascade.selectedCountyId ?? 'Unknown',
        orgUnitLevel: 'county',
        periodStart: `${String(displayYear)}-W01`,
        periodEnd: `${String(displayYear)}-W${String(lastWeek).padStart(2, '0')}`,
        indicatorName: indicatorConfig.indicatorName,
        generatedOn: new Date().toISOString().slice(0, 10),
    }

    // Wide layout: rows = epi-weeks, columns = sub-counties
    const wideHeaders = ['Week', 'Week dates', ...sortedSubcounties.map(sc => sc.name)]
    const wideRows: (string | number | null)[][] = []
    for (let w = 1; w <= lastWeek; w++) {
        wideRows.push([w, formatWeekRangeIso(displayYear, w), ...sortedSubcounties.map(sc => ouDataMap.get(sc.id)?.displayYearData.get(w) ?? null)])
    }

    // Long layout: one row per (week × sub-county), tidy format
    const longHeaders = ['Week', 'Week dates', 'Sub-county', 'Cases']
    const longRows: (string | number | null)[][] = []
    for (let w = 1; w <= lastWeek; w++) {
        for (const sc of sortedSubcounties) {
            longRows.push([w, formatWeekRangeIso(displayYear, w), sc.name, ouDataMap.get(sc.id)?.displayYearData.get(w) ?? null])
        }
    }

    // Refresh the export payload ref with this render's data so the stable export
    // callbacks serialise the current view.
    exportPayloadRef.current = {
        meta: subCountyMeta,
        wideHeaders,
        wideRows,
        longHeaders,
        longRows,
    }

    // Outbreak detection for the page-top banner (mirrors the County dashboard placement).
    // OuPivotTable renders only the per-column badges (showOutbreakBanner={false}).
    const outbreakSubcounties = findOutbreakOus(
        sortedSubcounties,
        ouDataMap,
        displayYear,
        indicatorConfig.outbreakConsecutiveWeeks,
    )

    return (
        <div style={S.page}>
            <div style={S.content}>
                {/* Non-blocking refetch indicator */}
                {analytics.fetching && (
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 16,
                            color: TOKENS.textMuted,
                        }}
                    >
                        <CircularLoader small />
                        <span>{'Updating…'}</span>
                    </div>
                )}

                {/* Outbreak banner at the page top (mirrors the County dashboard placement) */}
                {outbreakSubcounties.length > 0 && (
                    <div style={{ marginBottom: 32 }}>
                        <NoticeBox warning title="Possible outbreak">
                            {outbreakSubcounties.map(ou => ou.name).join(', ')}
                            {' reported cases at or above the action threshold for '}
                            &ge;&nbsp;{indicatorConfig.outbreakConsecutiveWeeks} consecutive weeks.
                        </NoticeBox>
                    </div>
                )}

                <div style={S.cardSpacer}>
                    <Card>
                        <div style={S.filterInner}>
                            <OrgUnitCascade {...cascade} showSubcounty={false} showFacility={false} />
                            <YearPicker value={displayYear} onChange={setDisplayYear} />
                        </div>
                    </Card>
                </div>

                {/* Pivot table — OuPivotTable handles the outbreak banner (top), then the
                    header slot (title + export on one line), then the table. */}
                <Card>
                    <div style={S.cardInner}>
                        <OuPivotTable
                            ouList={sortedSubcounties}
                            ouDataMap={ouDataMap}
                            displayYear={displayYear}
                            unitNoun="Sub-county"
                            outbreakConsecutiveWeeks={indicatorConfig.outbreakConsecutiveWeeks}
                            showOutbreakBanner={false}
                            header={
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 16,
                                    marginBottom: 16,
                                }}>
                                    <h2 style={{ ...S.sectionHeading, margin: 0 }}>Sub-county summary</h2>
                                    <ExportToolbar
                                        onCsv={handleCsv}
                                        onXlsx={handleXlsxWide}
                                        onXlsxLong={handleXlsxLong}
                                        onPdf={handlePdf}
                                    />
                                </div>
                            }
                        />
                    </div>
                </Card>
            </div>
        </div>
    )
}
