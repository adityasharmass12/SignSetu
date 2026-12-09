import { useMemo, useState } from 'react'
import { Database } from 'lucide-react'
import { EmptyState } from '../../components/ui'

interface ConfusionMatrixGridProps {
  classes: string[]
  matrix: number[][]
}

interface HoveredCell {
  trueLabel: string
  predLabel: string
  count: number
  pct: number
}

export function ConfusionMatrixGrid({
  classes,
  matrix,
}: ConfusionMatrixGridProps) {
  const [hovered, setHovered] = useState<HoveredCell | null>(null)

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
        icon={<Database size={20} />}
        title="Confusion matrix unavailable"
        description="No matrix data was included in this evaluation report."
      />
    )
  }

  const colCount = classes.length

  return (
    <div className="space-y-3" aria-label="Confusion matrix">
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-7 rounded-lg border border-neutral-800 bg-neutral-950/70 px-3 py-1.5 text-xs">
        {hovered ? (
          <div className="flex flex-wrap items-center gap-3 font-mono text-neutral-200">
            <span>
              True: <strong className="text-violet-300">{hovered.trueLabel}</strong>
            </span>
            <span>
              Pred: <strong className="text-violet-300">{hovered.predLabel}</strong>
            </span>
            <span>
              Count: <strong>{hovered.count}</strong> ({hovered.pct.toFixed(1)}%)
            </span>
          </div>
        ) : (
          <span className="text-neutral-500">
            Hover any cell to inspect true label, predicted label, count, and row percentage.
          </span>
        )}
        <span className="text-neutral-500 text-[11px]">
          Row-normalized intensity (diagonal highlighted)
        </span>
      </div>

      <div className="overflow-x-auto pb-2">
        <div
          className="inline-grid gap-0.5 min-w-max select-none"
          style={{
            gridTemplateColumns: `2.25rem repeat(${colCount}, minmax(1.65rem, 1fr))`,
          }}
          onMouseLeave={() => setHovered(null)}
        >
          <div className="h-7 flex items-center justify-center text-[10px] font-mono text-neutral-500">
            T\P
          </div>
          {classes.map((predLbl) => (
            <div
              key={`col-${predLbl}`}
              className="h-7 flex items-center justify-center text-[11px] font-mono font-medium text-neutral-400"
            >
              {predLbl}
            </div>
          ))}

          {classes.map((trueLbl, rIdx) => {
            const row = matrix[rIdx] ?? []
            const total = rowTotals[rIdx] || 0

            return (
              <div key={`row-${trueLbl}`} className="contents">
                <div className="sticky left-0 z-10 h-7 bg-neutral-900/95 flex items-center justify-center text-[11px] font-mono font-medium text-neutral-300 border-r border-neutral-800">
                  {trueLbl}
                </div>

                {classes.map((predLbl, cIdx) => {
                  const count = row[cIdx] ?? 0
                  const ratio = total > 0 ? count / total : 0
                  const pct = ratio * 100
                  const isDiag = rIdx === cIdx
                  const alpha =
                    count === 0 ? 0.04 : Math.min(0.95, 0.16 + ratio * 0.8)

                  return (
                    <div
                      key={`${trueLbl}-${predLbl}`}
                      role="img"
                      onMouseEnter={() =>
                        setHovered({
                          trueLabel: trueLbl,
                          predLabel: predLbl,
                          count,
                          pct,
                        })
                      }
                      title={`True ${trueLbl} -> Pred ${predLbl}: ${count} (${pct.toFixed(1)}%)`}
                      className={`h-7 flex items-center justify-center text-[10px] font-mono rounded-sm transition-transform hover:scale-110 hover:z-20 cursor-default ${
                        isDiag
                          ? 'ring-1 ring-violet-300/80 font-semibold text-white'
                          : count > 0
                            ? 'text-neutral-200'
                            : 'text-neutral-600'
                      }`}
                      aria-label={`True ${trueLbl}, predicted ${predLbl}, ${count} samples, ${pct.toFixed(1)} percent of row`}
                      style={{
                        backgroundColor:
                          count === 0
                            ? 'rgba(38, 38, 38, 0.45)'
                            : isDiag
                              ? `rgba(124, 58, 237, ${alpha})`
                              : `rgba(167, 139, 250, ${alpha * 0.72})`,
                      }}
                    >
                      {count > 0 ? count : ''}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.07] pt-3 text-[11px] text-neutral-400" aria-label="Confusion matrix legend">
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm border border-violet-200/70 bg-violet-500/80" aria-hidden="true" />
          Diagonal: correct predictions
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm bg-violet-300/60" aria-hidden="true" />
          Off-diagonal: misclassifications
        </span>
        <span className="text-neutral-500">Cell intensity reflects the share of its true-label row.</span>
      </div>
    </div>
  )
}
