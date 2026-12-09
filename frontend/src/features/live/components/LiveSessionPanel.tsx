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
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [history])

  const thresholdPct = Math.round(threshold * 100)

  return (
    <section className="glass-surface relative space-y-5 overflow-hidden rounded-[var(--radius-lg)] p-5 before:pointer-events-none before:absolute before:inset-x-5 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/20 before:to-transparent sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-neutral-100">
            Live Session Monitor
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            Rolling 10-second top confidence trace and in-session committed letters
          </p>
        </div>

        <button
          type="button"
          onClick={onClearSession}
          disabled={!history.length && !confidenceSeries.length}
          className="rounded-lg border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear session
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-white/[0.07] bg-black/20 px-4 py-3">
          <p className="text-xs text-neutral-400">Committed letters</p>
          <p className="text-xl font-semibold font-mono text-neutral-100 mt-1">
            {history.length}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-black/20 px-4 py-3">
          <p className="text-xs text-neutral-400">Avg committed confidence</p>
          <p className="text-xl font-semibold font-mono text-violet-300 mt-1">
            {history.length ? `${(avgCommittedConf * 100).toFixed(1)}%` : '--'}
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-black/20 px-4 py-3">
          <p className="text-xs text-neutral-400">Avg inference time</p>
          <p className="text-xl font-semibold font-mono text-neutral-100 mt-1">
            {avgInferenceMs > 0 ? `${avgInferenceMs.toFixed(1)} ms` : '--'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="flex flex-col rounded-xl border border-white/[0.07] bg-black/20 p-4 lg:col-span-7">
          <div className="flex items-center justify-between text-xs text-neutral-400 mb-3">
            <span>Top Confidence (last 10s)</span>
            <span className="font-mono text-violet-300">
              Threshold: {thresholdPct}%
            </span>
          </div>

          <div className="h-52 w-full">
            {confidenceSeries.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={confidenceSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
                  <XAxis
                    dataKey="timeLabel"
                    tick={{ fill: '#737373', fontSize: 10 }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: '#737373', fontSize: 10 }}
                    width={32}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#171717',
                      borderColor: '#404040',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                    }}
                    formatter={(val, _name, item) => {
                      const pct = typeof val === 'number' ? val.toFixed(1) : val
                      const lbl = (item?.payload as ConfidencePoint | undefined)?.label
                      return [`${pct}% (${lbl ?? ''})`, 'Confidence']
                    }}
                  />
                  <ReferenceLine
                    y={thresholdPct}
                    stroke="#a78bfa"
                    strokeDasharray="4 4"
                  />
                  <Line
                    type="monotone"
                    dataKey="confidencePct"
                    stroke="#8b5cf6"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-neutral-500">
                Show a hand in front of the webcam to stream confidence values...
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-white/[0.07] bg-black/20 p-4 lg:col-span-5">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Session History (newest first)</span>
            <span className="font-mono text-neutral-500">
              {letterCounts.length} unique
            </span>
          </div>

          {letterCounts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-2 border-b border-neutral-800/80">
              {letterCounts.map(([lbl, count]) => (
                <span
                  key={lbl}
                  className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/30 text-xs font-mono text-violet-200"
                >
                  {lbl}: {count}
                </span>
              ))}
            </div>
          )}

          <div className="flex-1 max-h-44 overflow-y-auto space-y-1.5 pr-1">
            {history.length > 0 ? (
              history.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between rounded-lg bg-neutral-900/90 border border-neutral-800/80 px-3 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-semibold text-violet-300 text-sm w-4">
                      {entry.label}
                    </span>
                    <span className="text-neutral-500 font-mono">
                      {entry.timeLabel}
                    </span>
                  </div>
                  <span className="font-mono text-neutral-200">
                    {(entry.confidence * 100).toFixed(1)}%
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-neutral-500 py-8 text-center">
                No letters committed in this session yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
