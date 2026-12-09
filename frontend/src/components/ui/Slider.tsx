import { useId } from 'react'

export interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  formatValue?: (value: number) => string
  disabled?: boolean
  loading?: boolean
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  formatValue = (n) => n.toFixed(2),
  disabled = false,
  loading = false,
}: SliderProps) {
  const id = useId()
  const isDisabled = Boolean(disabled || loading)

  return (
    <div className={`space-y-2.5 ${isDisabled ? 'opacity-50' : ''}`}>
      <div className="flex items-center justify-between gap-3 text-xs">
        <label htmlFor={id} className="font-medium text-[var(--ink-2)]">
          {label}
        </label>
        <output htmlFor={id} className="font-mono tabular-nums text-[var(--ink)]">
          {loading ? '...' : formatValue(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        onChange={(event) => onChange(Number(event.target.value))}
        className="signsetu-slider w-full cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  )
}
