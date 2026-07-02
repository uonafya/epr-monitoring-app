import React, { useState, useEffect, useCallback } from 'react'
import {
    InputField,
    Button,
    ButtonStrip,
    NoticeBox,
    CircularLoader,
    Card,
    Modal,
    ModalTitle,
    ModalContent,
    ModalActions,
} from '@dhis2/ui'
import { HEADER_HEIGHT } from '../../constants/layout'
import { useAppConfig, AppConfig, DEFAULT_CONFIG } from '../../hooks/useAppConfig'
import { usePageHeader } from '../../hooks/usePageHeader'
import { MIN_BASELINE_YEARS } from '../../constants/dhis2Ids'

// Field-specific bounds. baselineYears is tied to the MIN_BASELINE_YEARS invariant
// (fewer than this makes every threshold compute "Insufficient history" — silently breaking
// the app's core output). Upper bounds cap accidental typos (e.g. baselineYears=50 →
// ~50 years of period IDs per analytics query).
const BASELINE_YEARS_MIN = MIN_BASELINE_YEARS
const BASELINE_YEARS_MAX = 10
const OUTBREAK_WEEKS_MIN = 1
const OUTBREAK_WEEKS_MAX = 52

const TOKENS = {
    canvas: '#f3f5f7',   // grey200 — page canvas
    surface: '#ffffff',  // white — card surfaces
    border: '#e8edf2',   // grey300 — card borders
    text: '#212934',     // grey900 — body text
    textMuted: '#4a5768' // grey700 — secondary/labels
}

const S = {
    page: {
        background: TOKENS.canvas,
        minHeight: `calc(100vh - ${HEADER_HEIGHT}px)`,
        padding: '24px 24px 48px',
        boxSizing: 'border-box',
        fontFamily: 'Roboto, sans-serif',
        color: TOKENS.text,
    } as React.CSSProperties,
    content: {
        maxWidth: 1600,
        margin: '0 auto',
    } as React.CSSProperties,
    title: {
        fontSize: 24,
        fontWeight: 500,
        margin: '0 0 4px',
        color: TOKENS.text,
    } as React.CSSProperties,
    subtitle: {
        fontSize: 14,
        fontWeight: 400,
        margin: '0 0 16px',
        color: TOKENS.textMuted,
    } as React.CSSProperties,
    cardInner: { padding: 24 } as React.CSSProperties,
    sectionHeading: {
        fontSize: 18,
        fontWeight: 500,
        margin: '0 0 16px',
        color: TOKENS.text,
    } as React.CSSProperties,
}

function isValidUid(v: string): boolean {
    return /^[A-Za-z][A-Za-z0-9]{10}$/.test(v.trim())
}

// Strict integer test — reject decimals/garbage. parseInt accepted '2.9'→2,
// '5xyz'→5, '  7 weeks'→7; the regex requires the entire trimmed string to be digits.
function isStrictPositiveInt(v: string | number): boolean {
    const s = String(v).trim()
    return /^\d+$/.test(s) && Number(s) >= 1
}

function isIntInRange(v: string | number, min: number, max: number): boolean {
    if (!isStrictPositiveInt(v)) return false
    const n = Number(String(v).trim())
    return n >= min && n <= max
}

const UID_ERROR = 'Enter a valid DHIS2 UID — 11 characters, letters and digits, starting with a letter (e.g. Ak6JvvdNbSB).'
const BASELINE_YEARS_ERROR = `Enter a whole number from ${BASELINE_YEARS_MIN} to ${BASELINE_YEARS_MAX}. Fewer than ${MIN_BASELINE_YEARS} prior years leaves the app unable to compute thresholds.`
const OUTBREAK_WEEKS_ERROR = `Enter a whole number from ${OUTBREAK_WEEKS_MIN} to ${OUTBREAK_WEEKS_MAX}.`

type FieldErrors = Partial<Record<keyof AppConfig, string>>

function validateField(key: keyof AppConfig, value: string): string {
    if (key === 'baselineYears') {
        return isIntInRange(value, BASELINE_YEARS_MIN, BASELINE_YEARS_MAX) ? '' : BASELINE_YEARS_ERROR
    }
    if (key === 'outbreakConsecutiveWeeks') {
        return isIntInRange(value, OUTBREAK_WEEKS_MIN, OUTBREAK_WEEKS_MAX) ? '' : OUTBREAK_WEEKS_ERROR
    }
    return isValidUid(value) ? '' : UID_ERROR
}

