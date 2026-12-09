import { useMemo } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { COLOR_TOKENS } from '../../../design/tokens'
import { Button, Chip, Panel } from '../../../components/ui'

export interface ConfidencePoint {
  timeMs: number
  timeLabel: string
  confidencePct: number
  label: string
}

export interface SessionCommitEntry {
  id: number
  label: string
  confidence: number
  timeLabel: string
}

interface LiveSessionPanelProps {
  confidenceSeries: ConfidencePoint[]
  threshold: number
  history: SessionCommitEntry[]
  avgInferenceMs: number
  onClearSession: () => void
}

export function LiveSessionPanel({
  confidenceSeries,
  threshold,
  history,
  avgInferenceMs,
  onClearSession,
}: LiveSessionPanelProps) {
  const avgCommittedConf = useMemo(() => {
    if (!history.length) return 0
    const sum = history.reduce((acc, item) => acc + item.confidence, 0)
    return sum / history.length
  }, [history])

  const letterCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of history) {
      map.set(item.label, (map.get(item.label) ?? 0) + 1)
    }
    return Array.from(map.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
    )
  }, [history])

  const thresholdPct = Math.round(threshold * 100)

  return (
    <Panel surface="paper" className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[var(--ink)]">
            Session activity
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-2)]">
            Rolling 10-second confidence trace and signs committed in this browser tab.
          </p>
        </div>

        <Button
          size="sm"
          variant="secondary"
          onClick={onClearSession}
          disabled={!history.length && !confidenceSeries.length}
        >
          Clear history
        </Button>
      </div>

      {/* Ruled metrics strip */}
      <dl className="grid grid-cols-1 gap-4 border-b border-[var(--line)] pb-5 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-[var(--muted)]">Committed signs</dt>
          <dd className="font-mono mt-1 text-2xl font-semibold tabular-nums text-[var(--ink)]">
            {history.length}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Average committed confidence</dt>
          <dd className="font-mono mt-1 text-2xl font-semibold tabular-nums text-[var(--accent)]">
            {history.length ? `${(avgCommittedConf * 100).toFixed(1)}%` : '--'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Average inference latency</dt>
          <dd className="font-mono mt-1 text-2xl font-semibold tabular-nums text-[var(--ink)]">
            {avgInferenceMs > 0 ? `${avgInferenceMs.toFixed(1)} ms` : '--'}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span>Confidence over last 10 seconds</span>
            <span className="font-mono tabular-nums text-[var(--ink)]">
              Threshold: {thresholdPct}%
            </span>
          </div>

          <div className="h-52 w-full border border-[var(--line)] bg-[var(--paper-2)] p-2">
            {confidenceSeries.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={confidenceSeries}>
                  <CartesianGrid stroke={COLOR_TOKENS.line} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="timeLabel"
                    tick={{ fill: COLOR_TOKENS.muted, fontSize: 10 }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: COLOR_TOKENS.muted, fontSize: 10 }}
                    width={34}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: COLOR_TOKENS.paper,
                      borderColor: COLOR_TOKENS.line,
                      borderRadius: '6px',
                      color: COLOR_TOKENS.ink,
                      fontSize: '12px',
                    }}
                    formatter={(val, _name, item) => {
                      const pct = typeof val === 'number' ? val.toFixed(1) : val
                      const lbl = (item?.payload as ConfidencePoint | undefined)
                        ?.label
                      return [`${pct}% (${lbl ?? ''})`, 'Confidence']
                    }}
                  />
                  <ReferenceLine
                    y={thresholdPct}
                    stroke={COLOR_TOKENS.muted}
                    strokeDasharray="4 4"
                  />
                  <Line
                    type="monotone"
                    dataKey="confidencePct"
                    stroke={COLOR_TOKENS.accent}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[var(--muted)]">
                Show a hand in front of the camera to plot live confidence.
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span>Committed log</span>
            <span className="font-mono tabular-nums">{letterCounts.length} unique</span>
          </div>

          {letterCounts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-[var(--line)] pb-3">
              {letterCounts.map(([lbl, count]) => (
                <Chip key={lbl} className="font-mono">
                  {lbl}: {count}
                </Chip>
              ))}
            </div>
          )}

          <div className="max-h-44 flex-1 divide-y divide-[var(--line)] overflow-y-auto border-y border-[var(--line)]">
            {history.length > 0 ? (
              history.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-6 font-mono text-sm font-semibold text-[var(--accent)]">
                      {entry.label}
                    </span>
                    <span className="font-mono text-[var(--muted)]">
                      {entry.timeLabel}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[var(--ink)]">
                    {(entry.confidence * 100).toFixed(1)}%
                  </span>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-[var(--muted)]">
                No signs committed in this session yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </Panel>
  )
}
