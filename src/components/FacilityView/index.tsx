import React, { useState, useEffect, useRef, useCallback } from 'react'
import { CircularLoader, NoticeBox, Card, Tag } from '@dhis2/ui'
import { OrgUnitCascade } from '../OrgUnitCascade'
import { YearPicker } from '../YearPicker'
import { ExportToolbar } from '../ExportToolbar'
import { buildCsvBlob } from '../../lib/export/csv'
import { buildXlsxBlob } from '../../lib/export/xlsx'
import { buildPdfBlob } from '../../lib/export/pdf'
import { buildFilename, triggerDownload } from '../../lib/export/helpers'
import type { ExportMeta } from '../../lib/export/helpers'
import { computeThresholds, thresholdBreach, detectOutbreak, WeekThreshold } from '../../lib/threshold'
import { parseAnalyticsResponseByOu, RawAnalyticsResponse, AnalyticsHeader } from '../../lib/analytics/parse'
import { weekPeriodIdsForYear, baselineYears } from '../../lib/analytics/periodIds'
import { lastWeekToDisplay, formatWeekRangeShort, formatWeekRangeIso } from '../../lib/isoWeeks'
import { useMultiOuAnalyticsQuery } from '../../hooks/useMultiOuAnalyticsQuery'
import { useOrgUnitCascade } from '../../hooks/useOrgUnitCascade'
import { AppConfig } from '../../hooks/useAppConfig'
import { usePageHeader } from '../../hooks/usePageHeader'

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

const PAGE_SIZE_OPTIONS = [25, 50, 100]

interface FacilityViewProps {
    displayYear: number
    setDisplayYear: (y: number) => void
    cascade: ReturnType<typeof useOrgUnitCascade>
    indicatorConfig: AppConfig
}

interface FacilityRowData {
    facility: { id: string; name: string }
    subCountyId: string
    subCountyName: string
    displayYearData: Map<number, number | null>
    priorYearsData: Array<{ year: number; weeks: Map<number, number | null> }>
}

interface FlatRow {
    facility: { id: string; name: string }
    week: number
    subCountyName: string
    facilityRow: FacilityRowData
}

/**
 * FacilityView — Facility-level EPR table with analytics-only rows, per-facility
 * thresholds, client-side paging, outbreak banner + badge, and deep-cascade highlight.
 *
 * Rows are sourced exclusively from the analytics ouDataMap keys (reporting facilities only).
 * Non-reporting facilities are intentionally excluded for performance.
 *
 * cascade.facilities is retained for:
 *   (a) the dropdown options in OrgUnitCascade (unchanged), and
 *   (b) the sub-county lookup: resolving a facility's sub-county id/name from the
 *       facility path (used for the Sub-county column and sub-county filter).
 * cascade.facilities does NOT drive the row list.
 *
 * Render order (mandatory):
 * 1. loading → full-panel CircularLoader
 * 2. error → NoticeBox (session-expiry vs generic)
 * 3. no county selected → empty-state NoticeBox
 * 4. data available → table with paging
 */