export function Settings() {
    const { config, loading, error, isFirstRun, save, saving, saveError } = useAppConfig()

    const { setHeader } = usePageHeader()
    useEffect(() => {
        setHeader({
            title: 'Settings',
            subtitle: 'Configure the DHIS2 indicators and reporting period this app reads. Changes are saved to your DHIS2 data store and apply to all users of this app.',
        })
    }, [setHeader])

    const [formValues, setFormValues] = useState<AppConfig>(DEFAULT_CONFIG)
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
    const [showSuccess, setShowSuccess] = useState(false)
    const [showReset, setShowReset] = useState(false)

    useEffect(() => {
        if (config != null) {
            setFormValues(config)
        }
    }, [config])

    // Auto-dismiss success NoticeBox after 4 seconds
    useEffect(() => {
        if (!showSuccess) return
        const t = setTimeout(() => setShowSuccess(false), 4000)
        return () => clearTimeout(t)
    }, [showSuccess])

    const hasErrors = Object.values(fieldErrors).some(Boolean)

    const handleChange = useCallback((key: keyof AppConfig, value: string) => {
        setFormValues(prev => ({ ...prev, [key]: value }))
        // Clear validation error as user types (re-validate on blur)
        setFieldErrors(prev => ({ ...prev, [key]: '' }))
        setShowSuccess(false)
    }, [])

    const handleBlur = useCallback((key: keyof AppConfig, value: string) => {
        const err = validateField(key, value)
        setFieldErrors(prev => ({ ...prev, [key]: err }))
    }, [])

    const handleSave = useCallback(async () => {
        // Full form validation before saving.
        const newErrors: FieldErrors = {}
        let valid = true
        for (const key of Object.keys(formValues) as (keyof AppConfig)[]) {
            const err = validateField(key, String(formValues[key]))
            if (err) { newErrors[key] = err; valid = false }
        }
        setFieldErrors(newErrors)
        if (!valid) return

        // Convert number fields from string (form) to number before saving
        const cfgToSave: AppConfig = {
            ...formValues,
            baselineYears: parseInt(String(formValues.baselineYears), 10),
            outbreakConsecutiveWeeks: parseInt(String(formValues.outbreakConsecutiveWeeks), 10),
        }
        // Decide success from save()'s return value — saveError is a stale closure value immediately after awaiting.
        const ok = await save(cfgToSave)
        if (ok) {
            setShowSuccess(true)
        }
    }, [formValues, save])

    const handleConfirmReset = useCallback(() => {
        setFormValues(DEFAULT_CONFIG)
        setFieldErrors({})
        setShowReset(false)
    }, [])

    // Render: 1. Loading state
    if (loading) {
        return (
            <div style={S.page}>
                <div style={{ ...S.content, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 48 }}>
                    <CircularLoader />
                    <p style={{ marginTop: 16, color: TOKENS.textMuted }}>{'Loading settings…'}</p>
                </div>
            </div>
        )
    }

    // Render: 2. Read error (non-404)
    if (error) {
        return (
            <div style={S.page}>
                <div style={S.content}>
                    <NoticeBox error title="Couldn't load settings.">
                        <p style={{ marginTop: 0 }}>
                            {'Reload the page to try again. The app is using its built-in default UIDs until settings load.'}
                        </p>
                        <button onClick={() => window.location.reload()}>{'Reload page'}</button>
                    </NoticeBox>
                </div>
            </div>
        )
    }

    // Render: 3 & 4. Form (first-run or loaded)
    return (
        <div style={S.page}>
            <div style={S.content}>
                {/* First-run info NoticeBox — shown above the form Card */}
                {isFirstRun && (
                    <div style={{ marginBottom: 16 }}>
                        <NoticeBox title="Using default configuration.">
                            {'No saved settings found. The fields below show the built-in defaults. Edit and Save settings to store your own.'}
                        </NoticeBox>
                    </div>
                )}

                {/* Save error NoticeBox */}
                {saveError && (
                    <div style={{ marginBottom: 16 }}>
                        <NoticeBox error title="Couldn't save settings.">
                            <p style={{ marginTop: 0 }}>
                                {'Something went wrong writing to the DHIS2 data store. Check your connection and try again.'}
                            </p>
                            <Button small secondary onClick={handleSave}>{'Try again'}</Button>
                        </NoticeBox>
                    </div>
                )}

                {/* Save success NoticeBox */}
                {showSuccess && (
                    <div style={{ marginBottom: 16 }}>
                        <NoticeBox valid title="Settings saved.">
                            {'All users of this app will now use these values.'}
                        </NoticeBox>
                    </div>
                )}

                <Card>
                    <div style={S.cardInner}>
                        <h2 style={S.sectionHeading}>{'Indicator & data element UIDs'}</h2>

                        <InputField
                            label="New cases indicator UID"
                            helpText="Recent-years case indicator. Default: Ak6JvvdNbSB"
                            value={String(formValues.casesDxNew)}
                            onChange={({ value }: { value: string }) => handleChange('casesDxNew', value ?? '')}
                            onBlur={() => handleBlur('casesDxNew', String(formValues.casesDxNew))}
                            error={!!fieldErrors.casesDxNew}
                            validationText={fieldErrors.casesDxNew}
                            name="casesDxNew"
                            disabled={saving}
                        />

                        <InputField
                            label="Legacy cases indicator UID"
                            helpText="Fallback for older years when the new indicator has no data. Default: gzxF71bqYP8"
                            value={String(formValues.casesDxOld)}
                            onChange={({ value }: { value: string }) => handleChange('casesDxOld', value ?? '')}
                            onBlur={() => handleBlur('casesDxOld', String(formValues.casesDxOld))}
                            error={!!fieldErrors.casesDxOld}
                            validationText={fieldErrors.casesDxOld}
                            name="casesDxOld"
                            disabled={saving}
                        />

                        <InputField
                            label="Reporting-rate dataset UID"
                            helpText="Dataset used for the reporting-rate dimension. Default: FhEI5cBJsEv"
                            value={String(formValues.reportingRateDx)}
                            onChange={({ value }: { value: string }) => handleChange('reportingRateDx', value ?? '')}
                            onBlur={() => handleBlur('reportingRateDx', String(formValues.reportingRateDx))}
                            error={!!fieldErrors.reportingRateDx}
                            validationText={fieldErrors.reportingRateDx}
                            name="reportingRateDx"
                            disabled={saving}
                        />

                        <InputField
                            label="National org unit UID"
                            helpText="Root org unit used to detect national-level users. Default: HfVjCurKxh2"
                            value={String(formValues.kenyaNationalOu)}
                            onChange={({ value }: { value: string }) => handleChange('kenyaNationalOu', value ?? '')}
                            onBlur={() => handleBlur('kenyaNationalOu', String(formValues.kenyaNationalOu))}
                            error={!!fieldErrors.kenyaNationalOu}
                            validationText={fieldErrors.kenyaNationalOu}
                            name="kenyaNationalOu"
                            disabled={saving}
                        />

                        <div style={{ marginTop: 32 }}>
                            <h2 style={S.sectionHeading}>{'Reporting period'}</h2>

                            <InputField
                                type="number"
                                label="Baseline years"
                                helpText="Number of prior complete years used to compute thresholds. Default: 5"
                                value={String(formValues.baselineYears)}
                                onChange={({ value }: { value: string }) => handleChange('baselineYears', value ?? '')}
                                onBlur={() => handleBlur('baselineYears', String(formValues.baselineYears))}
                                error={!!fieldErrors.baselineYears}
                                validationText={fieldErrors.baselineYears}
                                name="baselineYears"
                                disabled={saving}
                            />

                            <InputField
                                type="number"
                                label="Outbreak consecutive weeks"
                                helpText="Consecutive epi-weeks at/above the action threshold required to flag a possible outbreak. Default: 2"
                                value={String(formValues.outbreakConsecutiveWeeks)}
                                onChange={({ value }: { value: string }) => handleChange('outbreakConsecutiveWeeks', value ?? '')}
                                onBlur={() => handleBlur('outbreakConsecutiveWeeks', String(formValues.outbreakConsecutiveWeeks))}
                                error={!!fieldErrors.outbreakConsecutiveWeeks}
                                validationText={fieldErrors.outbreakConsecutiveWeeks}
                                name="outbreakConsecutiveWeeks"
                                disabled={saving}
                            />
                        </div>

                        <div style={{ marginTop: 24 }}>
                            <ButtonStrip>
                                <Button
                                    primary
                                    type="submit"
                                    loading={saving}
                                    disabled={saving || hasErrors}
                                    onClick={handleSave}
                                >
                                    {'Save settings'}
                                </Button>
                                <Button
                                    secondary
                                    disabled={saving}
                                    onClick={() => setShowReset(true)}
                                >
                                    {'Reset to defaults'}
                                </Button>
                            </ButtonStrip>
                        </div>
                    </div>
                </Card>

                {/* Reset confirmation modal */}
                {showReset && (
                    <Modal onClose={() => setShowReset(false)}>
                        <ModalTitle>{'Reset all settings to defaults?'}</ModalTitle>
                        <ModalContent>
                            <p style={{ marginTop: 0 }}>
                                {'This replaces every field with the app\'s built-in default UIDs and period values. You will still need to Save settings to persist the reset.'}
                            </p>
                        </ModalContent>
                        <ModalActions>
                            <ButtonStrip>
                                <Button secondary onClick={() => setShowReset(false)}>
                                    {'Cancel'}
                                </Button>
                                <Button destructive onClick={handleConfirmReset}>
                                    {'Reset'}
                                </Button>
                            </ButtonStrip>
                        </ModalActions>
                    </Modal>
                )}
            </div>
        </div>
    )
}
