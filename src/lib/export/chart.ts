/**
 * Chart PNG serialiser — SVG → canvas → PNG at 2× scale.
 *
 * Pure module: no side effects at module level.
 * Dependency-free: uses only native browser APIs (XMLSerializer, HTMLCanvasElement).
 *
 * Contract:
 *   - Returns a PNG data URL on success (string beginning with 'data:image/png;base64,...')
 *   - Returns null if the container ref is unset, no SVG is found, or the SVG has
 *     zero dimensions (hidden/loading element).
 *   - The export button in the consuming view MUST be disabled while this returns null.
 */

import type React from 'react'

/**
 * Rasterise the Recharts SVG inside a container div to a PNG data URL.
 *
 * Steps:
 *   1. Locate the <svg> element via the container ref.
 *   2. Guard: return null if container is missing, SVG is missing, or dimensions are 0×0.
 *   3. Clone the SVG to avoid mutating the live DOM; set xmlns and explicit dimensions.
 *   4. Serialise via XMLSerializer → Blob → object URL.
 *   5. Draw onto an off-screen <canvas> at `scale`× dimensions.
 *   6. Resolve with canvas.toDataURL('image/png').
 *   7. Revoke the object URL in both success and error paths.
 *
 * Recharts uses inline styles, so serialised SVG captures full chart appearance without
 * needing external CSS.
 *
 * @param containerRef  React ref attached to the wrapper <div> containing the Recharts SVG
 * @param scale         Output scale factor (default 2 — print-sharp at 2× pixel density)
 * @returns             Promise resolving to PNG data URL, or null if export is not possible
 */
export async function captureChartPng(
    containerRef: React.RefObject<HTMLDivElement>,
    scale = 2
): Promise<string | null> {
    const container = containerRef.current
    if (!container) return null

    // Recharts renders MULTIPLE <svg class="recharts-surface"> elements: the main chart
    // surface AND a small (~14×14) icon for every <Legend> series. querySelector('svg')
    // would grab the first one in DOM order — often a legend icon — and export just that
    // tiny marker. Pick the largest SVG by rendered area so we always capture the chart.
    const svgs = Array.from(container.querySelectorAll('svg'))
    if (svgs.length === 0) return null

    let svg: SVGSVGElement | null = null
    let width = 0
    let height = 0
    let maxArea = 0
    for (const candidate of svgs) {
        const rect = candidate.getBoundingClientRect()
        const area = rect.width * rect.height
        if (area > maxArea) {
            maxArea = area
            svg = candidate
            width = rect.width
            height = rect.height
        }
    }

    // Guard: getBoundingClientRect returns 0×0 on hidden/loading elements.
    if (svg === null || width === 0 || height === 0) return null

    // Clone the SVG to avoid mutating the live DOM
    const cloned = svg.cloneNode(true) as SVGElement
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    cloned.setAttribute('width', String(width))
    cloned.setAttribute('height', String(height))

    const svgString = new XMLSerializer().serializeToString(cloned)
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)

    return new Promise<string | null>((resolve) => {
        const img = new Image()

        img.onload = () => {
            const canvas = document.createElement('canvas')
            canvas.width = width * scale
            canvas.height = height * scale
            const ctx = canvas.getContext('2d')!
            ctx.scale(scale, scale)
            ctx.drawImage(img, 0, 0)
            URL.revokeObjectURL(url)
            resolve(canvas.toDataURL('image/png'))
        }

        img.onerror = () => {
            URL.revokeObjectURL(url)
            resolve(null)
        }

        // Set src LAST — triggers the load; setting before attaching onload/onerror
        // can cause the event to fire before the handlers are registered.
        img.src = url
    })
}
