import React, { useState, useEffect } from 'react'
import { NavLink, Link } from 'react-router-dom'
import {
    IconVisualizationColumn24,
    IconTable24,
    IconList24,
    IconQuestion24,
    IconSettings24,
} from '@dhis2/ui-icons'
import logoText from '../../assets/logo-text.png'
import logoIcon from '../../assets/logo-icon.png'
import {
    HEADER_HEIGHT,
    SIDEBAR_HEADER_HEIGHT,
    SIDEBAR_EXPANDED,
    SIDEBAR_COLLAPSED,
    BREAKPOINT_MOBILE,
} from '../../constants/layout'
import { useUserPermissions } from '../../hooks/useUserPermissions'

// Sidebar-specific dark tokens (dark navy, muted light for inactive items, light blue accent bar on dark background).
const TOKENS = {
    sidebarBg: '#1a2332',         // dark navy — legacy skin5 dark sidebar
    sidebarBorder: '#2d3d54',     // slightly lighter for dividers
    surface: '#ffffff',
    border: '#e8edf2',
    text: '#212934',
    textMuted: '#4a5768',
    accent: '#1565c0',
    sidebarText: '#c8d6e5',       // muted light for inactive sidebar items
    sidebarTextActive: '#ffffff', // active item label
    sidebarAccentBar: '#4fc3f7',  // left accent bar — light blue on dark bg
    overlay: 'rgba(0,0,0,0.5)',
}

/**
 * Nav items in sidebar order:
 * - County (/)                  — IconVisualizationColumn24 (bar chart = epidemic chart)
 * - Sub-county (/subcounty)     — IconTable24 (pivot table)
 * - Facility (/facility)        — IconList24 (facility list)
 * - Abbreviations (/abbreviations) — IconQuestion24 (glossary/help)
 */
const NAV_ITEMS = [
    { to: '/', end: true,  label: 'Dashboard',     Icon: IconVisualizationColumn24 },
    { to: '/subcounty',    label: 'Sub-county',     Icon: IconTable24              },
    { to: '/facility',     label: 'Facility',       Icon: IconList24               },
    { to: '/abbreviations',label: 'Abbreviations',  Icon: IconQuestion24           },
    { to: '/settings',     label: 'Settings',       Icon: IconSettings24           },
]

/**
 * Sidebar — vertical left navigation shell.
 *
 * Responsive strategy: a window.innerWidth + resize listener is used to switch
 * between desktop rail mode and mobile drawer mode. This avoids injecting a
 * <style> block that could conflict with DHIS2's own StyleManager. The resize
 * listener is debounced via requestAnimationFrame to avoid excessive re-renders.
 *
 * Desktop (>= 768px):
 *   - Expanded (220px): logo-text.png + label+icon nav items, toggle button collapses to rail
 *   - Collapsed (64px): logo-icon.png + icon-only items with title tooltip, toggle expands
 *
 * Mobile (< 768px):
 *   - Hidden drawer: hamburger button (fixed, below DHIS2 header) opens the sidebar
 *   - Backdrop overlay closes the drawer on click
 *   - The rail toggle inside the sidebar closes the drawer instead of collapsing
 */
export interface SidebarProps {
    onLayoutChange?: (contentOffset: number) => void
}