export function FacilityView({ displayYear, setDisplayYear, cascade, indicatorConfig }: FacilityViewProps) {
    const [pageSize, setPageSize] = useState(50)
    const [currentPage, setCurrentPage] = useState(1)

    // Ref for deep-cascade highlight — scroll selected facility row into view.
    const selectedRowRef = useRef<HTMLTableRowElement | null>(null)

    // Level 5 = facility (LEVEL-5 in DHIS2 Kenya hierarchy)
    const analytics = useMultiOuAnalyticsQuery(cascade.selectedCountyId, 5, displayYear, indicatorConfig)

    const { setHeader } = usePageHeader()
    useEffect(() => {
        setHeader({ title: 'Facility EPR' })
    }, [setHeader])

    // Reset to page 1 whenever the active filter changes (county, sub-county, year).
    // FacilityView has no Facility dropdown (showFacility={false}), so selectedFacilityId
    // is not a filter dependency here.
    useEffect(() => {
        setCurrentPage(1)
    }, [
        cascade.selectedCountyId,
        cascade.selectedSubcountyId,
        displayYear,
    ])

    // Deep-cascade highlight — scroll the selected facility row into view.
    useEffect(() => {
        if (selectedRowRef.current) {
            selectedRowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        }
    }, [cascade.selectedFacilityId, currentPage])

    // Export callbacks — declared before early returns (Rules of Hooks).
    // Callbacks read from a ref refreshed in the data branch to avoid stale closures.
    const exportPayloadRef = useRef<{
        meta: ExportMeta
        headers: string[]
        rows: (string | number | null)[][]
    } | null>(null)

    const handleFacilityCsv = useCallback(() => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = buildCsvBlob(p.meta, p.headers, p.rows)
        triggerDownload(blob, buildFilename(p.meta, 'csv'))
    }, [])

    const handleFacilityXlsx = useCallback(async () => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = await buildXlsxBlob('Facility EPR', p.meta, p.headers, p.rows)
        triggerDownload(blob, buildFilename(p.meta, 'xlsx'))
    }, [])

    const handleFacilityPdf = useCallback(() => {
        const p = exportPayloadRef.current
        if (p === null) return
        const blob = buildPdfBlob(p.meta, p.headers, p.rows)
        triggerDownload(blob, buildFilename(p.meta, 'pdf'))
    }, [])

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
                                Reload the page to sign back in to DHIS2, then return to this view.
                            </p>
                            <button onClick={() => window.location.reload()}>Reload page</button>
                        </NoticeBox>
                    ) : (
                        <NoticeBox error title="Couldn't load EPR data.">
                            <p style={{ marginTop: 0 }}>
                                Something went wrong fetching analytics. Check your connection and reload.
                            </p>
                            <button
                                onClick={() => analytics.refetch(cascade.selectedCountyId ?? '', 5, displayYear)}
                            >
                                Reload data
                            </button>
                        </NoticeBox>
                    )}
                </div>
            </div>
        )
    }

    // 3. No county selected — empty state
    if (!cascade.selectedCountyId) {
        return (
            <div style={S.page}>
                <div style={S.content}>

                    <div style={S.cardSpacer}>
                        <Card>
                            <div style={S.filterInner}>
                                <OrgUnitCascade {...cascade} showFacility={false} />
                                <YearPicker value={displayYear} onChange={setDisplayYear} />
                            </div>
                        </Card>
                    </div>
                    <NoticeBox title="Select a county to view its facilities">
                        This table shows weekly case counts for facilities in the selected county
                        that have submitted EPR reports. Choose a county from the cascade
                        above to load facility data.
                    </NoticeBox>
                </div>
            </div>
        )
    }

    // 4. Data branch

    // Merge currentData and baselineData rows for parseAnalyticsResponseByOu.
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

    // Parse multi-OU response — returns Map<ouId, {displayYearData, priorYearsData}>
    // Only OUs that appear in the analytics rows are in this map (reporting only).
    // Pass countyId guard so the county-aggregate row is never thresholded as a facility —
    // mirrors the same guard in SubcountyView.
    const ouDataMap = parseAnalyticsResponseByOu(
        mergedRaw,
        allPeriodIds,
        displayYear,
        priorYrs,
        cascade.selectedCountyId ?? undefined,
        indicatorConfig,
    )

    // Resolve facility names from cascade.facilities (light metadata list).
    // Names MUST come from cascade lists, not analytics metaData, because
    // useMultiOuAnalyticsQuery sets skipMeta:true so metaData.items is empty.
    const facNameById = new Map(cascade.facilities.map(f => [f.id, f.name]))
    const ouName = (id: string): string => facNameById.get(id) ?? id

    // Pre-compute a facility→sub-county lookup from cascade.facilities for the Sub-county
    // column and sub-county filter. cascade.facilities does NOT drive the row list.
    //
    // A facility's path is …/{countyId}/{subcountyId}/{wardId}/{facilityId}, so sub-county
    // membership is tested by checking whether a sub-county id appears in the path.
    const scById = new Map(cascade.subcounties.map(s => [s.id, s.name]))
    const facilityScLookup = new Map<string, { subCountyId: string; subCountyName: string }>()
    for (const f of cascade.facilities) {
        const matchingSc = cascade.subcounties.find(s => f.path.includes(`/${s.id}/`))
        facilityScLookup.set(f.id, {
            subCountyId: matchingSc?.id ?? '',
            subCountyName: matchingSc ? (scById.get(matchingSc.id) ?? '') : '—',
        })
    }

    // Rows sourced from analytics ouDataMap (reporting facilities only).
    // A sub-county selection narrows to that sub-county's facilities.
    const facilityRows: FacilityRowData[] = []
    for (const [fid, data] of ouDataMap) {
        const sc = facilityScLookup.get(fid) ?? { subCountyId: '', subCountyName: '—' }
        // Apply sub-county filter only — there is no Facility dropdown on this page (showFacility={false}).
        // If no sub-county is selected, show all reporting facilities in the county.
        if (cascade.selectedSubcountyId && sc.subCountyId !== cascade.selectedSubcountyId) continue
        facilityRows.push({
            facility: { id: fid, name: ouName(fid) },
            subCountyId: sc.subCountyId,
            subCountyName: sc.subCountyName,
            displayYearData: data.displayYearData,
            priorYearsData: data.priorYearsData,
        })
    }

    // Sort by sub-county name, then facility name.
    facilityRows.sort(
        (a, b) =>
            a.subCountyName.localeCompare(b.subCountyName) ||
            a.facility.name.localeCompare(b.facility.name)
    )

    const maxWeek = lastWeekToDisplay(displayYear)

    // Compute per-facility thresholds once per facility.
    const facilityThresholds = new Map<string, WeekThreshold[]>()
    for (const fr of facilityRows) {
        facilityThresholds.set(
            fr.facility.id,
            computeThresholds(fr.priorYearsData, displayYear)
        )
    }

    // Compute per-facility outbreak flag.
    const facilityOutbreak = new Map<string, boolean>()
    for (const fr of facilityRows) {
        const thresholdsForFacility = facilityThresholds.get(fr.facility.id) ?? []
        const weekSeries = thresholdsForFacility
            .filter(t => t.week <= maxWeek)
            .map(t => ({
                week: t.week,
                cases: fr.displayYearData.get(t.week) ?? null,
                action: t.action,
            }))
        facilityOutbreak.set(fr.facility.id, detectOutbreak(weekSeries, indicatorConfig.outbreakConsecutiveWeeks))
    }

    const outbreakFacilities = facilityRows
        .filter(fr => facilityOutbreak.get(fr.facility.id) === true)
        .map(fr => ({ id: fr.facility.id, name: fr.facility.name }))

    // Expand facility rows into flat rows (one per facility × week).
    // Latest week first: weeks run maxWeek → 1 within each facility block.
    const flatRows: FlatRow[] = []
    for (const fr of facilityRows) {
        for (let week = maxWeek; week >= 1; week--) {
            flatRows.push({
                facility: fr.facility,
                week,
                subCountyName: fr.subCountyName,
                facilityRow: fr,
            })
        }
    }

    const totalRows = flatRows.length
    const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))
    const safeCurrentPage = Math.min(currentPage, totalPages)
    const pageRows = flatRows.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize)

    const baselineYearColumns = priorYrs

    // County name — the view is always scoped to a single selected county, so every
    // row carries the same county. Resolved once and shown in the County column.
    const countyName =
        cascade.counties.find(c => c.id === cascade.selectedCountyId)?.name ??
        cascade.selectedCountyId ??
        '—'

    // Export setup

    const facilityMeta: ExportMeta = {
        reportName: 'Kenya EPR Surveillance',
        orgUnitName: cascade.counties.find(c => c.id === cascade.selectedCountyId)?.name ?? cascade.selectedCountyId ?? 'Unknown',
        orgUnitLevel: 'county',
        periodStart: `${String(displayYear)}-W01`,
        periodEnd: `${String(displayYear)}-W${String(maxWeek).padStart(2, '0')}`,
        indicatorName: indicatorConfig.indicatorName,
        generatedOn: new Date().toISOString().slice(0, 10),
    }

    // Facility serialiser headers — column order matches the table thead exactly:
    // County | Sub-county | Facility | Week | {baseline year cols} | {displayYear} | Alert | Action
    const facilityHeaders = [
        'County',
        'Sub-county',
        'Facility',
        'Week',
        'Week dates',
        ...baselineYearColumns.map(String),
        String(displayYear),
        'Alert Threshold',
        'Action Threshold',
    ]

    // Build serialiser rows from flatRows (ALL rows — not pageRows).
    // CRITICAL: export must use all rows, not just the current page.
    const facilityRows_export: (string | number | null)[][] = flatRows.map(flatRow => {
        const yearCells = baselineYearColumns.map((_, yearIdx) => {
            const priorYearEntry = flatRow.facilityRow.priorYearsData[yearIdx]
            return priorYearEntry?.weeks.get(flatRow.week) ?? null
        })

        // Threshold: null for insufficient-history weeks.
        const thresholdsForFacility = facilityThresholds.get(flatRow.facility.id) ?? []
        const t = thresholdsForFacility.find(ft => ft.week === flatRow.week)
        const alertCell = (t && !t.insufficientHistory) ? (t.alert ?? null) : null
        const actionCell = (t && !t.insufficientHistory) ? (t.action ?? null) : null

        const currentYearCell = flatRow.facilityRow.displayYearData.get(flatRow.week) ?? null

        return [
            countyName,
            flatRow.subCountyName,
            flatRow.facility.name,
            flatRow.week,
            formatWeekRangeIso(displayYear, flatRow.week),
            ...yearCells,
            currentYearCell,
            alertCell,
            actionCell,
        ]
    })

    // Refresh the export payload ref with this render's data so the stable export callbacks
    // serialise the current view. flatRows (ALL rows, not pageRows) for the full-dataset contract.
    exportPayloadRef.current = {
        meta: facilityMeta,
        headers: facilityHeaders,
        rows: facilityRows_export,
    }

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
                {outbreakFacilities.length > 0 && (
                    <div style={{ marginBottom: 32 }}>
                        <NoticeBox warning title="Possible outbreak">
                            {outbreakFacilities.map(f => f.name).join(', ')} reported cases at or
                            above the action threshold for &ge;&nbsp;{indicatorConfig.outbreakConsecutiveWeeks} consecutive weeks.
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

                <Card>
                    <div style={S.cardInner}>
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 16,
                        marginBottom: 16,
                    }}>
                        <h2 style={{ ...S.sectionHeading, margin: 0 }}>Facility summary</h2>
                        <ExportToolbar
                            onCsv={handleFacilityCsv}
                            onXlsx={handleFacilityXlsx}
                            onPdf={handleFacilityPdf}
                        />
                    </div>
                    <div className="epr-rate-table">
                        <style>{`
                            .epr-rate-table table {
                                border-collapse: collapse;
                                width: 100%;
                                font-size: 14px;
                                color: #212934;
                                border: 1px solid #e8edf2;
                            }
                            .epr-rate-table th,
                            .epr-rate-table td {
                                padding: 12px 16px;
                                text-align: right;
                                border-right: 1px solid #e8edf2;
                                border-bottom: 1px solid #e8edf2;
                                white-space: nowrap;
                            }
                            /* County, sub-county and facility columns stay left-aligned */
                            .epr-rate-table th:nth-child(-n+3),
                            .epr-rate-table td:nth-child(-n+3) { text-align: left; }
                            /* Internal grid only — no outer perimeter (the Card draws the frame). */
                            .epr-rate-table th:last-child,
                            .epr-rate-table td:last-child { border-right: none; }
                            .epr-rate-table tbody tr:last-child td { border-bottom: none; }
                            .epr-rate-table thead th {
                                background: #f3f5f7;
                                color: #4a5768;
                                font-weight: 500;
                            }
                            /* Threshold-breach row tint: red above Action, amber above Alert.
                               Row-level tint on tr (not td) — mirrors ReportingRateTable pattern. */
                            .epr-rate-table tbody tr.epr-breach-action td { background: #fdecea; }
                            .epr-rate-table tbody tr.epr-breach-alert td { background: #fff4e5; }
                            .epr-rate-table tbody tr:hover td { background: #f9fafb; }
                            /* Keep the breach tint visible on hover (higher specificity). */
                            .epr-rate-table tbody tr.epr-breach-action:hover td { background: #fbddd6; }
                            .epr-rate-table tbody tr.epr-breach-alert:hover td { background: #ffe9cc; }
                        `}</style>
                        <table>
                            <thead>
                                <tr>
                                    <th>County</th>
                                    <th>Sub-county</th>
                                    <th>Facility</th>
                                    <th>Week</th>
                                    {baselineYearColumns.map(year => (
                                        <th key={year}>{year}</th>
                                    ))}
                                    <th>{displayYear}</th>
                                    <th>Alert</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {pageRows.map((row, rowIdx) => {
                                    const cases = row.facilityRow.displayYearData.get(row.week) ?? null
                                    const thresholdsForFacility = facilityThresholds.get(row.facility.id) ?? []
                                    const t = thresholdsForFacility.find(ft => ft.week === row.week)
                                    const breach = thresholdBreach(
                                        cases,
                                        t?.alert ?? null,
                                        t?.action ?? null
                                    )
                                    const rowClass =
                                        breach === 'action'
                                            ? 'epr-breach-action'
                                            : breach === 'alert'
                                            ? 'epr-breach-alert'
                                            : undefined

                                    const isSelected = row.facility.id === cascade.selectedFacilityId
                                    const isOutbreak = facilityOutbreak.get(row.facility.id) ?? false

                                    // Sub-county and facility name are shown on every row.
                                    // The outbreak badge is still rendered once — on the first
                                    // week row of each facility block — to avoid repetition.
                                    const prevRow = rowIdx > 0 ? pageRows[rowIdx - 1] : null
                                    const isFirstFacilityRow =
                                        !prevRow || prevRow.facility.id !== row.facility.id

                                    return (
                                        <tr
                                            key={`${row.facility.id}-${row.week}`}
                                            className={rowClass}
                                            ref={isSelected ? selectedRowRef : undefined}
                                            style={isSelected
                                                ? { outline: '2px solid #147cd7' }
                                                : undefined
                                            }
                                        >
                                            <td>{countyName}</td>

                                            <td>{row.subCountyName}</td>

                                            {/* Facility name (every row) with optional outbreak badge (first row only) */}
                                            <td>
                                                {row.facility.name}
                                                {isFirstFacilityRow && isOutbreak && (
                                                    <span
                                                        title={`Cases ≥ action threshold for ≥ ${indicatorConfig.outbreakConsecutiveWeeks} consecutive weeks`}
                                                        style={{ marginLeft: 8 }}
                                                    >
                                                        <Tag negative bold>Outbreak</Tag>
                                                    </span>
                                                )}
                                            </td>

                                            <td style={{ whiteSpace: 'nowrap' }}>
                                                {row.week}
                                                <span style={{ fontSize: 12, color: TOKENS.textMuted, marginLeft: 6 }}>
                                                    ({formatWeekRangeShort(displayYear, row.week)})
                                                </span>
                                            </td>

                                            {baselineYearColumns.map((year, yearIdx) => {
                                                const priorYearEntry = row.facilityRow.priorYearsData[yearIdx]
                                                const v = priorYearEntry?.weeks.get(row.week) ?? null
                                                return (
                                                    <td
                                                        key={year}
                                                        title={v === null ? 'No report' : undefined}
                                                    >
                                                        {v === null ? '—' : v}
                                                    </td>
                                                )
                                            })}

                                            <td title={cases === null ? 'No report' : undefined}>
                                                {cases === null ? '—' : cases}
                                            </td>

                                            <td>
                                                {t?.insufficientHistory
                                                    ? '—'
                                                    : (t?.alert !== null && t?.alert !== undefined ? t.alert : '—')}
                                            </td>

                                            <td>
                                                {t?.insufficientHistory
                                                    ? '—'
                                                    : (t?.action !== null && t?.action !== undefined ? t.action : '—')}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Paging controls */}
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        padding: '12px 0 0',
                        marginTop: 12,
                        borderTop: `1px solid ${TOKENS.border}`,
                        flexWrap: 'wrap',
                    }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: TOKENS.textMuted }}>
                            Rows per page:
                            <select
                                value={pageSize}
                                onChange={e => {
                                    setPageSize(Number(e.target.value))
                                    setCurrentPage(1)
                                }}
                                style={{ fontSize: 14, padding: '2px 4px' }}
                            >
                                {PAGE_SIZE_OPTIONS.map(opt => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </select>
                        </label>

                        <span style={{ fontSize: 14, color: TOKENS.textMuted, flexGrow: 1 }}>
                            Page {safeCurrentPage} of {totalPages}
                        </span>

                        <button
                            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                            disabled={safeCurrentPage === 1}
                            style={{ fontSize: 14 }}
                        >
                            Previous
                        </button>
                        <button
                            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                            disabled={safeCurrentPage === totalPages}
                            style={{ fontSize: 14 }}
                        >
                            Next
                        </button>
                    </div>
                    </div>
                </Card>
            </div>
        </div>
    )
}
