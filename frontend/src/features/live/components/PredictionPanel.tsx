import { motion, useReducedMotion } from 'framer-motion'
import { Activity, CircleHelp, ShieldCheck } from 'lucide-react'
import type { ClassifierMetadata, Prediction } from '../../../lib/classifier'
import { isNoneLetter, requiresStrictTwoHands } from '../../../lib/lettersConfig'
import type { StablePrediction } from '../../../lib/smoothing'
import { springSoft } from '../../../design/motion'
import { Badge, GlassCard, ProgressBar, ProgressRing, Slider } from '../../../components/ui'

interface PredictionPanelProps {
  modelStatus: 'loading' | 'ready' | 'error'
  modelError?: string
  metadata: ClassifierMetadata | null
  handsDetected: number
  top3: Prediction[]
  stable: StablePrediction | null
  holdProgress: number
  holdMs?: number
  lockedLabel: string | null
  threshold: number
  onThresholdChange: (value: number) => void
  showDebug: boolean
  inferenceMs: number
  featureLength: number
  smootherCount: number
}

export function PredictionPanel({
  modelStatus,
  modelError,
  metadata,
  handsDetected,
  top3,
  stable,
  holdProgress,
  holdMs = 700,
  lockedLabel,
  threshold,
  onThresholdChange,
  showDebug,
  inferenceMs,
  featureLength,
  smootherCount,
}: PredictionPanelProps) {
  const reducedMotion = useReducedMotion()
  const activeTop = handsDetected > 0 ? top3[0] : undefined
  const rawDisplayLabel =
    handsDetected === 0 ? '--' : (stable?.label ?? activeTop?.label ?? '--')
  const isNoSign = handsDetected > 0 && isNoneLetter(rawDisplayLabel)
  const displayLetter = isNoSign ? 'No sign' : rawDisplayLabel
  const displayConfidence =
    handsDetected === 0
      ? 0
      : (stable?.confidence ?? activeTop?.confidence ?? 0)
  const needsTwoHandsHint =
    handsDetected === 1 &&
    !isNoSign &&
    rawDisplayLabel !== '--' &&
    requiresStrictTwoHands(rawDisplayLabel)

  let statusNote = 'Show one or both hands to classify'
  if (modelStatus === 'loading') {
    statusNote = 'Loading recognition model…'
  } else if (modelStatus === 'error') {
    statusNote = modelError || 'The recognition model could not be loaded.'
  } else if (handsDetected > 0) {
    if (isNoSign) {
      statusNote = 'No sign detected'
    } else if (needsTwoHandsHint) {
      statusNote = 'This sign needs both hands'
    } else if (lockedLabel && stable?.label === lockedLabel) {
      statusNote = `Committed “${lockedLabel}” · lower or change your hand`
    } else if (stable) {
      statusNote = `Holding “${stable.label}” · keep steady`
    } else if (activeTop) {
      statusNote = 'Stabilizing prediction…'
    }
  }

  return (
    <GlassCard className="flex h-full flex-col gap-6 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-semibold tracking-tight text-white">Recognition</h2>
            <CircleHelp className="text-neutral-500" size={14} aria-hidden="true" />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">{statusNote}</p>
        </div>
        <Badge
          tone={modelStatus === 'ready' ? 'success' : modelStatus === 'error' ? 'error' : 'neutral'}
          className="shrink-0"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${modelStatus === 'ready' ? 'bg-emerald-300' : modelStatus === 'error' ? 'bg-rose-300' : 'bg-neutral-500'}`} />
          {modelStatus === 'ready' && metadata
            ? `${metadata.numClasses} classes`
            : modelStatus === 'error'
              ? 'Model error'
              : 'Loading'}
        </Badge>
      </div>

      <div className="flex items-center gap-4 sm:gap-5">
        <motion.div
          key={displayLetter}
          initial={reducedMotion ? false : { opacity: 0.5, scale: 0.84, y: 4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={springSoft}
          aria-live="polite"
          aria-atomic="true"
          className={`font-display grid h-24 w-24 shrink-0 place-items-center rounded-[1.4rem] border text-center transition-colors sm:h-28 sm:w-28 ${
            isNoSign
              ? 'border-white/[0.08] bg-black/20 px-2 text-base font-medium text-neutral-400'
              : stable
                ? 'border-violet-300/25 bg-gradient-to-br from-violet-400/20 to-cyan-300/[0.07] text-5xl font-semibold text-white shadow-[0_0_40px_rgb(139_92_246/13%)] sm:text-6xl'
                : 'border-white/[0.08] bg-black/20 text-5xl font-medium text-neutral-500 sm:text-6xl'
          }`}
        >
          {displayLetter}
        </motion.div>
        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-neutral-400">Confidence</span>
            <span className="font-mono text-sm text-neutral-100">{(displayConfidence * 100).toFixed(1)}%</span>
          </div>
          <div className="relative">
            <ProgressBar value={displayConfidence * 100} color={displayConfidence >= threshold ? 'from-violet-400 to-cyan-300' : 'from-neutral-500 to-neutral-400'} />
            <span
              className="absolute -top-1.5 h-5 w-px bg-white/70"
              style={{ left: `${threshold * 100}%` }}
              title={`Threshold: ${Math.round(threshold * 100)}%`}
            />
          </div>
          <div className="flex items-center gap-2 text-[11px] text-neutral-500">
            <Activity size={13} className="text-violet-300" />
            {stable ? 'Prediction is stable' : 'Stabilizing prediction'}
          </div>
        </div>
      </div>

      {needsTwoHandsHint && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2.5 text-xs text-amber-100">
          <ShieldCheck size={15} />
          Show both hands to confirm “{displayLetter}”.
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Top candidates</h3>
          <span className="text-[10px] text-neutral-600">Live ranking</span>
        </div>
        {handsDetected > 0 && top3.length ? (
          <div className="space-y-3" aria-live="polite">
            {top3.map((item, index) => (
              <motion.div
                key={item.label}
                layout={!reducedMotion}
                initial={reducedMotion ? false : { opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...springSoft, delay: reducedMotion ? 0 : index * 0.035 }}
                className="space-y-1.5"
              >
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className={index === 0 ? 'font-medium text-neutral-100' : 'text-neutral-400'}>
                    <span className="mr-2 font-mono text-neutral-600">0{index + 1}</span>
                    {isNoneLetter(item.label) ? 'No sign' : item.label}
                  </span>
                  <span className="font-mono text-neutral-300">{(item.confidence * 100).toFixed(1)}%</span>
                </div>
                <ProgressBar
                  value={item.confidence * 100}
                  className="h-1.5"
                  color={index === 0 ? 'from-violet-400 to-cyan-300' : 'from-white/30 to-white/10'}
                />
              </motion.div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-white/[0.08] px-3 py-4 text-xs text-neutral-500">
            {modelStatus === 'error' ? 'Model unavailable — check the error above.' : 'Show a hand to see live candidate signs.'}
          </p>
        )}
      </div>

      <div className="mt-auto flex items-center gap-4 border-t border-white/[0.07] pt-5">
        <ProgressRing value={isNoSign ? 0 : holdProgress} size={62} stroke={4} label="Hold to commit progress">
          <span className="font-mono text-[10px] text-neutral-200">{Math.round((isNoSign ? 0 : holdProgress) * 100)}%</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-neutral-200">Hold to commit</p>
          <p className="mt-1 text-[11px] text-neutral-500">
            {isNoSign ? 'No sign resets the hold timer' : `Keep the same sign steady for ${(holdMs / 1000).toFixed(1)} seconds`}
          </p>
        </div>
        <div className="w-[38%] min-w-28">
          <Slider
            label="Stability"
            value={threshold}
            min={0.5}
            max={0.95}
            step={0.05}
            onChange={onThresholdChange}
          />
        </div>
      </div>

      {showDebug && (
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.07] bg-black/20 p-3 font-mono text-[10px] text-neutral-400">
          <span>Feature vector</span><span className="text-right text-neutral-200">{featureLength}</span>
          <span>Model input</span><span className="text-right text-neutral-200">{metadata?.inputSize ?? 'dynamic'}</span>
          <span>Inference</span><span className="text-right text-neutral-200">{inferenceMs.toFixed(2)} ms</span>
          <span>Smoothing window</span><span className="text-right text-neutral-200">{smootherCount} / 12</span>
        </div>
      )}
    </GlassCard>
  )
}
