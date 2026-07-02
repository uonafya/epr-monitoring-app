import React, { useState } from 'react'
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom'
import { CircularLoader } from '@dhis2/ui'
import { CountyDashboard } from './components/CountyDashboard'
import { FacilityView } from './components/FacilityView'
import { Abbreviations } from './components/Abbreviations'
import { Settings } from './components/Settings'
import { Sidebar } from './components/Sidebar'
import { SubcountyView } from './components/SubcountyView'
import { useOrgUnitCascade } from './hooks/useOrgUnitCascade'
import { useAppConfig, AppConfigProvider, DEFAULT_CONFIG } from './hooks/useAppConfig'
import { UserPermissionsProvider, useUserPermissions } from './hooks/useUserPermissions'
import { useUrlState } from './hooks/useUrlState'
import { HEADER_HEIGHT, SIDEBAR_EXPANDED } from './constants/layout'
import { PageHeaderProvider, PageHeader } from './components/PageHeader'

// The App Platform scaffold's index.tsx wraps <App> in <Provider config={dhis2Config}>
// where dhis2Config is auto-detected from the DHIS2 host context (baseUrl, apiVersion).
// We do NOT hand-roll Provider config here — the scaffold entry point handles it.
//
// The outer App() function is a thin BrowserRouter wrapper.
// All stateful logic lives in the AppShell inner component, which is rendered INSIDE
// <BrowserRouter>. This is required so that useUrlState can call useSearchParams (which
// requires a Router context). If state were lifted to App() directly — the parent of
// BrowserRouter — useSearchParams would throw "useSearchParams() may be used only in
// the context of a <Router> component."
//
// displayYear and cascade state are lifted to AppShell level so all three routes share
// the same county selection, year selection, and subcounty/facility lists — avoiding
// prop-drilling divergence and duplicate API calls.
//
// useAppConfig() reads the DHIS2 dataStore namespace on mount. resolvedConfig falls back
// to DEFAULT_CONFIG while loading (or on first-run) so analytics hooks always receive a
// valid AppConfig — never null.
//
// The app renders below the DHIS2 host header (HEADER_HEIGHT tall). The Sidebar is
// position:fixed; because a fixed element occupies zero flow width, <main> must offset
// itself by the live sidebar width via marginLeft. The Sidebar reports its current
// content offset through onLayoutChange: the sidebar width on desktop or 0 on mobile (drawer).

/** Inner shell component — rendered inside BrowserRouter so useSearchParams is in scope. */
function AppShell() {
    const [displayYear, setDisplayYear] = useState(new Date().getFullYear())
    // Seed with the expanded desktop width so the first paint is correct on desktop;
    // the Sidebar's onLayoutChange effect immediately corrects this for collapsed/mobile.
    const [contentOffset, setContentOffset] = useState(SIDEBAR_EXPANDED)

    // UserPermissionsProvider (in App()) ensures one shared context instance for both.
    const { canAccessSettings, loading: permissionsLoading } = useUserPermissions()

    // Fall back to DEFAULT_CONFIG immediately on first load or first-run so views are
    // never blocked waiting for the dataStore read.
    const appConfig = useAppConfig()
    const resolvedConfig = appConfig.config ?? DEFAULT_CONFIG

    const cascade = useOrgUnitCascade(resolvedConfig.kenyaNationalOu)

    // Sync cascade + year state with the URL search params (replaceState — no push, no back-button pollution).
    useUrlState({ cascade, displayYear, setDisplayYear })

    return (
        <PageHeaderProvider>
            {/* App-wide: hide the status icon (warning/error/info triangle) in every
                @dhis2/ui NoticeBox. The icon container carries the stable data-test
                "…-noticebox-icon"; box colour/styling is unaffected. */}
            <style>{`[data-test$="-noticebox-icon"] { display: none; }`}</style>
            <div
                style={{
                    display: 'flex',
                    height: `calc(100vh - ${HEADER_HEIGHT}px)`,
                }}
            >
                <Sidebar onLayoutChange={setContentOffset} />
                <main
                    style={{
                        flex: 1,
                        overflowY: 'auto',
                        marginLeft: contentOffset,
                        transition: 'margin-left 0.2s ease',
                    }}
                >
                    <PageHeader />
                    <Routes>
                    <Route
                        path="/"
                        element={
                            <CountyDashboard
                                displayYear={displayYear}
                                setDisplayYear={setDisplayYear}
                                cascade={cascade}
                                indicatorConfig={resolvedConfig}
                            />
                        }
                    />
                    <Route
                        path="/subcounty"
                        element={
                            <SubcountyView
                                displayYear={displayYear}
                                setDisplayYear={setDisplayYear}
                                cascade={cascade}
                                indicatorConfig={resolvedConfig}
                            />
                        }
                    />
                    <Route
                        path="/facility"
                        element={
                            <FacilityView
                                displayYear={displayYear}
                                setDisplayYear={setDisplayYear}
                                cascade={cascade}
                                indicatorConfig={resolvedConfig}
                            />
                        }
                    />
                    <Route
                        path="/abbreviations"
                        element={<Abbreviations />}
                    />
                    <Route
                        path="/settings"
                        element={
                            // While authorities are still hydrating, render a neutral loader —
                            // do NOT redirect. Conflating "not yet decided" with "denied" would
                            // bounce an authorized admin off /settings on a deep-link/refresh.
                            // Fail-closed is preserved: Settings only renders once loading is
                            // false AND access is granted.
                            permissionsLoading
                                ? <CircularLoader />
                                : canAccessSettings
                                    ? <Settings />
                                    : <Navigate to="/" replace />
                        }
                    />
                    </Routes>
                </main>
            </div>
        </PageHeaderProvider>
    )
}

export default function App() {
    // AppConfigProvider wraps the entire shell so AppShell and the /settings route share
    // ONE useAppConfig instance. A save+refetch in Settings updates the single shared config;
    // resolvedConfig re-renders and analytics hooks re-fire with the new UIDs without a page reload.
    //
    // UserPermissionsProvider wraps AppShell inside AppConfigProvider so both the /settings
    // route guard and the Sidebar share ONE useCurrentUserInfo() call and ONE canAccessSettings value.
    // Provider nesting: BrowserRouter > AppConfigProvider > UserPermissionsProvider > AppShell.
    return (
        <BrowserRouter>
            <AppConfigProvider>
                <UserPermissionsProvider>
                    <AppShell />
                </UserPermissionsProvider>
            </AppConfigProvider>
        </BrowserRouter>
    )
}
