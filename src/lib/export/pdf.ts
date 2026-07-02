/**
 * PDF serialiser — jsPDF + jspdf-autotable with orientation auto-selection.
 *
 * null-vs-zero fidelity: null → '—' (em-dash U+2014), 0 → '0' (literal zero).
 * Never use `v || '—'` or `!v` as null guards — 0 is falsy.
 *
 * Uses jsPDF built-in Helvetica font only — no custom font embedding.
 * Orientation is auto-selected BEFORE constructing jsPDF — it cannot be changed after.
 */

import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'

import { ExportMeta, buildTitleLines } from './helpers'

/**
 * Column count threshold for auto-selecting landscape orientation.
 * County table (~10 columns) and Sub-county pivot (always wide) exceed this threshold.
 * Portrait is used for narrower tables (e.g. simple facility tables).
 */
const LANDSCAPE_COLUMN_THRESHOLD = 8

/**
 * Serialise a data table to a PDF Blob with title block and auto-table.
 *
 * Layout:
 *   Top of page: title block text (lines at y=10, then 2mm gap)
 *   Below title: jspdf-autotable data grid with header row and data rows
 *
 * Orientation auto-selection:
 *   landscape when headers.length >= LANDSCAPE_COLUMN_THRESHOLD (8), portrait otherwise.
 *   Orientation is computed BEFORE constructing jsPDF — it cannot be changed after.
 *
 * null-vs-zero contract (MANDATORY — never relax):
 *   - null → '—' (em-dash U+2014 — matches on-screen display of missing reports)
 *   - 0    → '0' (literal zero string — reported zero, must not become '—')
 *
 * Font: Helvetica built-in — no custom font file embedded; keeps bundle lean.
 *
 * @param meta     Export metadata for the title block
 * @param headers  Column header strings
 * @param rows     Data rows; each cell is string | number | null
 * @returns        PDF Blob
 */
export function buildPdfBlob(
    meta: ExportMeta,
    headers: string[],
    rows: (string | number | null)[][]
): Blob {
    // Orientation must be fixed at construction time — it cannot be changed on an existing jsPDF instance.
    const orientation: 'landscape' | 'portrait' =
        headers.length >= LANDSCAPE_COLUMN_THRESHOLD ? 'landscape' : 'portrait'

    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })

    // Built-in Helvetica only — no custom font embedding.
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)

    // Title block: lines starting at y=10, 6mm line-height.
    let y = 10
    const titleLines = buildTitleLines(meta)
    for (const line of titleLines) {
        doc.text(line, 14, y)
        y += 6
    }
    y += 2  // small gap before table

    autoTable(doc, {
        startY: y,
        head: [headers],
        // null-vs-zero mapping: null → '—' (em-dash), 0 → '0', others → String(v)
        // Explicit v === null check is MANDATORY — never v || '—' (0 is falsy)
        body: rows.map(row =>
            row.map(v => v === null ? '—' : String(v))
        ),
        styles: { font: 'helvetica', fontSize: 9, cellPadding: 2 },
        headStyles: {
            fillColor: [243, 245, 247] as [number, number, number],
            textColor: [74, 87, 104] as [number, number, number],
            fontStyle: 'bold',
        },
        theme: 'grid',
    })

    return doc.output('blob')
}