export function Sidebar({ onLayoutChange }: SidebarProps = {}) {
    const [collapsed, setCollapsed] = useState(false)
    const [drawerOpen, setDrawerOpen] = useState(false)
    const [isMobile, setIsMobile] = useState(
        typeof window !== 'undefined' ? window.innerWidth < BREAKPOINT_MOBILE : false
    )

    useEffect(() => {
        let rafId: number
        const handleResize = () => {
            cancelAnimationFrame(rafId)
            rafId = requestAnimationFrame(() => {
                const mobile = window.innerWidth < BREAKPOINT_MOBILE
                setIsMobile(mobile)
                // When leaving mobile, close the drawer so the desktop rail doesn't inherit a stale open-drawer state.
                if (!mobile) setDrawerOpen(false)
            })
        }
        window.addEventListener('resize', handleResize)
        return () => {
            cancelAnimationFrame(rafId)
            window.removeEventListener('resize', handleResize)
        }
    }, [])

    const sidebarWidth = collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED

    // Report live content offset so App shell can apply matching marginLeft to main.
    // Fixed sidebar contributes zero flow width; mobile drawer overlays → 0 offset.
    const contentOffset = isMobile ? 0 : sidebarWidth
    useEffect(() => {
        onLayoutChange?.(contentOffset)
    }, [contentOffset, onLayoutChange])

    // On mobile, the aside uses transform-based off-canvas; on desktop it is always visible.
    const asideStyle: React.CSSProperties = {
        position: 'fixed',
        top: HEADER_HEIGHT,
        left: 0,
        width: isMobile ? SIDEBAR_EXPANDED : sidebarWidth,
        height: `calc(100vh - ${HEADER_HEIGHT}px)`,
        background: TOKENS.sidebarBg,
        zIndex: 199,
        display: 'flex',
        flexDirection: 'column',
        overflowX: 'hidden',
        transition: 'width 0.2s ease, transform 0.2s ease',
        boxShadow: '2px 0 8px rgba(0,0,0,0.18)',
        // Mobile: translate off-screen when closed
        transform: isMobile ? (drawerOpen ? 'translateX(0)' : 'translateX(-100%)') : 'translateX(0)',
    }

    const backdropStyle: React.CSSProperties = {
        display: isMobile && drawerOpen ? 'block' : 'none',
        position: 'fixed',
        inset: 0,
        background: TOKENS.overlay,
        zIndex: 198,
    }

    const hamburgerStyle: React.CSSProperties = {
        display: isMobile ? 'flex' : 'none',
        position: 'fixed',
        top: HEADER_HEIGHT + 8,
        left: 12,
        zIndex: 200,
        alignItems: 'center',
        justifyContent: 'center',
        width: 36,
        height: 36,
        background: TOKENS.sidebarBg,
        border: 'none',
        borderRadius: 4,
        cursor: 'pointer',
        color: TOKENS.sidebarText,
        fontSize: 20,
        lineHeight: 1,
    }

    const desktopCollapsed = !isMobile && collapsed
    const headerStyle: React.CSSProperties = {
        display: 'flex',
        alignItems: 'center',
        justifyContent: desktopCollapsed ? 'center' : 'space-between',
        padding: desktopCollapsed ? '0' : '0 12px 0 16px',
        borderBottom: `1px solid ${TOKENS.sidebarBorder}`,
        height: SIDEBAR_HEADER_HEIGHT,
        boxSizing: 'border-box',
        flexShrink: 0,
    }

    const toggleBtnStyle: React.CSSProperties = {
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        color: TOKENS.sidebarText,
        fontSize: 18,
        lineHeight: 1,
        padding: 4,
        borderRadius: 4,
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
    }

    const navStyle: React.CSSProperties = {
        flex: 1,
        overflowY: 'auto',
        overflowX: 'hidden',
        paddingTop: 8,
    }

    function navLinkStyle({ isActive }: { isActive: boolean }): React.CSSProperties {
        return {
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 16px',
            textDecoration: 'none',
            fontSize: 14,
            fontWeight: 500,
            color: isActive ? TOKENS.sidebarTextActive : TOKENS.sidebarText,
            background: isActive ? 'rgba(255,255,255,0.08)' : 'transparent',
            borderLeft: isActive
                ? `3px solid ${TOKENS.sidebarAccentBar}`
                : '3px solid transparent',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            fontFamily: 'Roboto, sans-serif',
            letterSpacing: '0.01em',
            transition: 'background 0.15s ease, border-left-color 0.15s ease',
        }
    }

    // Filter out /settings for unauthorized users.
    const { canAccessSettings } = useUserPermissions()
    const visibleItems = NAV_ITEMS.filter(
        item => item.to !== '/settings' || canAccessSettings
    )

    const showExpanded = isMobile ? true : !collapsed
    const logoSrc = showExpanded ? logoText : logoIcon
    const logoMaxWidth = showExpanded ? 160 : 40
    const logoMaxHeight = 40

    function handleToggle() {
        if (isMobile) {
            setDrawerOpen(false)
        } else {
            setCollapsed((c) => !c)
        }
    }

    return (
        <>
            {/* Hamburger button — mobile only, opens the drawer */}
            <button
                aria-label="Open navigation"
                style={hamburgerStyle}
                onClick={() => setDrawerOpen(true)}
            >
                &#9776;
            </button>

            {/* Backdrop overlay — mobile only, closes the drawer on click */}
            <div
                aria-hidden="true"
                style={backdropStyle}
                onClick={() => setDrawerOpen(false)}
            />

            <aside style={asideStyle}>
                <div style={headerStyle}>
                    {showExpanded && (
                        <Link
                            to="/"
                            style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}
                            onClick={() => { if (isMobile) setDrawerOpen(false) }}
                        >
                            <img
                                src={logoSrc}
                                alt="EPR logo"
                                style={{
                                    maxHeight: logoMaxHeight,
                                    maxWidth: logoMaxWidth,
                                    objectFit: 'contain',
                                    transition: 'max-width 0.2s ease',
                                }}
                            />
                        </Link>
                    )}
                    <button
                        aria-label={
                            isMobile
                                ? 'Close navigation'
                                : collapsed
                                ? 'Expand sidebar'
                                : 'Collapse sidebar'
                        }
                        style={toggleBtnStyle}
                        onClick={handleToggle}
                        title={isMobile ? 'Close' : collapsed ? 'Expand' : 'Collapse'}
                    >
                        {/* Simple chevron/hamburger icon — inline SVG avoids extra imports */}
                        {isMobile || !collapsed ? (
                            // Chevron-left / close icon when expanded
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                <polyline points="15 18 9 12 15 6" />
                            </svg>
                        ) : (
                            // Chevron-right / open icon when collapsed
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                <polyline points="9 18 15 12 9 6" />
                            </svg>
                        )}
                    </button>
                </div>

                <nav style={navStyle} aria-label="App navigation">
                    {visibleItems.map(({ to, end, label, Icon }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={end}
                            style={navLinkStyle}
                            title={collapsed && !isMobile ? label : undefined}
                            onClick={() => {
                                // Close the mobile drawer on navigation
                                if (isMobile) setDrawerOpen(false)
                            }}
                        >
                            <Icon color="currentColor" />
                            {/* Hide label in collapsed desktop mini-rail */}
                            {(!collapsed || isMobile) && (
                                <span>{label}</span>
                            )}
                        </NavLink>
                    ))}
                </nav>
            </aside>
        </>
    )
}
