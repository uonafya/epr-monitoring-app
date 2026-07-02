import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

// URL state sync hook.
// Reads county/subcounty/facility/year from search params on mount and hydrates
// cascade + displayYear state. On every selection change, writes the current state
// back to the URL silently (replaceState — no history push, no back-button pollution).
// Must be called inside a component rendered inside a BrowserRouter (uses useSearchParams
// from react-router-dom).

export interface UrlStateParams {
    cascade: {
        selectedCountyId: string | null
        selectedSubcountyId: string | null
        selectedFacilityId: string | null
        setSelectedCountyId: (id: string | null) => void
        setSelectedSubcountyId: (id: string | null) => void
        setSelectedFacilityId: (id: string | null) => void
    }
    displayYear: number
    setDisplayYear: (y: number) => void
}

export function useUrlState(params: UrlStateParams): void {
    const { cascade, displayYear, setDisplayYear } = params
    const [searchParams, setSearchParams] = useSearchParams()

    // Gate the write effect until the mount/hydrate effect has run. Without this,
    // on first mount the write effect fires while cascade.selected* are still null and
    // strips county/subcounty/facility params from a shared deep link before hydration
    // re-adds them — a momentary loss of OU params that depends entirely on effect ordering.
    const hydrated = useRef(false)

    // Mount effect: read URL params once on mount and hydrate cascade + year state.
    useEffect(() => {
        const county = searchParams.get('county')
        const subcounty = searchParams.get('subcounty')
        const facility = searchParams.get('facility')
        const yearStr = searchParams.get('year')
        // Require an exact 4-digit shape and clamp to a sane window before applying.
        // parseInt alone accepts '-5', '0', '99999', and '2026abc' (→2026), which flow into
        // setDisplayYear and produce nonsensical DHIS2 period IDs and a blank dashboard.
        const year = yearStr && /^\d{4}$/.test(yearStr) ? parseInt(yearStr, 10) : NaN
        const CURRENT_YEAR = new Date().getFullYear()

        // Only restore a deeper selection when its parent is also present — a
        // crafted/partial link (?facility=… with no county) cannot produce an orphan
        // selection the cascade can never resolve.
        if (county) cascade.setSelectedCountyId(county)
        if (county && subcounty) cascade.setSelectedSubcountyId(subcounty)
        if (county && subcounty && facility) cascade.setSelectedFacilityId(facility)
        // Guard NaN and bound year to [2000, currentYear+1] before applying.
        if (!isNaN(year) && year >= 2000 && year <= CURRENT_YEAR + 1) setDisplayYear(year)
        // Mark hydration complete so the write effect may run.
        hydrated.current = true
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Write effect: whenever cascade selections or year changes, update the URL.
    // Uses replace: true so the browser history stack is not polluted (no back-button
    // spam when the user changes county/year).
    // Params are only set when non-null: absent county → no county param in URL.
    // year is always set (even when no org unit is selected).
    useEffect(() => {
        // Do not write until hydration has run, otherwise we strip shared-link OU
        // params before the hydrate effect restores them.
        if (!hydrated.current) return
        const urlParams: Record<string, string> = {}
        if (cascade.selectedCountyId) urlParams.county = cascade.selectedCountyId
        if (cascade.selectedSubcountyId) urlParams.subcounty = cascade.selectedSubcountyId
        if (cascade.selectedFacilityId) urlParams.facility = cascade.selectedFacilityId
        urlParams.year = String(displayYear)
        setSearchParams(urlParams, { replace: true })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cascade.selectedCountyId, cascade.selectedSubcountyId, cascade.selectedFacilityId, displayYear])
}
