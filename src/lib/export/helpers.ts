/**
 * Metadata describing an export artefact — used by every serialiser to build
 * the title block and the descriptive filename.
 */
export interface ExportMeta {
    /** Human-readable report name, e.g. "Kenya EPR Surveillance" */
    reportName: string
    /** Org-unit display name from DHIS2 cascade, e.g. "Nairobi" */
    orgUnitName: string
    /** Org-unit level label, e.g. "county", "sub-county", "facility" */
    orgUnitLevel: string
    /** ISO-week label for the first period in the export, e.g. "2026-W01" */
    periodStart: string
    /** ISO-week label for the last period in the export, e.g. "2026-W22" */
    periodEnd: string
    /** Indicator display name from indicatorConfig */
    indicatorName: string
    /** ISO-date string for when the export was generated, e.g. "2026-06-04" */
    generatedOn: string
}

/**
 * Build the title block that every export embeds above the data.
 *
 * Returns these strings in order:
 *   1. Report name
 *   2. Org unit: {name} ({level})
 *   3. Period: {start} – {end}   (en-dash U+2013)
 *   4. Generated: {date}
 *
 * Note: the "Indicator: {name}" row was intentionally removed from every export.
 */
export function buildTitleLines(meta: ExportMeta): string[] {
    return [
        meta.reportName,
        `Org unit: ${meta.orgUnitName} (${meta.orgUnitLevel})`,
        `Period: ${meta.periodStart} – ${meta.periodEnd}`,
        `Generated: ${meta.generatedOn}`,
    ]
}

/**
 * Sanitise an arbitrary string so it is safe to use as a filename component.
 *
 * Rules applied in order:
 *   1. Replace characters in the set [/\\:*?"<>|] with a hyphen.
 *   2. Replace one or more whitespace characters with a single hyphen.
 *   3. Collapse two or more consecutive hyphens into one.
 *   4. Trim leading and trailing hyphens.
 *   5. Truncate to 64 characters.
 *
 * Example: sanitiseFilename('Turkana/Lodwar') → 'Turkana-Lodwar'
 * Example: sanitiseFilename('A'.repeat(70)).length → 64
 */
export function sanitiseFilename(name: string): string {
    return name
        .replace(/[/\\:*?"<>|]/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64)
}

/**
 * Compose a descriptive filename for an export artefact.
 *
 * Pattern: {sanitised-orgUnit}-{lowercased-level-spaces-to-hyphens}-EPR-{periodStart}-{shortPeriodEnd}.{ext}
 *
 * The period end is shortened by stripping the leading year prefix when it matches
 * the period start's year, to produce compact filenames:
 *   periodStart='2026-W01', periodEnd='2026-W22' → '2026-W01-W22' (not '2026-W01-2026-W22')
 *
 * Example: buildFilename(meta, 'csv') → 'Nairobi-county-EPR-2026-W01-W22.csv'
 */
export function buildFilename(meta: ExportMeta, ext: string): string {
    const ou = sanitiseFilename(meta.orgUnitName)
    const level = meta.orgUnitLevel.toLowerCase().replace(/\s+/g, '-')
    // Strip the year prefix from periodEnd when it matches periodStart's year
    // e.g. '2026-W22' → 'W22' when periodStart is also '2026-Wxx'
    const startYear = meta.periodStart.slice(0, 4)
    const shortEnd = meta.periodEnd.startsWith(`${startYear}-`)
        ? meta.periodEnd.slice(startYear.length + 1)
        : meta.periodEnd
    return `${ou}-${level}-EPR-${meta.periodStart}-${shortEnd}.${ext}`
}

/**
 * Trigger a browser file download for the given Blob (MDN anchor-click pattern).
 *
 * Creates an object URL, appends a hidden <a> to document.body, triggers a click,
 * removes the anchor, and revokes the object URL.
 *
 * The document.body.appendChild + removeChild pair is required — Firefox silently
 * ignores clicks on anchors that are not attached to the document.
 */
export function triggerDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}
