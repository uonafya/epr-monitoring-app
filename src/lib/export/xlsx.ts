/**
 * xlsx serialiser — ExcelJS workbook builder.
 *
 * null-vs-zero fidelity: null → empty cell, 0 → numeric 0 cell.
 * Never use `v || null` or `!v` as null guards — 0 is falsy.
 *
 * @dhis2/cli-app-scripts uses Webpack 5 which removed automatic Node polyfills.
 * Importing Buffer here prevents a runtime 'ReferenceError: Buffer is not defined'.
 * If the bundler already polyfills Buffer via another package this import is a no-op.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
import { Buffer } from 'buffer'
import ExcelJS from 'exceljs'

import { ExportMeta, buildTitleLines } from './helpers'

// Ensure Buffer is in scope for ExcelJS (Webpack 5 polyfill guard)
void Buffer

/**
 * Serialise a data table to an xlsx Blob with title block and styled header row.
 *
 * Layout:
 *   Rows 1–4: title block — one value per row in column A
 *   Row 5:    blank separator
 *   Row 6:    header row (bold)
 *   Row 7+:   data rows
 *
 * null-vs-zero contract (MANDATORY — never relax):
 *   - null → null (ExcelJS stores as empty cell — missing report, on-screen '—')
 *   - 0    → 0   (ExcelJS stores as numeric 0 cell — reported zero, must not be blank)
 *
 * Column widths are auto-sized from header text length after all rows are written.
 *
 * @param sheetName  Worksheet tab name
 * @param meta       Export metadata for the title block
 * @param headers    Column header strings
 * @param rows       Data rows; each cell is string | number | null
 * @returns          Promise resolving to xlsx Blob
 */
export async function buildXlsxBlob(
    sheetName: string,
    meta: ExportMeta,
    headers: string[],
    rows: (string | number | null)[][]
): Promise<Blob> {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet(sheetName)

    // Title block rows
    const titleLines = buildTitleLines(meta)
    for (const line of titleLines) {
        ws.addRow([line])
    }
    ws.addRow([])

    const headerRow = ws.addRow(headers)
    headerRow.font = { bold: true }

    // Data rows — explicit === null check is MANDATORY (never v || null)
    // ExcelJS: null value → empty cell (missing report)
    //          number value → numeric cell (reported zero preserved as 0, not blank)
    for (const row of rows) {
        ws.addRow(row.map(v => v === null ? null : v))
    }

    // Auto-size column widths.
    ws.columns = headers.map((_h, i) => ({
        key: String(i),
        width: Math.max(String(headers[i]).length + 2, 12),
    }))

    const buffer = await wb.xlsx.writeBuffer()
    return new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
}
