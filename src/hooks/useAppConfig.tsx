import { useDataQuery, useDataMutation } from '@dhis2/app-runtime'
import React, { useState, useCallback, useRef, createContext, useContext } from 'react'
import {
    CASES_DX_NEW,
    CASES_DX_OLD,
    REPORTING_RATE_DX,
    KENYA_NATIONAL_OU,
    BASELINE_YEARS,
    OUTBREAK_CONSECUTIVE_WEEKS,
} from '../constants/dhis2Ids'

const NAMESPACE = 'epr-monitoring'
const KEY = 'appConfig'

// Field names match the exported names from dhis2Ids.ts (camelCase).
export interface AppConfig {
    casesDxNew: string
    casesDxOld: string
    reportingRateDx: string
    kenyaNationalOu: string
    baselineYears: number
    outbreakConsecutiveWeeks: number
    /** Human-readable indicator name for the export title block. Not a DHIS2 UID. */
    indicatorName: string
}

// This is the ONLY place (besides dhis2Ids.ts itself) that imports named constants
// from dhis2Ids. No analytics hook or view component should import from dhis2Ids directly.
export const DEFAULT_CONFIG: AppConfig = {
    casesDxNew: CASES_DX_NEW,
    casesDxOld: CASES_DX_OLD,
    reportingRateDx: REPORTING_RATE_DX,
    kenyaNationalOu: KENYA_NATIONAL_OU,
    baselineYears: BASELINE_YEARS,
    outbreakConsecutiveWeeks: OUTBREAK_CONSECUTIVE_WEEKS,
    indicatorName: 'EPR Cases',
}

const READ_QUERY = {
    config: {
        resource: `dataStore/${NAMESPACE}/${KEY}`,
    },
}

const CREATE_MUTATION = {
    resource: `dataStore/${NAMESPACE}/${KEY}`,
    type: 'create',
    data: ({ config }: { config: AppConfig }) => config,
} as const

// The DHIS2 data-engine UpdateMutation type requires `id`, but for the dataStore API
// the resource path IS the full identifier. We cast through any to bypass the type check.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const UPDATE_MUTATION: any = {
    resource: `dataStore/${NAMESPACE}/${KEY}`,
    type: 'update',
    data: ({ config }: { config: AppConfig }) => config,
}

export interface UseAppConfigResult {
    /** null while the initial dataStore read is in flight */
    config: AppConfig | null
    loading: boolean
    /** Non-404 read errors only — 404 → isFirstRun=true */
    error: Error | undefined
    /** true when the dataStore key does not exist yet (first run) */
    isFirstRun: boolean
    /** Persist config to the DHIS2 dataStore. Resolves true on success, false on failure.
     *  Callers must read this return value, NOT the saveError state, immediately after
     *  awaiting — saveError is a stale closure value during the same invocation. */
    save: (cfg: AppConfig) => Promise<boolean>
    saving: boolean
    saveError: Error | undefined
}

// Prefer the structured HTTP status code. Loose message matching on '404' or 'not found'
// mis-classifies unrelated errors as a missing key, which wrongly flips isFirstRun=true —
// suppressing the real error banner and routing the next save() through create → 409 conflict.
// Only fall back to an exact whole-word 404 match when no status code is available.
function is404(err: unknown): boolean {
    if (!err) return false
    const e = err as {
        httpStatusCode?: number
        details?: { httpStatusCode?: number }
        message?: string
    }
    if (e.httpStatusCode === 404 || e.details?.httpStatusCode === 404) return true
    // No structured status code present → fall back to an exact whole-word match.
    if (e.httpStatusCode === undefined && e.details?.httpStatusCode === undefined) {
        return /\b404\b/.test(e.message ?? '')
    }
    return false
}

// The hook body is renamed to useAppConfigInternal and instantiated exactly once inside
// AppConfigProvider. Both AppShell and Settings consume the SAME instance via useAppConfig()
// (the context reader below), so a save+refetch in Settings updates the single shared
// `config` that AppShell's resolvedConfig depends on — the running views re-render and
// analytics hooks re-fire with the new UIDs without a page reload.
function useAppConfigInternal(): UseAppConfigResult {
    // Eager (non-lazy) read — fires immediately on mount
    const readQuery = useDataQuery(READ_QUERY)

    const [createMutation] = useDataMutation(CREATE_MUTATION)
    const [updateMutation] = useDataMutation(UPDATE_MUTATION)

    const [saving, setSaving] = useState(false)
    const [saveError, setSaveError] = useState<Error | undefined>(undefined)

    // Once a create has succeeded this session, always prefer updateMutation (PUT).
    // Without this, a transient refetch error after a successful create leaves
    // isFirstRun=true, so a second Save re-POSTs create → 409 conflict on the now-existing key.
    const hasCreated = useRef(false)

    // Determine whether the dataStore key is missing (404 → first-run)
    const readError = readQuery.error as Error | undefined
    const isFirstRun = !readQuery.loading && !readQuery.data && is404(readError)
    // Surface non-404 read errors to callers
    const error = isFirstRun ? undefined : readError

    // Resolve config: null while loading, AppConfig once data arrives.
    // readQuery.data is JsonMap; cast through unknown for safe narrowing (App Runtime types).
    const config: AppConfig | null =
        readQuery.data != null
            ? (readQuery.data as unknown as { config: AppConfig }).config
            : null

    // save() reports outcome via its return value (true=success, false=failure).
    // Reading saveError post-await is a stale-closure trap: setSaveError(err) schedules an
    // async React state update that is not visible in the captured `saveError` local during
    // the same invocation, so a success banner could fire on a failed save (and vice versa).
    const save = useCallback(
        async (cfg: AppConfig): Promise<boolean> => {
            setSaving(true)
            setSaveError(undefined)
            try {
                // Route through create only on the genuine first run AND when no create
                // has yet succeeded this session. Once create succeeds, hasCreated pins
                // subsequent saves to update (PUT), preventing a second create → 409.
                if (isFirstRun && !hasCreated.current) {
                    await createMutation({ config: cfg })
                    hasCreated.current = true
                } else {
                    await updateMutation({ config: cfg })
                }
                // Reload from the dataStore after a successful write
                await readQuery.refetch()
                return true
            } catch (err) {
                setSaveError(err as Error)
                return false
            } finally {
                setSaving(false)
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [isFirstRun, createMutation, updateMutation]
    )

    return {
        config,
        loading: readQuery.loading as boolean,
        error,
        isFirstRun,
        save,
        saving,
        saveError,
    }
}

// A single source of truth: AppConfigProvider instantiates useAppConfigInternal once
// and shares it with every consumer. This guarantees that a save() performed in the
// Settings page mutates the same instance that feeds AppShell.resolvedConfig — so the
// dashboards immediately re-read the updated indicator UIDs (no hard reload required).
const AppConfigContext = createContext<UseAppConfigResult | null>(null)

export function AppConfigProvider({ children }: { children: React.ReactNode }) {
    const value = useAppConfigInternal()
    return <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>
}

export function useAppConfig(): UseAppConfigResult {
    const ctx = useContext(AppConfigContext)
    if (!ctx) {
        throw new Error('useAppConfig must be used within an AppConfigProvider')
    }
    return ctx
}
