import { useMemo, useRef, useState } from 'react'
import { Database } from '@phosphor-icons/react'
import { EmptyState } from '../../components/ui'
import { COLOR_TOKENS, OVERLAY_SHADOW } from '../../design/tokens'

interface ConfusionMatrixGridProps {
  classes: string[]
  matrix: number[][]
}

interface ActiveCell {
  trueLabel: string
  predLabel: string
  count: number
  pct: number
  isDiag: boolean
  left: number
  top: number
}

interface RampColor {
  bg: string
  usePaperInk: boolean
}

/**
 * Single-hue ramp from --paper (#F3EEE4) to --accent (#B83312).
 * Adjusts interpolation across the 0.70..0.92 luminance transition band so every
 * cell maintains at least 4.5:1 WCAG AA text contrast with --ink or --paper.
 */
function getRampColor(ratio: number): RampColor {
  const clamped = Math.max(0, Math.min(1, ratio))
  if (clamped <= 0) {
    return { bg: COLOR_TOKENS.paper, usePaperInk: false }
  }

  let t: number
  let usePaperInk = false
  if (clamped < 0.82) {
    t = (clamped / 0.82) * 0.7
  } else {
    t = 0.92 + ((clamped - 0.82) / 0.18) * 0.08
    usePaperInk = true
  }

  const r = Math.round(243 + (184 - 243) * t)
  const g = Math.round(238 + (51 - 238) * t)
  const b = Math.round(228 + (18 - 228) * t)

  return { bg: `rgb(${r}, ${g}, ${b})`, usePaperInk }
}

const LEGEND_STEPS = [
  { label: '0%', ratio: 0 },
  { label: '25%', ratio: 0.25 },
  { label: '50%', ratio: 0.5 },
  { label: '75%', ratio: 0.75 },
  { label: '100%', ratio: 1 },
] as const

