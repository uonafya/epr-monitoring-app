import React, { useState, useCallback } from 'react'
import { Button } from '@dhis2/ui'
import { IconLink24, IconCheckmark16 } from '@dhis2/ui-icons'

// UX-02: Copy-link affordance — placed as the last item in the S.filterInner flex row
// on County, Sub-county, and Facility views. Reads window.location.href (which contains
// the URL params that useUrlState wrote) and copies it to the clipboard.
//
// Security: T-03-04-03 — window.location.href contains only the app's own URL + OU IDs +
// year (all already visible to the user in the address bar). No PII or secrets in the URL.
// Clipboard write requires user gesture (onClick) — not passive exfiltration.
//
// Failure fallback: if navigator.clipboard is unavailable (non-HTTPS or unsupported browser),
// the error is silently caught. Per UI-SPEC: no error NoticeBox for this minor affordance.

// TOKENS — same palette as all other components (CountyDashboard / Abbreviations).
const TOKENS = {
    canvas: '#f3f5f7',
    surface: '#ffffff',
    border: '#e8edf2',
    text: '#212934',
    textMuted: '#4a5768',
}

// TOKENS is declared for consistency with the codebase pattern and potential future
// extension. The button itself inherits @dhis2/ui Button styles.
void TOKENS

export function CopyLinkButton() {
    const [copied, setCopied] = useState(false)

    const handleCopy = useCallback(async () => {
        const url = window.location.href
        try {
            await navigator.clipboard.writeText(url)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        } catch {
            // Fallback: silently drop — per UI-SPEC §Failure fallback, no error NoticeBox
            // for this minor affordance. navigator.clipboard may be unavailable in non-HTTPS
            // contexts. The user can still copy the URL from the address bar manually.
        }
    }, [])

    return (
        <Button
            secondary
            small
            onClick={handleCopy}
            aria-label="Copy a link to this view"
        >
            {/* Icon + label in a flex row — gap 8px (sm token per UI-SPEC spacing scale) */}
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {copied ? <IconCheckmark16 /> : <IconLink24 />}
                {/* Reserve fixed min-width so button does not resize on label swap (UI-SPEC §Copy-link interaction) */}
                <span style={{ minWidth: 52 }}>
                    {copied ? 'Copied' : 'Copy link'}
                </span>
            </span>
        </Button>
    )
}
