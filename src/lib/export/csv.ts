/**
 * CSV serialiser — hand-rolled RFC 4180 with UTF-8 BOM and title block.
 *
 * null-vs-zero fidelity: null → '' (empty cell), 0 → '0' (literal zero).
 * Never use `v || ''` or `!v` as null guards — 0 is falsy and would be silently dropped.
 */

import { ExportMeta, buildTitleLines } from './helpers'

/**
 * RFC 4180 CSV cell quoting.
 *
 * Wraps the value in double-quotes when it contains:
 *   - a comma
 *   - a double-quote
 *   - a carriage return or linefeed
 *   - leading or trailing whitespace (v !== v.trim())
 *
 * Internal double-quotes are doubled per RFC 4180.
 *
 * Additionally quotes any cell whose value starts with one of the OWASP formula-injection
 * lead characters — '=', '+', '-', '@', TAB (\t), or CR (\r) — to prevent CSV formula
 * injection when the exported file is opened in Excel or Google Sheets. The quoted value
 * is prefixed with a leading apostrophe so the cell is treated as text, not a formula.
 * Example: '=SUM(A1)' → '"\'=SUM(A1)"'  — rendered as literal text in Excel.
 *
 * Numeric exception (fidelity): a cell that is a valid number — including negatives
 * ('-3') and decimals/exponents — is NEVER rewritten. '-3' starts with '-' but is a
 * value, not a formula; prefixing it with an apostrophe would corrupt the data. The
 * raw value is also checked (not just the trimmed value) so a leading TAB/CR cannot
 * smuggle a formula past the guard.
 */
const FORMULA_LEAD = /^[=+\-@\t\r]/
const NUMERIC_LITERAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

function quoteCsvCell(v: string): string {
    const trimmed = v.trim()

    // CSV formula injection guard — skip valid numbers so negatives/decimals
    // survive intact; check both trimmed and raw so leading whitespace/control chars can't bypass it.
    if (!NUMERIC_LITERAL.test(trimmed) && (FORMULA_LEAD.test(trimmed) || FORMULA_LEAD.test(v))) {
        const escaped = v.replace(/"/g, '""')
        return `"'${escaped}"`
    }

    // Standard RFC 4180 quoting
    if (/[,"\n\r]/.test(v) || v !== trimmed) {
        return `"${v.replace(/"/g, '""')}"`
    }

    return v
}

function csvRow(cells: string[]): string {
    return cells.map(quoteCsvCell).join(',')
}

/**
 * Serialise a data table to a CSV Blob with UTF-8 BOM and title block.
 *
 * Layout:
 *   Line 1–4: title block rows — one quoted cell per line, column A only
 *   Line 5:   blank separator
 *   Line 6:   header row
 *   Line 7+:  data rows
 *
 * null-vs-zero contract (MANDATORY — never relax):
 *   - null → '' (empty cell — missing report, on-screen '—')
 *   - 0    → '0' (literal zero — reported zero, must not become blank)
 *
 * @param meta      Export metadata for the title block and filename
 * @param headers   Column header strings
 * @param rows      Data rows; each cell is string | number | null
 * @returns         Blob with MIME type 'text/csv;charset=utf-8;' and UTF-8 BOM
 */
export function buildCsvBlob(
    meta: ExportMeta,
    headers: string[],
    rows: (string | number | null)[][]
): Blob {
    const titleLines = buildTitleLines(meta)

    const lines: string[] = [
        ...titleLines.map(t => quoteCsvCell(t)),
        '',
        csvRow(headers),
        // Data rows — explicit === null check is MANDATORY (never v || '')
        ...rows.map(row =>
            csvRow(row.map(v => v === null ? '' : String(v)))
        ),
    ]

    // UTF-8 BOM (﻿) so Excel auto-detects the encoding
    // CRLF line endings per RFC 4180
    const csv = '﻿' + lines.join('\r\n')

    return new Blob([csv], { type: 'text/csv;charset=utf-8;' })
}
