import React, { createContext, useCallback, useContext, useState } from 'react'
import { SIDEBAR_HEADER_HEIGHT } from '../../constants/layout'

// ── Context value shape ────────────────────────────────────────────────────────
interface PageHeaderState {
    title: string
    subtitle: string
    setHeader: (opts: { title: string; subtitle?: string }) => void
}

// ── Context ────────────────────────────────────────────────────────────────────
const PageHeaderContext = createContext<PageHeaderState | null>(null)

// ── Provider ───────────────────────────────────────────────────────────────────
/**
 * PageHeaderProvider — wraps the AppShell content area.
 * Views call usePageHeader().setHeader({ title, subtitle }) to populate the bar.
 */
export function PageHeaderProvider({ children }: { children: React.ReactNode }) {
    const [title, setTitle] = useState('')
    const [subtitle, setSubtitle] = useState('')

    const setHeader = useCallback(({ title: t, subtitle: s = '' }: { title: string; subtitle?: string }) => {
        setTitle(t)
        setSubtitle(s)
    }, [])

    return (
        <PageHeaderContext.Provider value={{ title, subtitle, setHeader }}>
            {children}
        </PageHeaderContext.Provider>
    )
}

// ── Consumer hook ──────────────────────────────────────────────────────────────
/**
 * usePageHeader — returns the PageHeader context value.
 * Throws if used outside PageHeaderProvider.
 */
export function usePageHeader(): PageHeaderState {
    const ctx = useContext(PageHeaderContext)
    if (ctx === null) {
        throw new Error('usePageHeader must be used within a PageHeaderProvider')
    }
    return ctx
}

// ── Visual bar component ───────────────────────────────────────────────────────
/**
 * PageHeader — sticky white bar at the top of <main>.
 * Reads title/subtitle from context. Returns null when both are empty (initial
 * state before any view mounts) to avoid a 60px blank bar on first paint.
 */
export function PageHeader() {
    const { title, subtitle } = usePageHeader()

    if (!title && !subtitle) {
        return null
    }

    return (
        <div
            style={{
                position: 'sticky',
                top: 0,
                zIndex: 10,
                background: '#ffffff',
                borderBottom: '1px solid #e8edf2',
                padding: '0 24px',
                height: SIDEBAR_HEADER_HEIGHT,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                boxSizing: 'border-box',
                fontFamily: 'Roboto, sans-serif',
            }}
        >
            <h1
                style={{
                    fontSize: 20,
                    fontWeight: 500,
                    margin: 0,
                    color: '#212934',
                }}
            >
                {title}
            </h1>
            {subtitle && (
                <p
                    style={{
                        fontSize: 13,
                        margin: '2px 0 0',
                        color: '#4a5768',
                    }}
                >
                    {subtitle}
                </p>
            )}
        </div>
    )
}
