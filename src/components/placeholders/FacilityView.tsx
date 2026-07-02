import { NoticeBox } from '@dhis2/ui'
import React from 'react'
import { useOrgUnitCascade } from '../../hooks/useOrgUnitCascade'

interface FacilityViewProps {
    displayYear: number
    setDisplayYear: (y: number) => void
    cascade: ReturnType<typeof useOrgUnitCascade>
}

// Props accepted but not yet consumed — will be wired in Plan 02-04
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function FacilityView(_props: FacilityViewProps) {
    return (
        <NoticeBox title="Facility view — coming in Phase 2">
            This view is not yet available.
        </NoticeBox>
    )
}
