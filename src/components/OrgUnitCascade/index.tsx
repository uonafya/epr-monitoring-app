import React from 'react'
import { SingleSelectField, SingleSelectOption } from '@dhis2/ui'

interface OrgUnitItem {
    id: string
    name: string
}

interface FacilityOption {
    id: string
    name: string
    // Slash-separated ancestor-id chain (…/{countyId}/{subcountyId}/{wardId}/{facilityId}).
    path: string
    parent: { id: string; name: string }
}

interface OrgUnitCascadeProps {
    counties: OrgUnitItem[]
    countiesLoading: boolean
    selectedCountyId: string | null
    setSelectedCountyId: (id: string | null) => void
    selectedSubcountyId: string | null
    setSelectedSubcountyId: (id: string | null) => void
    selectedFacilityId: string | null
    setSelectedFacilityId: (id: string | null) => void
    subcounties: OrgUnitItem[]
    subcountiesLoading: boolean
    facilities: FacilityOption[]
    facilitiesLoading: boolean
    isNationalUser: boolean
    userOuLoading: boolean
    /** When false, the Sub-county dropdown is hidden. Defaults to true. */
    showSubcounty?: boolean
    /** When false, the Facility dropdown is hidden. Defaults to true. */
    showFacility?: boolean
}

/**
 * OrgUnitCascade — three cascading org-unit dropdowns (county → sub-county → facility).
 *
 * Drill + filter: selecting a sub-county or facility filters the table views.
 * - County selection resets sub-county and facility (they belong to the previous county).
 * - Sub-county selection resets facility and narrows the facility option list to that
 *   sub-county's descendants (matched via the facility `path`, because a facility's direct
 *   LEVEL-4 parent is a ward, not the LEVEL-3 sub-county).
 * - Sub-county and facility are enabled once a county is selected.
 * All three fields are clearable so the user can step back up the hierarchy.
 */
export function OrgUnitCascade({
    counties,
    countiesLoading,
    selectedCountyId,
    setSelectedCountyId,
    selectedSubcountyId,
    setSelectedSubcountyId,
    selectedFacilityId,
    setSelectedFacilityId,
    subcounties,
    subcountiesLoading,
    facilities,
    facilitiesLoading,
    showSubcounty = true,
    showFacility = true,
}: OrgUnitCascadeProps) {
    // Narrow facility options to the selected sub-county's descendants via path.
    // path format is "/id1/id2/.../facilityId"; the sub-county id sits between slashes.
    const facilityOptions = selectedSubcountyId
        ? facilities.filter(f => f.path.includes(`/${selectedSubcountyId}/`))
        : facilities

    // Guard the `selected` prop against values that aren't (yet) in the options list.
    // DHIS2's SingleSelect throws "There is no option with the value: X" — crashing the
    // whole view via the error boundary — when `selected` references a missing option.
    // This happens while options are still loading (e.g. deep-link/copy-link state
    // restore) or when a selected facility falls outside the current sub-county filter.
    // Falling back to '' keeps the field empty until its matching option arrives.
    const countySelected = counties.some(c => c.id === selectedCountyId) ? selectedCountyId! : ''
    const subcountySelected = subcounties.some(sc => sc.id === selectedSubcountyId) ? selectedSubcountyId! : ''
    const facilitySelected = facilityOptions.some(f => f.id === selectedFacilityId) ? selectedFacilityId! : ''

    return (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <SingleSelectField
                label="County"
                selected={countySelected}
                onChange={({ selected }: { selected: string }) => {
                    setSelectedCountyId(selected || null)
                    // Reset children — they belong to the previous county.
                    setSelectedSubcountyId(null)
                    setSelectedFacilityId(null)
                }}
                loading={countiesLoading}
                clearable
                filterable
                placeholder="Select county"
            >
                {counties.map(c => (
                    <SingleSelectOption key={c.id} value={c.id} label={c.name} />
                ))}
            </SingleSelectField>

            {showSubcounty && (
                <SingleSelectField
                    label="Sub-county"
                    selected={subcountySelected}
                    onChange={({ selected }: { selected: string }) => {
                        setSelectedSubcountyId(selected || null)
                        // Reset facility — the selected facility may not belong to this sub-county.
                        setSelectedFacilityId(null)
                    }}
                    disabled={!selectedCountyId}
                    loading={subcountiesLoading}
                    clearable
                    filterable
                    placeholder={selectedCountyId ? 'All sub-counties' : 'Select a county first'}
                >
                    {subcounties.map(sc => (
                        <SingleSelectOption key={sc.id} value={sc.id} label={sc.name} />
                    ))}
                </SingleSelectField>
            )}

            {showFacility && (
                <SingleSelectField
                    label="Facility"
                    selected={facilitySelected}
                    onChange={({ selected }: { selected: string }) =>
                        setSelectedFacilityId(selected || null)
                    }
                    disabled={!selectedCountyId}
                    loading={facilitiesLoading}
                    clearable
                    filterable
                    placeholder={selectedCountyId ? 'All facilities' : 'Select a county first'}
                >
                    {facilityOptions.map(f => (
                        <SingleSelectOption key={f.id} value={f.id} label={f.name} />
                    ))}
                </SingleSelectField>
            )}
        </div>
    )
}
