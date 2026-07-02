import React from 'react'
import { act } from 'react-dom/test-utils'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { Sidebar } from './index'

// Phase 5: Sidebar now calls useUserPermissions() to decide whether the
// Settings nav item is shown. Mock the hook so these layout-focused tests run
// without a DHIS2 DataProvider, and so individual tests can vary the authority.
const mockUseUserPermissions = jest.fn()
jest.mock('../../hooks/useUserPermissions', () => ({
    useUserPermissions: () => mockUseUserPermissions(),
}))

beforeEach(() => {
    // Default: authorized — Settings visible (matches pre-Phase-5 behavior).
    mockUseUserPermissions.mockReturnValue({
        canAccessSettings: true,
        loading: false,
    })
})

// Helper: set the JSDOM viewport width and dispatch a resize so the Sidebar's
// resize listener recomputes isMobile.
function setViewportWidth(width: number) {
    Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: width,
    })
}

const ORIGINAL_WIDTH = window.innerWidth

afterEach(() => {
    setViewportWidth(ORIGINAL_WIDTH)
})

it('renders five nav links with correct hrefs (desktop, expanded)', () => {
    setViewportWidth(1200)
    const container = document.createElement('div')
    document.body.appendChild(container)

    let root: ReturnType<typeof createRoot>
    act(() => {
        root = createRoot(container)
        root.render(
            <MemoryRouter initialEntries={['/']}>
                <Sidebar />
            </MemoryRouter>
        )
    })

    const anchors = Array.from(container.querySelectorAll('a'))
    const hrefs = anchors.map((a) => a.getAttribute('href'))
    const texts = anchors.map((a) => a.textContent?.trim())

    expect(hrefs).toContain('/')
    expect(hrefs).toContain('/subcounty')
    expect(hrefs).toContain('/facility')
    expect(hrefs).toContain('/abbreviations')
    expect(hrefs).toContain('/settings')

    expect(texts).toContain('Dashboard')
    expect(texts).toContain('Sub-county')
    expect(texts).toContain('Facility')
    expect(texts).toContain('Abbreviations')
    expect(texts).toContain('Settings')

    // WR-05: exercise effect cleanup (removeEventListener) so the resize
    // subscription does not leak across tests in the same JSDOM environment.
    act(() => root.unmount())
    document.body.removeChild(container)
})

it('hides the Settings nav item when canAccessSettings is false (D-06)', () => {
    // Unauthorized user: useUserPermissions reports no Settings access.
    mockUseUserPermissions.mockReturnValue({
        canAccessSettings: false,
        loading: false,
    })
    setViewportWidth(1200)
    const container = document.createElement('div')
    document.body.appendChild(container)

    let root: ReturnType<typeof createRoot>
    act(() => {
        root = createRoot(container)
        root.render(
            <MemoryRouter initialEntries={['/']}>
                <Sidebar />
            </MemoryRouter>
        )
    })

    const hrefs = Array.from(container.querySelectorAll('a')).map((a) =>
        a.getAttribute('href')
    )

    // Settings is filtered out; the other four nav items remain visible.
    expect(hrefs).not.toContain('/settings')
    expect(hrefs).toContain('/')
    expect(hrefs).toContain('/subcounty')
    expect(hrefs).toContain('/facility')
    expect(hrefs).toContain('/abbreviations')

    act(() => root.unmount())
    document.body.removeChild(container)
})

it('reports the expanded desktop width through onLayoutChange (CR-01)', () => {
    setViewportWidth(1200)
    const container = document.createElement('div')
    document.body.appendChild(container)

    const offsets: number[] = []
    let root: ReturnType<typeof createRoot>
    act(() => {
        root = createRoot(container)
        root.render(
            <MemoryRouter initialEntries={['/']}>
                <Sidebar onLayoutChange={(o) => offsets.push(o)} />
            </MemoryRouter>
        )
    })

    // Desktop default is expanded -> main content must be offset by 220px.
    expect(offsets[offsets.length - 1]).toBe(220)

    act(() => root.unmount())
    document.body.removeChild(container)
})

it('renders the hamburger and reports zero offset on mobile (WR-05/CR-01)', () => {
    setViewportWidth(480)
    const container = document.createElement('div')
    document.body.appendChild(container)

    const offsets: number[] = []
    let root: ReturnType<typeof createRoot>
    act(() => {
        root = createRoot(container)
        root.render(
            <MemoryRouter initialEntries={['/']}>
                <Sidebar onLayoutChange={(o) => offsets.push(o)} />
            </MemoryRouter>
        )
    })

    // The mobile drawer overlays content, so main must NOT be offset.
    expect(offsets[offsets.length - 1]).toBe(0)

    // Hamburger button (opens the drawer) is present and labelled.
    const hamburger = container.querySelector(
        'button[aria-label="Open navigation"]'
    )
    expect(hamburger).not.toBeNull()

    // Nav labels still render on mobile (drawer content).
    const texts = Array.from(container.querySelectorAll('a')).map((a) =>
        a.textContent?.trim()
    )
    expect(texts).toContain('Dashboard')
    expect(texts).toContain('Abbreviations')

    act(() => root.unmount())
    document.body.removeChild(container)
})
