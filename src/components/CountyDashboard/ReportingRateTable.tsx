import React from 'react'
import { WeekThreshold, thresholdBreach } from '../../lib/threshold'
import { formatWeekRangeShort } from '../../lib/isoWeeks'

interface ReportingRateTableProps {
    thresholds: WeekThreshold[]
    reportingRate: Map<number, number | null>
    displayYearData: Map<number, number | null>
    /** Baseline years (ascending, e.g. [2021,2022,2023,2024,2025]) — one column each. */
    baselineYears: number[]
    /** The year being charted; its column shows current-year cases (replaces the Cases column). */
    displayYear: number
}

/**
 * ReportingRateTable — one row per epi-week.
 *
 * Columns: Week · {baseline years ascending} · {display year} · Reporting rate · Alert Threshold · Action Threshold
 *
 * Rendered as a plain semantic <table> (not @dhis2/ui DataTable): that component
 * did not honor right-aligned headers or vertical column borders in this version,
 * so the markup is hand-rolled and styled with DHIS2 tokens for full control.
 *
 * Missing report cells render '—' with title="No report"; reported-zero cells render '0'.
 * Insufficient-history weeks show '—' in alert/action.
 */
export function ReportingRateTable({
    thresholds,
    reportingRate,
    displayYearData,
    baselineYears,
    displayYear,
}: ReportingRateTableProps) {
    const yearColumns = [...baselineYears, displayYear]

    return (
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
                /* Week column stays left-aligned; everything else is right-aligned. */
                .epr-rate-table th:first-child,
                .epr-rate-table td:first-child { text-align: left; }
                /* Internal grid only — no outer perimeter (the Card draws the frame). */
                .epr-rate-table th:last-child,
                .epr-rate-table td:last-child { border-right: none; }
                .epr-rate-table tbody tr:last-child td { border-bottom: none; }
                .epr-rate-table thead th {
                    background: #f3f5f7;
                    color: #4a5768;
                    font-weight: 500;
                }
                /* Current-year column emphasis (last year column = display year). */
                .epr-rate-table .epr-current-year { font-weight: 500; }
                /* Threshold-breach row tint: red above Action, amber above Alert. */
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
                        <th>Week</th>
                        {yearColumns.map(year => (
                            <th
                                key={year}
                                className={year === displayYear ? 'epr-current-year' : undefined}
                            >
                                {year}
                            </th>
                        ))}
                        <th>Reporting rate</th>
                        <th>Alert Threshold</th>
                        <th>Action Threshold</th>
                    </tr>
                </thead>
                <tbody>
                    {/* Latest week first: render rows in descending week order (most recent on top). */}
                    {[...thresholds].slice().reverse().map(t => {
                        const rr = reportingRate.get(t.week) ?? null
                        // A reporting rate of 0% means no facility reported for the week —
                        // treat it as "no report" (—) rather than a meaningful "0.0%".
                        const noReport = rr === null || rr === 0
                        const valueByYear = new Map(
                            t.inputs.yearValues.map(yv => [yv.year, yv.value])
                        )

                        const cases = displayYearData.get(t.week) ?? null
                        const breach = thresholdBreach(cases, t.alert, t.action)
                        const rowClass =
                            breach === 'action'
                                ? 'epr-breach-action'
                                : breach === 'alert'
                                ? 'epr-breach-alert'
                                : undefined

                        return (
                            <tr key={t.week} className={rowClass}>
                                <td style={{ whiteSpace: 'nowrap' }}>
                                    {t.week}
                                    <span style={{ fontSize: 12, color: '#4a5768', marginLeft: 6 }}>
                                        ({formatWeekRangeShort(displayYear, t.week)})
                                    </span>
                                </td>

                                {/* Year columns — display year shows current-year cases. */}
                                {yearColumns.map(year => {
                                    const v =
                                        year === displayYear
                                            ? displayYearData.get(t.week) ?? null
                                            : valueByYear.get(year) ?? null
                                    return (
                                        <td
                                            key={year}
                                            className={year === displayYear ? 'epr-current-year' : undefined}
                                            title={v === null ? 'No report' : undefined}
                                        >
                                            {v === null ? '—' : v}
                                        </td>
                                    )
                                })}

                                <td title={noReport ? 'No report' : undefined}>
                                    {noReport ? '—' : `${rr.toFixed(1)}%`}
                                </td>

                                {/* No threshold for insufficient-history weeks */}
                                <td>
                                    {t.insufficientHistory
                                        ? '—'
                                        : (t.alert !== null ? t.alert : '—')}
                                </td>
                                <td>
                                    {t.insufficientHistory
                                        ? '—'
                                        : (t.action !== null ? t.action : '—')}
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
}
