import React from 'react'
import { act } from 'react-dom/test-utils'
import { createRoot } from 'react-dom/client'
import { UserPermissionsProvider, useUserPermissions } from './useUserPermissions'

// useCurrentUserInfo is the sole data source for the hook. Mock it so we can
// drive every authority scenario without a live DHIS2 Provider.
const mockUseCurrentUserInfo = jest.fn()
jest.mock('@dhis2/app-runtime', () => ({
    useCurrentUserInfo: () => mockUseCurrentUserInfo(),
}))

// Probe component: surfaces the hook result into a captured ref for assertions.
function renderHookResult(): { canAccessSettings: boolean; loading: boolean } {
    let captured: { canAccessSettings: boolean; loading: boolean } = {
        canAccessSettings: false,
        loading: false,
    }
    function Probe() {
        captured = useUserPermissions()
        return null
    }
    const container = document.createElement('div')
    let root: ReturnType<typeof createRoot>
    act(() => {
        root = createRoot(container)
        root.render(
            <UserPermissionsProvider>
                <Probe />
            </UserPermissionsProvider>
        )
    })
    act(() => root.unmount())
    return captured
}

it('fails closed while user is undefined (loading): canAccessSettings=false, loading=true (D-04)', () => {
    mockUseCurrentUserInfo.mockReturnValue(undefined)
    const result = renderHookResult()
    expect(result.loading).toBe(true)
    expect(result.canAccessSettings).toBe(false)
})

it('grants access to a superuser with ALL authority (D-02)', () => {
    mockUseCurrentUserInfo.mockReturnValue({ authorities: ['ALL'] })
    const result = renderHookResult()
    expect(result.loading).toBe(false)
    expect(result.canAccessSettings).toBe(true)
})

it('grants access to a user with EPR_MONITORING_ADMIN authority (D-01)', () => {
    mockUseCurrentUserInfo.mockReturnValue({
        authorities: ['F_SOMETHING', 'EPR_MONITORING_ADMIN'],
    })
    const result = renderHookResult()
    expect(result.canAccessSettings).toBe(true)
})

it('denies a user with neither ALL nor EPR_MONITORING_ADMIN', () => {
    mockUseCurrentUserInfo.mockReturnValue({ authorities: ['F_VIEW_ONLY'] })
    const result = renderHookResult()
    expect(result.loading).toBe(false)
    expect(result.canAccessSettings).toBe(false)
})

it('denies a user whose authorities array is empty', () => {
    mockUseCurrentUserInfo.mockReturnValue({ authorities: [] })
    const result = renderHookResult()
    expect(result.canAccessSettings).toBe(false)
})

it('throws when useUserPermissions is called outside a UserPermissionsProvider', () => {
    // Suppress React's error-boundary console noise for the expected throw.
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    function Orphan() {
        useUserPermissions()
        return null
    }
    expect(() => {
        const container = document.createElement('div')
        act(() => {
            createRoot(container).render(<Orphan />)
        })
    }).toThrow('useUserPermissions must be used within a UserPermissionsProvider')
    spy.mockRestore()
})
