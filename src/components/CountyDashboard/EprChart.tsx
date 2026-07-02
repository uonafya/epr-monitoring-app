import React from 'react'
import {
    ComposedChart,
    Bar,
    Line,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Legend,
} from 'recharts'
import { WeekThreshold, thresholdBreach } from '../../lib/threshold'

// Semantic chart colors (DHIS2 design tokens)
const CHART_COLORS = {
    cases: '#147cd7',        // blue600 / primary600
    alert: '#ff9302',        // yellow500 / theme.warning
    action: '#d32f2f',       // red500 / theme.error
}

interface ChartWeekDatum {
    week: number
    cases: number | null         // null → chart gap (connectNulls={false})
    alert: number | null         // null when insufficientHistory
    action: number | null
    inputs: WeekThreshold['inputs']
    insufficientHistory: boolean
    displayYear: number          // the year being charted (labels the current-year row in the tooltip)
}

interface ThresholdTooltipProps {
    active?: boolean
    payload?: Array<{ payload: ChartWeekDatum }>
    label?: number
}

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

function ThresholdTooltip({ active, payload, label }: ThresholdTooltipProps) {
    if (!active || !payload?.length) return null

    const d: ChartWeekDatum = payload[0]?.payload
    if (!d) return null

    // Tabulate cases per year: baseline years (historical) + current display year.
    const rows: Array<{ year: number; value: number | null; current: boolean }> = [
        ...d.inputs.yearValues.map(yv => ({ year: yv.year, value: yv.value, current: false })),
        { year: d.displayYear, value: d.cases, current: true },
    ]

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
            }}
        >
            <p style={{ fontWeight: 500, margin: '0 0 8px' }}>{`Week ${label}`}</p>

            <table style={{ borderCollapse: 'collapse', width: '100%', marginBottom: 8 }}>
                <thead>
                    <tr>
                        <th style={tipHead}>Year</th>
                        <th style={tipHeadNum}>Cases</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(r => (
                        <tr key={r.year}>
                            <td style={{ ...tipCell, fontWeight: r.current ? 500 : 400 }}>
                                {r.year}
                            </td>
                            <td style={{ ...tipCellNum, fontWeight: r.current ? 500 : 400 }}>
                                {r.value === null ? 'No report' : r.value}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {d.insufficientHistory ? (
                <p style={{ color: '#ff9302', margin: 0 }}>
                    {'Insufficient history (<2 years)'}
                </p>
            ) : (
                <>
                    <p style={{ margin: '0 0 2px' }}>
                        {'Alert Threshold: '}
                        {d.alert}
                    </p>
                    <p style={{ margin: 0 }}>
                        {'Action Threshold: '}
                        {d.action}
                    </p>
                </>
            )}
        </div>
    )
}

interface EprChartProps {
    displayYearData: Map<number, number | null>
    thresholds: WeekThreshold[]
    displayYear: number
}

/**
 * EprChart — Recharts ComposedChart (Bar + two Lines) for the county EPR dashboard.
 *
 * - Bar: current-year weekly cases (null = gap)
 * - Line (alert): median threshold (null for weeks with insufficientHistory)
 * - Line (action): Q3 threshold (null for weeks with insufficientHistory)
 * - connectNulls={false} on both Lines ensures threshold lines break at insufficient-history weeks
 * - Custom tooltip tabulates per-year cases plus the two thresholds
 */
// Bar fill by threshold breach: red above Action, amber above Alert, else blue.
function barColor(d: ChartWeekDatum): string {
    const breach = thresholdBreach(d.cases, d.alert, d.action)
    if (breach === 'action') return CHART_COLORS.action
    if (breach === 'alert') return CHART_COLORS.alert
    return CHART_COLORS.cases
}

export function EprChart({ displayYearData, thresholds, displayYear }: EprChartProps) {
    const data: ChartWeekDatum[] = thresholds.map(t => ({
        week: t.week,
        cases: displayYearData.get(t.week) ?? null,
        alert: t.insufficientHistory ? null : t.alert,
        action: t.insufficientHistory ? null : t.action,
        inputs: t.inputs,
        insufficientHistory: t.insufficientHistory,
        displayYear,
    }))

    return (
        <ResponsiveContainer width="100%" height={420}>
            <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 32, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                    dataKey="week"
                    height={48}
                    label={{
                        value: 'Epidemiological week',
                        position: 'insideBottom',
                        offset: -4,
                    }}
                />
                <YAxis
                    label={{
                        value: 'Cases',
                        angle: -90,
                        position: 'insideLeft',
                    }}
                />
                <Tooltip content={<ThresholdTooltip />} />
                {/* Legend at top so it never collides with the bottom x-axis title */}
                <Legend verticalAlign="top" height={36} />
                {/* Cases bars — per-bar color by threshold breach. Bar fill stays blue
                    for the legend swatch; Cells recolor each breaching bar. */}
                <Bar
                    dataKey="cases"
                    fill={CHART_COLORS.cases}
                    name="Cases"
                    isAnimationActive={false}
                >
                    {data.map(d => (
                        <Cell key={d.week} fill={barColor(d)} />
                    ))}
                </Bar>
                {/* Alert line — null breaks the line at insufficient-history weeks */}
                <Line
                    dataKey="alert"
                    stroke={CHART_COLORS.alert}
                    dot={false}
                    name="Alert Threshold"
                    connectNulls={false}
                />
                {/* Action line — null breaks the line at insufficient-history weeks */}
                <Line
                    dataKey="action"
                    stroke={CHART_COLORS.action}
                    dot={false}
                    name="Action Threshold"
                    connectNulls={false}
                />
            </ComposedChart>
        </ResponsiveContainer>
    )
}
