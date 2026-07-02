// Abbreviation list: EPR/surveillance terms from the legacy app and new app.
import React, { useState, useEffect } from 'react'
import { HEADER_HEIGHT } from '../../constants/layout'
import { usePageHeader } from '../../hooks/usePageHeader'

/**
 * Layout styles — DHIS2 design tokens (UI-SPEC §Color/§Spacing).
 * Inlined per the codebase's per-component token pattern (same values as CountyDashboard).
 */
const TOKENS = {
    canvas: '#f3f5f7',   // grey200 — page canvas
    surface: '#ffffff',  // white — card surfaces
    border: '#e8edf2',   // grey300 — card borders
    text: '#212934',     // grey900 — body text
    textMuted: '#4a5768' // grey700 — secondary/labels
}

type AbbreviationEntry = { abbr: string; meaning: string }

const EPR_ABBREVIATIONS: AbbreviationEntry[] = [
    { abbr: 'EPR',              meaning: 'Epidemic Preparedness and Response' },
    { abbr: 'RR',               meaning: 'Reporting Rate' },
    { abbr: 'OU',               meaning: 'Organisation Unit' },
    { abbr: 'DHIS2',            meaning: 'District Health Information Software 2' },
    { abbr: 'MFL',              meaning: 'Master Facility List' },
    { abbr: 'DQ',               meaning: 'Data Quality' },
    { abbr: 'Epi week',         meaning: 'Epidemiological week (ISO week, Monday–Sunday)' },
    { abbr: 'Alert threshold',  meaning: "Median of prior years' weekly cases for the same epi-week (warning line)" },
    { abbr: 'Action threshold', meaning: "Alert threshold + Q3 of prior years' weekly cases (escalation line)" },
    { abbr: 'Q3',               meaning: 'Third quartile (75th percentile, Excel QUARTILE.INC method)' },
    { abbr: 'Outbreak',         meaning: 'Two or more consecutive epi-weeks at or above the action threshold' },
    { abbr: 'LEVEL-2',          meaning: 'County org-unit level in the DHIS2 Kenya hierarchy' },
    { abbr: 'LEVEL-3',          meaning: 'Sub-county org-unit level' },
    { abbr: 'LEVEL-5',          meaning: 'Facility org-unit level' },
    { abbr: 'IDSR',             meaning: 'Integrated Disease Surveillance and Response' },
    { abbr: 'WHO',              meaning: 'World Health Organization' },
    { abbr: 'ISO week',         meaning: 'ISO 8601 week numbering system (week starts Monday; week 1 contains the first Thursday of the year)' },
    { abbr: 'AL (6,12,18,24)', meaning: 'Artemether-Lumefantrine tabs' },
    { abbr: 'AI',              meaning: 'Artesunate Injection' },
    { abbr: 'SP',              meaning: 'Sulphadoxine Pyrimethamine' },
    { abbr: 'RDT',             meaning: 'Rapid Diagnostic Tests' },
    { abbr: 'PMI',             meaning: "President's Malaria Initiative" },
    { abbr: 'HCD',             meaning: 'Health Commodities Dashboard' },
    { abbr: 'USAID',           meaning: 'United States Agency for International Development' },
    { abbr: 'SS',              meaning: 'Stock Status' },
    { abbr: 'SCP',             meaning: 'Supply Chain Performance' },
    { abbr: 'KEMSA',           meaning: 'Kenya Medical Supplies Authority' },
    { abbr: 'NMCP',            meaning: 'National Malaria Control Program' },
    { abbr: 'ACTs',            meaning: 'Artemether-Lumefantrine Tabs' },
    { abbr: 'SOH',             meaning: 'Stock on Hand' },
    { abbr: 'AS',              meaning: 'Artesunate Injection' },
]

