import React, { useState, useCallback } from 'react'
import { Button, DropdownButton, FlyoutMenu, MenuItem, CircularLoader } from '@dhis2/ui'
import { IconDownload16 } from '@dhis2/ui-icons'

// ExportToolbar — drop-in export affordance for table cards and the chart card.
//
// Export dropdown renders when table-format handlers are provided (onCsv/onXlsx/onPdf);
// standalone chart button renders when only onChartPng is provided.
// PDF download is the canonical print artefact (no Print button).
// Error catch block uses static user-friendly copy only — raw error.message is never surfaced.

const TOKENS = {
    canvas: '#f3f5f7',
    surface: '#ffffff',
    border: '#e8edf2',
    text: '#212934',
    textMuted: '#4a5768',
}
void TOKENS

interface ExportToolbarProps {
    onCsv?: () => void | Promise<void>
    onXlsx?: () => void | Promise<void>
    onPdf?: () => void | Promise<void>
    onXlsxLong?: () => void | Promise<void>
    onChartPng?: () => void | Promise<void>
    chartReady?: boolean
}

export function ExportToolbar({
    onCsv,
    onXlsx,
    onPdf,
    onXlsxLong,
    onChartPng,
    chartReady,
}: ExportToolbarProps) {
    const [generating, setGenerating] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const handleExport = useCallback(
        async (format: 'CSV' | 'Excel' | 'PDF', fn: () => void | Promise<void>) => {
            setGenerating(true)
            setErrorMsg(null)
            try {
                await fn()
            } catch {
                setErrorMsg(`Couldn't generate the ${format} file. Try again.`)
            } finally {
                setGenerating(false)
            }
        },
        []
    )

    const handleChartPng = useCallback(async () => {
        setGenerating(true)
        setErrorMsg(null)
        try {
            await onChartPng?.()
        } catch {
            setErrorMsg(
                "Couldn't capture the chart image — make sure the chart is visible, then try again."
            )
        } finally {
            setGenerating(false)
        }
    }, [onChartPng])

    // Only render the Export dropdown when at least one table-format handler exists.
    const hasDropdown = Boolean(onCsv || onXlsx || onPdf)

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 16 }}>
                {hasDropdown && (
                    <DropdownButton
                        secondary
                        small
                        disabled={generating}
                        component={
                            <FlyoutMenu>
                                {onCsv && (
                                    <MenuItem
                                        label="CSV (.csv)"
                                        onClick={() => handleExport('CSV', onCsv)}
                                    />
                                )}
                                {onXlsx && !onXlsxLong && (
                                    <MenuItem
                                        label="Excel (.xlsx)"
                                        onClick={() => handleExport('Excel', onXlsx)}
                                    />
                                )}
                                {onXlsx && onXlsxLong && (
                                    <MenuItem
                                        label="Excel (Wide)"
                                        onClick={() => handleExport('Excel', onXlsx)}
                                    />
                                )}
                                {onXlsxLong && (
                                    <MenuItem
                                        label="Excel (Long)"
                                        onClick={() => handleExport('Excel', onXlsxLong)}
                                    />
                                )}
                                {onPdf && (
                                    <MenuItem
                                        label="PDF (.pdf)"
                                        onClick={() => handleExport('PDF', onPdf)}
                                    />
                                )}
                            </FlyoutMenu>
                        }
                    >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {generating ? (
                                <>
                                    <CircularLoader small />
                                    <span>Generating...</span>
                                </>
                            ) : (
                                <>
                                    <IconDownload16 />
                                    <span>Export</span>
                                </>
                            )}
                        </span>
                    </DropdownButton>
                )}

                {onChartPng && (
                    <Button
                        secondary
                        small
                        disabled={!chartReady || generating}
                        onClick={handleChartPng}
                        aria-label="Export the chart as a PNG image"
                    >
                        Export
                    </Button>
                )}
            </div>

            {errorMsg !== null && (
                <p style={{ color: '#d32f2f', fontSize: 13, margin: '4px 0 0', textAlign: 'right' }}>
                    {errorMsg}
                </p>
            )}
        </div>
    )
}
