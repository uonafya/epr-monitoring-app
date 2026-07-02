import React, { useState } from 'react'
import { NoticeBox, Tag } from '@dhis2/ui'
import { computeThresholds, thresholdBreach, detectOutbreak } from '../../lib/threshold'
import { lastWeekToDisplay, formatWeekRangeShort } from '../../lib/isoWeeks'
import { OUTBREAK_CONSECUTIVE_WEEKS } from '../../constants/dhis2Ids'
// OUTBREAK_CONSECUTIVE_WEEKS is still imported here as a default for backwards compatibility.
// The OuPivotTableProps now accepts outbreakConsecutiveWeeks as an optional prop;
// callers that pass indicatorConfig can override it.

/** Per-cell tooltip styles — mirrored from EprChart ThresholdTooltip. Values rendered as React text nodes. */
const tipCell: React.CSSProperties = {
    padding: '3px 10px 3px 0',
    textAlign: 'left',
    borderBottom: '1px solid #f0f2f5',
}
const tipCellNum: React.CSSProperties = {
    padding: '3px 0',
    textAlign: 'right',
    borderBottom: '1px solid #f0f2f5',
    fontVariantNumeric: 'tabular-nums',
}
const tipHead: React.CSSProperties = {
    ...tipCell,
    color: '#4a5768',
    fontWeight: 500,
    borderBottom: '1px solid #e8edf2',
}
const tipHeadNum: React.CSSProperties = {
    ...tipCellNum,
    color: '#4a5768',
    fontWeight: 500,
    borderBottom: '1px solid #e8edf2',
}

interface CellTooltipProps {
    ouName: string
    week: number
    yearValues: Array<{ year: number; value: number | null }>
    alert: number | null
    action: number | null
    insufficientHistory: boolean
    unitNoun: string
}

/**
 * Per-cell hover tooltip — mirrors ThresholdTooltip from EprChart.
 * Shows OU name + week header, per-year baseline table, and alert/action lines.
 */