export function ConfusionMatrixGrid({
  classes,
  matrix,
}: ConfusionMatrixGridProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [active, setActive] = useState<ActiveCell | null>(null)

  const rowTotals = useMemo(
    () =>
      matrix.map((row) =>
        row.reduce((sum, val) => sum + (Number.isFinite(val) ? val : 0), 0)
      ),
    [matrix]
  )

  if (!classes.length || !matrix.length) {
    return (
      <EmptyState
        icon={<Database size={20} weight="regular" />}
        title="Confusion matrix unavailable"
        description="No matrix data was included in this evaluation report."
      />
    )
  }

  const colCount = classes.length

  const inspectCell = (
    el: HTMLButtonElement,
    trueLabel: string,
    predLabel: string,
    count: number,
    pct: number,
    isDiag: boolean
  ) => {
    const container = containerRef.current
    if (!container) {
      setActive({ trueLabel, predLabel, count, pct, isDiag, left: 0, top: 0 })
      return
    }
    const containerRect = container.getBoundingClientRect()
    const cellRect = el.getBoundingClientRect()
    const rawLeft = cellRect.left - containerRect.left + cellRect.width / 2
    const clampedLeft = Math.max(88, Math.min(containerRect.width - 88, rawLeft))
    const rawTop = cellRect.top - containerRect.top - 8
    setActive({
      trueLabel,
      predLabel,
      count,
      pct,
      isDiag,
      left: clampedLeft,
      top: Math.max(4, rawTop),
    })
  }

  return (
    <div
      ref={containerRef}
      className="relative space-y-3"
      aria-label="Confusion matrix"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--line)] bg-[var(--paper-2)] px-3 py-2 text-xs">
        {active ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-[var(--ink)]">
            <span>
              True: <strong className="font-semibold">{active.trueLabel}</strong>
            </span>
            <span>
              Predicted:{' '}
              <strong className="font-semibold text-[var(--accent)]">
                {active.predLabel}
              </strong>
            </span>
            <span>
              Count: <strong>{active.count}</strong> ({active.pct.toFixed(1)}%)
            </span>
          </div>
        ) : (
          <span className="text-[var(--muted)]">
            Hover or focus any cell to inspect true label, predicted label, count, and row share.
          </span>
        )}
        <span className="font-mono text-[11px] text-[var(--muted)]">
          Row-normalized (% of true class)
        </span>
      </div>

      {active && (
        <div
          role="tooltip"
          style={{
            left: `${active.left}px`,
            top: `${active.top}px`,
            boxShadow: OVERLAY_SHADOW,
          }}
          className="pointer-events-none absolute z-[var(--z-popover)] -translate-x-1/2 -translate-y-full rounded-[var(--radius-button)] bg-[var(--ink)] px-2.5 py-1.5 font-mono text-[11px] leading-snug text-[var(--paper)] whitespace-nowrap"
        >
          <span>
            {active.trueLabel} {'->'} {active.predLabel}: {active.count} ({active.pct.toFixed(1)}%)
          </span>
        </div>
      )}

      <div
        className="overflow-x-auto border border-[var(--line)] bg-[var(--paper)]"
        onMouseLeave={() => setActive(null)}
      >
        <div
          className="inline-grid min-w-max gap-px bg-[var(--line)] select-none"
          style={{
            gridTemplateColumns: `3rem repeat(${colCount}, minmax(1.85rem, 1fr))`,
          }}
        >
          <div className="flex h-8 items-center justify-center bg-[var(--paper-2)] font-mono text-[10px] font-medium text-[var(--muted)]">
            T \ P
          </div>
          {classes.map((predLbl) => (
            <div
              key={`col-${predLbl}`}
              className="flex h-8 items-center justify-center bg-[var(--paper-2)] px-1 font-mono text-[11px] font-medium text-[var(--ink-2)]"
            >
              {predLbl}
            </div>
          ))}

          {classes.map((trueLbl, rIdx) => {
            const row = matrix[rIdx] ?? []
            const total = rowTotals[rIdx] || 0

            return (
              <div key={`row-${trueLbl}`} className="contents">
                <div className="sticky left-0 z-10 flex h-8 items-center justify-center border-r border-[var(--line)] bg-[var(--paper-2)] px-1 font-mono text-[11px] font-medium text-[var(--ink)]">
                  {trueLbl}
                </div>

                {classes.map((predLbl, cIdx) => {
                  const count = row[cIdx] ?? 0
                  const ratio = total > 0 ? count / total : 0
                  const pct = ratio * 100
                  const isDiag = rIdx === cIdx
                  const { bg, usePaperInk } = getRampColor(ratio)
                  const textColorClass =
                    count === 0
                      ? 'text-[var(--muted)]'
                      : usePaperInk
                        ? 'text-[var(--paper)]'
                        : 'text-[var(--ink)]'

                  return (
                    <button
                      key={`${trueLbl}-${predLbl}`}
                      type="button"
                      onMouseEnter={(e) =>
                        inspectCell(
                          e.currentTarget,
                          trueLbl,
                          predLbl,
                          count,
                          pct,
                          isDiag
                        )
                      }
                      onFocus={(e) =>
                        inspectCell(
                          e.currentTarget,
                          trueLbl,
                          predLbl,
                          count,
                          pct,
                          isDiag
                        )
                      }
                      onBlur={() => setActive(null)}
                      aria-label={`True ${trueLbl}, predicted ${predLbl}, ${count} samples, ${pct.toFixed(1)} percent of row`}
                      style={{ backgroundColor: bg }}
                      className={`relative flex h-8 items-center justify-center font-mono text-[11px] tabular-nums transition-opacity focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--ink)] hover:opacity-90 ${
                        isDiag
                          ? 'font-semibold outline-1 -outline-offset-2 outline-[var(--ink)]'
                          : ''
                      } ${textColorClass}`}
                    >
                      {count > 0 ? count : ''}
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-3 text-xs text-[var(--ink-2)]"
        aria-label="Confusion matrix legend"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium text-[var(--ink)]">Row share scale:</span>
          <div className="flex items-center gap-2">
            {LEGEND_STEPS.map((step) => {
              const { bg } = getRampColor(step.ratio)
              return (
                <span key={step.label} className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  <span
                    className="h-3.5 w-3.5 border border-[var(--line)]"
                    style={{ backgroundColor: bg }}
                    aria-hidden="true"
                  />
                  {step.label}
                </span>
              )
            })}
          </div>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-[var(--muted)]">
          <span
            className="h-3.5 w-3.5 border border-[var(--ink)] bg-[var(--accent)]"
            aria-hidden="true"
          />
          Framed cell: diagonal (true equals predicted)
        </span>
      </div>
    </div>
  )
}