export function Abbreviations() {
    const [filterText, setFilterText] = useState('')

    const { setHeader } = usePageHeader()
    useEffect(() => {
        setHeader({
            title: 'Abbreviations',
            subtitle: 'EPR/surveillance terms used throughout the app. Draft — review and extend as needed.',
        })
    }, [setHeader])

    // WR-04: trim the query so a leading/trailing space (common on paste) does not
    // produce a spurious "No abbreviations match"; also compute toLowerCase() once.
    const q = filterText.trim().toLowerCase()
    const filtered =
        q === ''
            ? EPR_ABBREVIATIONS
            : EPR_ABBREVIATIONS.filter(
                  e =>
                      e.abbr.toLowerCase().includes(q) ||
                      e.meaning.toLowerCase().includes(q)
              )

    return (
        <div
            style={{
                background: TOKENS.canvas,
                minHeight: `calc(100vh - ${HEADER_HEIGHT}px)`,
                padding: '24px 24px 48px',
                boxSizing: 'border-box',
                fontFamily: 'Roboto, sans-serif',
                color: TOKENS.text,
            } as React.CSSProperties}
        >
            <div style={{ maxWidth: 1600, margin: '0 auto' } as React.CSSProperties}>
                <input
                    type="text"
                    placeholder="Filter abbreviations…"
                    value={filterText}
                    onChange={e => setFilterText(e.target.value)}
                    style={{
                        fontFamily: 'Roboto, sans-serif',
                        border: `1px solid ${TOKENS.border}`,
                        padding: '8px 12px',
                        borderRadius: 4,
                        fontSize: 14,
                        width: '100%',
                        maxWidth: 320,
                        marginBottom: 16,
                        outline: 'none',
                        color: TOKENS.text,
                        background: TOKENS.surface,
                        boxSizing: 'border-box',
                    } as React.CSSProperties}
                />

                <div
                    style={{
                        background: TOKENS.surface,
                        border: `1px solid ${TOKENS.border}`,
                        borderRadius: 4,
                        padding: 24,
                    } as React.CSSProperties}
                >
                    <table style={{ width: '100%', borderCollapse: 'collapse' } as React.CSSProperties}>
                        <thead>
                            <tr
                                style={{
                                    background: TOKENS.canvas,
                                    borderBottom: `2px solid ${TOKENS.border}`,
                                } as React.CSSProperties}
                            >
                                <th
                                    style={{
                                        padding: '10px 16px',
                                        textAlign: 'left',
                                        fontSize: 13,
                                        fontWeight: 600,
                                        color: TOKENS.textMuted,
                                        letterSpacing: '0.04em',
                                        textTransform: 'uppercase',
                                    } as React.CSSProperties}
                                >
                                    Abbreviation
                                </th>
                                <th
                                    style={{
                                        padding: '10px 16px',
                                        textAlign: 'left',
                                        fontSize: 13,
                                        fontWeight: 600,
                                        color: TOKENS.textMuted,
                                        letterSpacing: '0.04em',
                                        textTransform: 'uppercase',
                                    } as React.CSSProperties}
                                >
                                    Meaning
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={2}
                                        style={{
                                            padding: '10px 16px',
                                            fontSize: 14,
                                            color: TOKENS.textMuted,
                                            fontStyle: 'italic',
                                            borderBottom: `1px solid ${TOKENS.border}`,
                                            verticalAlign: 'top',
                                        } as React.CSSProperties}
                                    >
                                        No abbreviations match your search.
                                    </td>
                                </tr>
                            ) : (
                                filtered.map((entry, idx) => (
                                    // WR-03: key on abbr+index so a future duplicate
                                    // abbreviation cannot silently drop/mis-reconcile rows.
                                    <tr
                                        key={`${entry.abbr}-${idx}`}
                                        style={{
                                            background: idx % 2 === 0 ? TOKENS.surface : '#f9fafb',
                                        } as React.CSSProperties}
                                    >
                                        <td
                                            style={{
                                                padding: '10px 16px',
                                                fontSize: 14,
                                                borderBottom: `1px solid ${TOKENS.border}`,
                                                verticalAlign: 'top',
                                                fontWeight: 500,
                                            } as React.CSSProperties}
                                        >
                                            {entry.abbr}
                                        </td>
                                        <td
                                            style={{
                                                padding: '10px 16px',
                                                fontSize: 14,
                                                borderBottom: `1px solid ${TOKENS.border}`,
                                                verticalAlign: 'top',
                                            } as React.CSSProperties}
                                        >
                                            {entry.meaning}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}