function CellTooltip({
    ouName,
    week,
    yearValues,
    alert,
    action,
    insufficientHistory,
}: CellTooltipProps) {
    return (
        <div
            style={{
                background: '#fff',
                border: '1px solid #e8edf2',
                borderRadius: 4,
                boxShadow: '0 2px 6px rgba(33,41,52,0.12)',
                padding: 12,
                fontSize: 13,
                color: '#212934',
                minWidth: 180,
                zIndex: 100,
                pointerEvents: 'none',
            }}
        >
            <p style={{ fontWeight: 500, margin: '0 0 8px' }}>
                {ouName}
                {' · Week '}
                {week}
            </p>

            <table style={{ borderCollapse: 'collapse', width: '100%', marginBottom: 8 }}>
                <thead>
                    <tr>
                        <th style={tipHead}>Year</th>
                        <th style={tipHeadNum}>Cases</th>
                    </tr>
                </thead>
                <tbody>
                    {yearValues.map(r => (
                        <tr key={r.year}>
                            <td style={tipCell}>{r.year}</td>
                            <td style={tipCellNum}>
                                {r.value === null ? 'No report' : r.value}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {insufficientHistory ? (
                <p style={{ color: '#ff9302', margin: 0 }}>
                    {'Insufficient history (<2 years)'}
                </p>
            ) : (
                <>
                    <p style={{ margin: '0 0 2px' }}>
                        {'Alert Threshold: '}
                        {alert}
                    </p>
                    <p style={{ margin: 0 }}>
                        {'Action Threshold: '}
                        {action}
                    </p>
                </>
            )}
        </div>
    )
}

/** Pivot table styles — cell-level breach tint on td (not tr). */
const PIVOT_CSS = `
    .epr-ou-pivot table {
        border-collapse: collapse;
        width: 100%;
        font-size: 14px;
        color: #212934;
        border: 1px solid #e8edf2;
    }
    .epr-ou-pivot th,
    .epr-ou-pivot td {
        padding: 12px 16px;
        text-align: right;
        border-right: 1px solid #e8edf2;
        border-bottom: 1px solid #e8edf2;
        white-space: nowrap;
        position: relative;
    }
    .epr-ou-pivot th:first-child,
    .epr-ou-pivot td:first-child {
        text-align: left;
    }
    .epr-ou-pivot th:last-child,
    .epr-ou-pivot td:last-child {
        border-right: none;
    }
    .epr-ou-pivot tbody tr:last-child td {
        border-bottom: none;
    }
    .epr-ou-pivot thead th {
        background: #f3f5f7;
        color: #4a5768;
        font-weight: 500;
        vertical-align: bottom;
    }
    /* Cell-level breach tint on td (not tr) */
    .epr-ou-pivot tbody td.epr-breach-action { background: #fdecea; }
    .epr-ou-pivot tbody td.epr-breach-alert  { background: #fff4e5; }
    .epr-ou-pivot tbody td:hover { background: #f9fafb; }
    /* Higher-specificity hover overrides to keep tint visible */
    .epr-ou-pivot tbody td.epr-breach-action:hover { background: #fbddd6; }
    .epr-ou-pivot tbody td.epr-breach-alert:hover  { background: #ffe9cc; }
`

export interface OuEntry {
    id: string
    name: string
}

export type OuDataMap = Map<string, {
    displayYearData: Map<number, number | null>
    priorYearsData: Array<{ year: number; weeks: Map<number, number | null> }>
}>

interface OuPivotTableProps {
    /** Already-resolved OU list, sorted by the caller */
    ouList: OuEntry[]
    /** Per-OU parsed analytics data, keyed by ouId */
    ouDataMap: OuDataMap
    /** Year whose weekly data is displayed */
    displayYear: number
    /**
     * Singular noun for OU type — used in the column header ("Week"),
     * outbreak banner wording, and empty-state text.
     * Examples: "Sub-county", "County"
     */
    unitNoun: string
    /**
     * Runtime-configurable outbreak threshold (consecutive weeks at/above action threshold).
     * Defaults to OUTBREAK_CONSECUTIVE_WEEKS compile-time constant for backwards compat.
     */
    outbreakConsecutiveWeeks?: number
    /**
     * Optional content rendered BELOW the outbreak banner and ABOVE the table
     * (e.g. a section heading + export toolbar). Lets callers keep the banner at the
     * very top of the card while the title/controls sit directly above the table.
     */
    header?: React.ReactNode
    /**
     * When false, the internal outbreak banner is NOT rendered (per-column badges still
     * show). Use when the caller renders its own banner at the page top via findOutbreakOus.
     * Defaults to true.
     */
    showOutbreakBanner?: boolean
}

/**
 * Detect which OUs are in a possible-outbreak state: cases at/above their own action
 * threshold for >= `outbreakConsecutiveWeeks` consecutive weeks.
 *
 * Exported so callers (e.g. SubcountyView) can render the outbreak banner at the page
 * top while OuPivotTable renders only the per-column badges (showOutbreakBanner={false}).
 */
export function findOutbreakOus(
    ouList: OuEntry[],
    ouDataMap: OuDataMap,
    displayYear: number,
    outbreakConsecutiveWeeks: number,
): Array<{ id: string; name: string }> {
    const maxWeek = lastWeekToDisplay(displayYear)
    const result: Array<{ id: string; name: string }> = []
    for (const ou of ouList) {
        const ouData = ouDataMap.get(ou.id)
        const thresholds = computeThresholds(ouData?.priorYearsData ?? [], displayYear)
        const weekSeries = thresholds
            .filter(t => t.week <= maxWeek)
            .map(t => ({
                week: t.week,
                cases: ouData?.displayYearData.get(t.week) ?? null,
                action: t.action,
            }))
        if (detectOutbreak(weekSeries, outbreakConsecutiveWeeks)) {
            result.push({ id: ou.id, name: ou.name })
        }
    }
    return result
}

/**
 * OuPivotTable — shared period × OU pivot table.
 *
 * Renders a week × OU pivot where:
 *   - rows  = epi-weeks of displayYear, latest week first (maxWeek → 1)
 *   - columns = one per ouList entry (pre-sorted by caller)
 *
 * Cell tinting uses each OU's own alert/action thresholds.
 * Outbreak banner + per-column badge at >= consecutive action breaches per OU.
 * Missing reports: em-dash with title="No report". Reported zeros: "0".
 * Insufficient history: no tint, explicit "Insufficient history" Tag.
 * Per-cell hover tooltip showing per-year baseline + thresholds.
 */
export function OuPivotTable({ ouList, ouDataMap, displayYear, unitNoun, outbreakConsecutiveWeeks = OUTBREAK_CONSECUTIVE_WEEKS, header, showOutbreakBanner = true }: OuPivotTableProps) {
    const [hoveredCell, setHoveredCell] = useState<{ ouId: string; week: number } | null>(null)

    // maxWeek: don't show future weeks for the current ISO year.
    // Latest week first: rows run maxWeek → 1 (descending) so the most recent week is on top.
    const maxWeek = lastWeekToDisplay(displayYear)
    const weeks = Array.from({ length: maxWeek }, (_, i) => maxWeek - i)

    // Per-OU threshold computation — one computeThresholds call per OU.
    const ouThresholds = new Map(
        ouList.map(ou => {
            const ouData = ouDataMap.get(ou.id)
            const thresholds = computeThresholds(ouData?.priorYearsData ?? [], displayYear)
            return [ou.id, thresholds] as const
        })
    )

    // detectOutbreak per OU — each OU uses its own thresholds.
    const outbreakOus = findOutbreakOus(ouList, ouDataMap, displayYear, outbreakConsecutiveWeeks)

    const outbreakIds = new Set(outbreakOus.map(ou => ou.id))

    // Show "Insufficient history" Tag when ALL threshold weeks for an OU have
    // insufficientHistory — absence of tint must NEVER read as "safe".
    const allInsufficient = (ouId: string): boolean => {
        const thresholds = ouThresholds.get(ouId) ?? []
        return thresholds.length > 0 && thresholds.every(t => t.insufficientHistory)
    }

    return (
        <>
            {/* Outbreak banner — suppressed when the caller renders its own page-top banner (showOutbreakBanner={false}). */}
            {showOutbreakBanner && outbreakOus.length > 0 && (
                <div style={{ marginBottom: 32 }}>
                    <NoticeBox warning title="Possible outbreak">
                        {outbreakOus.map(ou => ou.name).join(', ')}
                        {' reported cases at or above the action threshold for ≥ '}
                        {outbreakConsecutiveWeeks}
                        {' consecutive weeks.'}
                    </NoticeBox>
                </div>
            )}

            {/* Caller-supplied header (e.g. section title + export toolbar) — sits below
                the outbreak banner and above the table. */}
            {header}

            {/* Empty state: no reporting OUs in analytics response */}
            {ouList.length === 0 && (
                <NoticeBox title={`No EPR data for this selection`}>
                    {'No weekly reports were found for the selected area in '}
                    {displayYear}
                    {`. Only ${unitNoun.toLowerCase()}s that have submitted reports are shown. Try another selection or year, or confirm reporting for this period in DHIS2.`}
                </NoticeBox>
            )}

            {/* Pivot table — only rendered when OUs are available */}
            {ouList.length > 0 && (
                <div className="epr-ou-pivot">
                    {/* Pivot table styles */}
                    <style>{PIVOT_CSS}</style>

                    <div style={{ overflowX: 'auto' }}>
                        <table>
                            <thead>
                                <tr>
                                    <th>Week</th>
                                    {ouList.map(ou => {
                                        const isOutbreak = outbreakIds.has(ou.id)
                                        const isInsufficient = allInsufficient(ou.id)
                                        return (
                                            <th key={ou.id}>
                                                {/* Outbreak badge sits ABOVE the sub-county name */}
                                                {isOutbreak && (
                                                    <span
                                                        style={{
                                                            display: 'block',
                                                            marginBottom: 4,
                                                        }}
                                                        title={`Cases ≥ action threshold for ≥ ${outbreakConsecutiveWeeks} consecutive weeks`}
                                                    >
                                                        <Tag negative bold>
                                                            {'Outbreak'}
                                                        </Tag>
                                                    </span>
                                                )}
                                                    {ou.name}
                                                {isInsufficient && (
                                                    <span
                                                        style={{
                                                            display: 'block',
                                                            marginTop: 4,
                                                        }}
                                                        title="Fewer than 2 prior years of data — no threshold drawn"
                                                    >
                                                        <Tag neutral>
                                                            {'Insufficient history'}
                                                        </Tag>
                                                    </span>
                                                )}
                                            </th>
                                        )
                                    })}
                                </tr>
                            </thead>
                            <tbody>
                                {weeks.map(week => (
                                    <tr key={week}>
                                        <td style={{ whiteSpace: 'nowrap' }}>
                                            {week}
                                            <span style={{ fontSize: 12, color: '#4a5768', fontWeight: 400, marginLeft: 6 }}>
                                                ({formatWeekRangeShort(displayYear, week)})
                                            </span>
                                        </td>
                                        {ouList.map(ou => {
                                            const ouData = ouDataMap.get(ou.id)
                                            const thresholds =
                                                ouThresholds.get(ou.id) ?? []
                                            const t = thresholds.find(
                                                th => th.week === week
                                            )

                                            // null = missing report; 0 = reported zero
                                            const cases =
                                                ouData?.displayYearData.get(week) ??
                                                null

                                            // No tint for insufficient-history cells.
                                            const breach = t?.insufficientHistory
                                                ? ('none' as const)
                                                : thresholdBreach(
                                                      cases,
                                                      t?.alert ?? null,
                                                      t?.action ?? null
                                                  )

                                            const cellClass =
                                                breach === 'action'
                                                    ? 'epr-breach-action'
                                                    : breach === 'alert'
                                                    ? 'epr-breach-alert'
                                                    : undefined

                                            const isHovered =
                                                hoveredCell?.ouId === ou.id &&
                                                hoveredCell?.week === week

                                            return (
                                                <td
                                                    key={ou.id}
                                                    className={cellClass}
                                                    title={
                                                        cases === null
                                                            ? 'No report'
                                                            : undefined
                                                    }
                                                    onMouseEnter={() =>
                                                        setHoveredCell({
                                                            ouId: ou.id,
                                                            week,
                                                        })
                                                    }
                                                    onMouseLeave={() =>
                                                        setHoveredCell(null)
                                                    }
                                                    style={{ position: 'relative' }}
                                                >
                                                    {/* em-dash for missing; numeric for present (incl. 0) */}
                                                    {cases === null ? '—' : cases}

                                                    {/* Per-cell hover tooltip */}
                                                    {isHovered && t && (
                                                        <span
                                                            style={{
                                                                position: 'absolute',
                                                                top: '100%',
                                                                left: 0,
                                                                zIndex: 100,
                                                                pointerEvents:
                                                                    'none',
                                                            }}
                                                        >
                                                            <CellTooltip
                                                                ouName={ou.name}
                                                                week={week}
                                                                yearValues={
                                                                    t.inputs
                                                                        .yearValues
                                                                }
                                                                alert={t.alert}
                                                                action={t.action}
                                                                insufficientHistory={
                                                                    t.insufficientHistory
                                                                }
                                                                unitNoun={unitNoun}
                                                            />
                                                        </span>
                                                    )}
                                                </td>
                                            )
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </>
    )
}
