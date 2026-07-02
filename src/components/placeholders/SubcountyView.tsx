import { NoticeBox } from '@dhis2/ui'
import React from 'react'
import { useOrgUnitCascade } from '../../hooks/useOrgUnitCascade'

interface SubcountyViewProps {
    displayYear: number
    setDisplayYear: (y: number) => void
    cascade: ReturnType<typeof useOrgUnitCascade>
}

// Props accepted but not yet consumed — will be wired in Plan 02-03
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function SubcountyView(_props: SubcountyViewProps) {
    return (
        <NoticeBox title="Sub-county view — coming in Phase 2">
            This view is not yet available.
        </NoticeBox>
    )
}
