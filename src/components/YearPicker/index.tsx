import React from 'react'
import { SingleSelectField, SingleSelectOption } from '@dhis2/ui'

interface YearPickerProps {
    value: number
    onChange: (year: number) => void
}

/**
 * YearPicker — year selector defaulting to the current year.
 *
 * D-10: Provides 6 year options: current year + 5 prior years.
 * Changing the year immediately triggers a data refetch (D-06).
 */
export function YearPicker({ value, onChange }: YearPickerProps) {
    const currentYear = new Date().getFullYear()
    // Current year first, then 5 prior years (D-10)
    const years = Array.from({ length: 6 }, (_, i) => currentYear - i)

    return (
        <SingleSelectField
            label="Year"
            selected={String(value)}
            onChange={({ selected }: { selected: string }) =>
                onChange(Number(selected))
            }
        >
            {years.map(y => (
                <SingleSelectOption
                    key={String(y)}
                    value={String(y)}
                    label={String(y)}
                />
            ))}
        </SingleSelectField>
    )
}
