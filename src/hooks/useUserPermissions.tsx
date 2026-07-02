import { useCurrentUserInfo } from '@dhis2/app-runtime'
import React, { createContext, useContext } from 'react'

interface UserPermissions {
    /** true when the current user may see and use the Settings page */
    canAccessSettings: boolean
    /** true while the user data has not yet been delivered by the DHIS2 Provider */
    loading: boolean
}

// A single source of truth: UserPermissionsProvider instantiates the authority
// check once and shares it with every consumer (route guard in App.tsx and the
// Sidebar nav filter). This prevents multiple useCurrentUserInfo() calls and
// ensures authority-string logic lives in exactly one place.
const UserPermissionsContext = createContext<UserPermissions | null>(null)

export function UserPermissionsProvider({ children }: { children: React.ReactNode }) {
    // useCurrentUserInfo returns CurrentUser | undefined.
    // undefined = user data not yet available (Provider not ready or still hydrating).
    const user = useCurrentUserInfo()

    // CurrentUser.authorities: string[] — flat union of all user-role authorities.
    const authorities: string[] = user?.authorities ?? []

    // Default to false while user === undefined. DHIS2 Platform Provider blocks render
    // until user data is ready so undefined is transient — but correctness-by-default
    // means unauthorized users never receive a momentary true before authorities are loaded.
    const loading = user === undefined

    // Users whose authorities include 'ALL' are DHIS2 superusers and always receive access.
    // Users with the 'EPR_MONITORING_ADMIN' custom authority receive access.
    // This authority is registered with DHIS2 via customAuthorities in d2.config.js
    // so admins can assign it to user roles in the DHIS2 admin UI.
    const canAccessSettings =
        !loading &&
        (authorities.includes('ALL') || authorities.includes('EPR_MONITORING_ADMIN'))

    return (
        <UserPermissionsContext.Provider value={{ canAccessSettings, loading }}>
            {children}
        </UserPermissionsContext.Provider>
    )
}

export function useUserPermissions(): UserPermissions {
    const ctx = useContext(UserPermissionsContext)
    if (!ctx) {
        throw new Error('useUserPermissions must be used within a UserPermissionsProvider')
    }
    return ctx
}
