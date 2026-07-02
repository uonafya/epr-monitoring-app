import { useCurrentUserInfo, useDataQuery } from '@dhis2/app-runtime'
import { useState, useEffect } from 'react'

interface OrgUnitItem {
    id: string
    name: string
}

interface OrgUnitWithLevel {
    id: string
    name: string
    level: number
    ancestors: Array<{ id: string; name: string; level: number }>
}

interface FacilityItem {
    id: string
    name: string
    // path is the slash-separated ancestor-id chain (…/{countyId}/{subcountyId}/{wardId}/{facilityId}).
    // A facility's LEVEL-4 parent is its ward, NOT the LEVEL-3 sub-county — so sub-county
    // membership must be tested against `path`, which contains the sub-county id.
    path: string
    parent: { id: string; name: string }
}

const OU_QUERY = {
    units: {
        resource: 'organisationUnits',
        params: ({ parentId }: { parentId: string }) => ({
            filter: `parent.id:eq:${parentId}`,
            fields: 'id,name',
            paging: false,
        }),
    },
}

const USER_OU_QUERY = {
    ou: {
        resource: 'organisationUnits',
        id: ({ id }: { id: string }) => id,
        params: { fields: 'id,name,level,ancestors[id,name,level]' },
    },
}

// Fetch subcounties (LEVEL-3): path-scoped descendants at level 3.
// Using path:like + level:eq guarantees the OU list matches the analytics LEVEL-3 dimension.
// The old single-string filter (parent.id:eq:${countyId}) only returned direct children,
// silently dropping sub-counties in counties whose direct children are not all at level 3.
const SUBCOUNTY_LIST_QUERY = {
    subcounties: {
        resource: 'organisationUnits',
        params: ({ countyId }: { countyId: string }) => ({
            filter: [`path:like:${countyId}`, 'level:eq:3'],
            fields: 'id,name',
            paging: false,
        }),
    },
}

const FACILITY_LIST_QUERY = {
    facilities: {
        resource: 'organisationUnits',
        params: ({ countyId }: { countyId: string }) => ({
            filter: [`path:like:${countyId}`, 'level:eq:5'],
            fields: 'id,name,path,parent[id,name]',
            paging: false,
        }),
    },
}

interface OrgUnitCascadeResult {
    counties: OrgUnitItem[]
    countiesLoading: boolean
    selectedCountyId: string | null
    setSelectedCountyId: (id: string | null) => void
    selectedSubcountyId: string | null
    setSelectedSubcountyId: (id: string | null) => void
    selectedFacilityId: string | null
    setSelectedFacilityId: (id: string | null) => void
    isNationalUser: boolean
    userOuLoading: boolean
    subcounties: OrgUnitItem[]
    subcountiesLoading: boolean
    facilities: FacilityItem[]
    facilitiesLoading: boolean
}

export function useOrgUnitCascade(nationalOuId: string): OrgUnitCascadeResult {
    const user = useCurrentUserInfo()
    const userOuQuery = useDataQuery(USER_OU_QUERY, { lazy: true })
    // Counties loaded eagerly — they change rarely and are needed on every render.
    const countiesQuery = useDataQuery(OU_QUERY, {
        lazy: false,
        variables: { parentId: nationalOuId },
    })

    // Subcounties and facilities are loaded lazily when selectedCountyId changes
    const subcountiesQuery = useDataQuery(SUBCOUNTY_LIST_QUERY, { lazy: true })
    const facilitiesQuery = useDataQuery(FACILITY_LIST_QUERY, { lazy: true })

    const [selectedCountyId, setSelectedCountyId] = useState<string | null>(null)
    const [selectedSubcountyId, setSelectedSubcountyId] = useState<string | null>(null)
    const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null)

    // On load, preselect the user's assigned OU down to their county level.
    useEffect(() => {
        const firstOuId = (user as { organisationUnits?: Array<{ id: string }> })
            .organisationUnits?.[0]?.id
        if (firstOuId) {
            userOuQuery.refetch({ id: firstOuId })
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [(user as { organisationUnits?: Array<{ id: string }> }).organisationUnits])

    // Resolve preselection once the OU data arrives.
    useEffect(() => {
        if (!userOuQuery.data) return

        // Double-cast through unknown to safely narrow the JsonMap type (fixes TS2352)
        const ouData = (userOuQuery.data as unknown as { ou: OrgUnitWithLevel }).ou
        if (!ouData) return

        const level = ouData.level
        if (level === 2) {
            // User is directly at county level — preselect their county
            setSelectedCountyId(ouData.id)
        } else if (level > 2) {
            // User is at sub-county or facility — walk ancestors to find county (level 2)
            const countyAncestor = ouData.ancestors?.find(a => a.level === 2)
            if (countyAncestor) {
                setSelectedCountyId(countyAncestor.id)
            }
        }
        // level === 1 is national — no preselection.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userOuQuery.data])

    // Fetch subcounties and facilities lazily when selectedCountyId changes
    useEffect(() => {
        if (!selectedCountyId) return  // Guard: never fire with no county selected
        subcountiesQuery.refetch({ countyId: selectedCountyId })
        facilitiesQuery.refetch({ countyId: selectedCountyId })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedCountyId])

    // isNationalUser when no county is selected AND the user OU query has completed.
    const isNationalUser =
        selectedCountyId === null &&
        !userOuQuery.loading &&
        userOuQuery.data !== null

    const countiesData = countiesQuery.data as {
        units?: { organisationUnits?: OrgUnitItem[] }
    } | undefined

    const subcountiesData = subcountiesQuery.data as {
        subcounties?: { organisationUnits?: OrgUnitItem[] }
    } | undefined

    const facilitiesData = facilitiesQuery.data as {
        facilities?: { organisationUnits?: FacilityItem[] }
    } | undefined

    return {
        counties: countiesData?.units?.organisationUnits ?? [],
        countiesLoading: countiesQuery.loading as boolean,
        selectedCountyId,
        setSelectedCountyId,
        selectedSubcountyId,
        setSelectedSubcountyId,
        selectedFacilityId,
        setSelectedFacilityId,
        isNationalUser,
        userOuLoading: userOuQuery.loading as boolean,
        subcounties: subcountiesData?.subcounties?.organisationUnits ?? [],
        subcountiesLoading: subcountiesQuery.loading as boolean,
        facilities: facilitiesData?.facilities?.organisationUnits ?? [],
        facilitiesLoading: facilitiesQuery.loading as boolean,
    }
}
