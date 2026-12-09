import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import { AlertCircle, Camera, Check, Download, Pause, Play, Search, Trash2 } from 'lucide-react'
import { WordCollectTab } from './WordCollectTab'
import { Badge, Button, GlassCard, ProgressBar, ProgressRing, Tabs } from '../../components/ui'
import {
  apiCollectSamplesBulk,
  apiDeleteLastSamples,
  apiExportSamplesCSV,
} from '../../lib/api'
import { getCameraErrorMessage } from '../../lib/cameraError'
import { getHandLandmarker } from '../../lib/handLandmarker'
import {
  formatAcceptedHands,
  getAcceptedHands,
  getIdealHands,
  isHandCountAccepted,
  isNoneLetter,
  LETTER_LABELS,
} from '../../lib/lettersConfig'
import { normalizeLandmarks, TOTAL_FEATURE_SIZE } from '../../lib/normalize'

const LABELS = LETTER_LABELS

const TARGET_SAMPLE_RATE_HZ = 10
const SAMPLE_INTERVAL_MS = 1000 / TARGET_SAMPLE_RATE_HZ
const FLUSH_THRESHOLD = 50
const DELETE_BATCH_SIZE = 50
const TARGET_SAMPLES_PER_LABEL = 50
const STORAGE_SAMPLES_KEY = 'signsetu_collect_samples_v1'
const STORAGE_SESSION_KEY = 'signsetu_collect_session_v1'

interface StoredSample {
  id: number
  label: string
  session_name: string
  n_hands: number
  features: number[]
  uploaded: boolean
}

function loadStoredSamples(): StoredSample[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_SAMPLES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (s): s is StoredSample =>
        s &&
        typeof s.label === 'string' &&
        typeof s.session_name === 'string' &&
        typeof s.n_hands === 'number' &&
        Array.isArray(s.features) &&
        s.features.length === TOTAL_FEATURE_SIZE
    )
  } catch {
    return []
  }
}

function saveStoredSamples(samples: StoredSample[]): boolean {
  try {
    sessionStorage.setItem(STORAGE_SAMPLES_KEY, JSON.stringify(samples))
    return true
  } catch {
    return false
  }
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  hands: NormalizedLandmark[][],
  width: number,
  height: number
) {
  ctx.clearRect(0, 0, width, height)
  for (const landmarks of hands) {
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
      const a = landmarks[start]
      const b = landmarks[end]
      if (!a || !b) continue
      ctx.moveTo(a.x * width, a.y * height)
      ctx.lineTo(b.x * width, b.y * height)
    }
    ctx.stroke()

    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i]
      ctx.beginPath()
      ctx.arc(lm.x * width, lm.y * height, i === 0 ? 5 : 3.5, 0, Math.PI * 2)
      ctx.fillStyle = i === 0 ? '#c4b5fd' : '#7c3aed'
      ctx.fill()
    }
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

export function CollectPage() {
  const [collectMode, setCollectMode] = useState<'letters' | 'words'>('letters')

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
        <div>
          <Badge tone="accent">Data studio</Badge>
          <h1 className="font-display mt-3 text-3xl font-semibold tracking-[-0.045em] text-white sm:text-4xl">Collect examples.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
            Build labeled sessions for training and evaluation. Camera frames remain on this device.
          </p>
        </div>
        <Tabs<'letters' | 'words'>
          label="Collection mode"
          value={collectMode}
          onChange={setCollectMode}
          items={[
            { id: 'letters' as const, label: 'Letters' },
            { id: 'words' as const, label: 'Words' },
          ]}
        />
      </header>

      <ol aria-label="Collection steps" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {[
          { title: 'Choose mode', detail: 'Letters or word takes' },
          { title: 'Choose label', detail: 'Pick a sign and session' },
          { title: 'Record samples', detail: 'Review counts and export' },
        ].map((step, index) => (
          <li key={step.title}           className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${index === 1 ? 'border-violet-300/20 bg-violet-300/[0.06]' : 'border-white/[0.07] bg-white/[0.025]'}`}>
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-xs font-mono ${index === 1 ? 'border-violet-300/30 bg-violet-300/10 text-violet-100' : 'border-white/10 bg-white/[0.04] text-neutral-400'}`}>
              {index === 0 ? <Check size={14} /> : `0${index + 1}`}
            </span>
            <span>
              <span className="block text-xs font-medium text-neutral-200">{step.title}</span>
              <span className="mt-0.5 block text-[11px] text-neutral-500">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>

      <div>
        {collectMode === 'letters' ? <LetterCollectTab /> : <WordCollectTab />}
      </div>
    </div>
  )
}

function LetterCollectTab() {
  const [sessionName, setSessionName] = useState<string>(() => {
    try {
      return sessionStorage.getItem(STORAGE_SESSION_KEY) || 'default_session'
    } catch {
      return 'default_session'
    }
  })
  const [selectedLabel, setSelectedLabel] = useState<string>('A')
  const [labelSearch, setLabelSearch] = useState<string>('')
  const [isRecording, setIsRecording] = useState<boolean>(false)
  const [samples, setSamples] = useState<StoredSample[]>(() => loadStoredSamples())
  const [nHands, setNHands] = useState<number>(0)
  const [skippedCount, setSkippedCount] = useState<number>(0)
  const [cameraReady, setCameraReady] = useState<boolean>(false)
  const [lastError, setLastError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>('Idle')

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const animationFrameRef = useRef<number>(0)
  const lastSampleTimeRef = useRef<number>(0)
  const samplesRef = useRef<StoredSample[]>(samples)
  const flushingRef = useRef<boolean>(false)
  const nextIdRef = useRef<number>(
    samples.reduce((max, s) => Math.max(max, s.id), 0) + 1
  )

  const isRecordingRef = useRef<boolean>(isRecording)
  const selectedLabelRef = useRef<string>(selectedLabel)
  const sessionNameRef = useRef<string>(sessionName)

  useEffect(() => {
    isRecordingRef.current = isRecording
  }, [isRecording])

  useEffect(() => {
    selectedLabelRef.current = selectedLabel
  }, [selectedLabel])

  useEffect(() => {
    sessionNameRef.current = sessionName
    try {
      sessionStorage.setItem(STORAGE_SESSION_KEY, sessionName)
    } catch {
      // ignore storage failure
    }
  }, [sessionName])

  const updateSamples = useCallback(
    (updater: (prev: StoredSample[]) => StoredSample[]) => {
      setSamples((prev) => {
        const next = updater(prev)
        samplesRef.current = next
        const saved = saveStoredSamples(next)
        if (!saved) {
          setLastError('sessionStorage quota exceeded; keeping samples in memory only.')
        }
        return next
      })
    },
    []
  )

  const flushUnsent = useCallback(async () => {
    if (flushingRef.current) return
    const pending = samplesRef.current.filter((s) => !s.uploaded)
    if (pending.length === 0) return

    flushingRef.current = true
    try {
      const payload = pending.map((s) => ({
        label: s.label,
        session_name: s.session_name,
        n_hands: s.n_hands,
        features: s.features,
        source: 'browser_collect',
      }))
      const result = await apiCollectSamplesBulk(payload)
      if (result && result.created === pending.length) {
        const uploadedIds = new Set(pending.map((s) => s.id))
        updateSamples((prev) =>
          prev.map((s) => (uploadedIds.has(s.id) ? { ...s, uploaded: true } : s))
        )
        setLastError(null)
      }
    } finally {
      flushingRef.current = false
    }
  }, [updateSamples])

  useEffect(() => {
    let active = true
    let stream: MediaStream | null = null
    let lastVideoTime = -1

    async function init() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setLastError('Camera API is not supported in this browser or context.')
        return
      }

      try {
        const [landmarker, mediaStream] = await Promise.all([
          getHandLandmarker(),
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: 'user',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          }),
        ])

        if (!active) {
          mediaStream.getTracks().forEach((t) => t.stop())
          return
        }

        stream = mediaStream
        const video = videoRef.current
        if (!video) return
        video.srcObject = mediaStream
        await video.play()
        if (!active) return
        setCameraReady(true)

        const loop = () => {
          if (!active) return
          const canvas = canvasRef.current
          if (video.readyState >= 2 && canvas) {
            if (
              canvas.width !== video.videoWidth ||
              canvas.height !== video.videoHeight
            ) {
              canvas.width = video.videoWidth
              canvas.height = video.videoHeight
            }

            const now = performance.now()
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime
              // Video frames are raw/unmirrored; CSS scaleX(-1) is visual-only.
              const results = landmarker.detectForVideo(video, now)
              const ctx = canvas.getContext('2d')
              if (ctx) {
                drawOverlay(ctx, results.landmarks, canvas.width, canvas.height)
              }

              const detected = Math.min(results.landmarks.length, 2)
              setNHands(detected)

              if (
                isRecordingRef.current &&
                detected > 0 &&
                now - lastSampleTimeRef.current >= SAMPLE_INTERVAL_MS
              ) {
                lastSampleTimeRef.current = now
                const accepted = isHandCountAccepted(
                  selectedLabelRef.current,
                  detected
                )

                if (!accepted) {
                  setSkippedCount((c) => c + 1)
                } else {
                  const features = normalizeLandmarks(results.landmarks)
                  const rounded = Array.from(features, (v) =>
                    Math.round(v * 1e6) / 1e6
                  )

                  const cleanSession =
                    sessionNameRef.current.trim() || 'default_session'
                  const newSample: StoredSample = {
                    id: nextIdRef.current++,
                    label: selectedLabelRef.current,
                    session_name: cleanSession,
                    n_hands: detected,
                    features: rounded,
                    uploaded: false,
                  }

                  const nextSamples = [...samplesRef.current, newSample]
                  samplesRef.current = nextSamples
                  const saved = saveStoredSamples(nextSamples)
                  if (!saved) {
                    setLastError(
                      'sessionStorage quota exceeded; keeping samples in memory only.'
                    )
                  }
                  setSamples(nextSamples)

                  const unsentNow = nextSamples.filter((s) => !s.uploaded).length
                  if (unsentNow >= FLUSH_THRESHOLD) {
                    void flushUnsent()
                  }
                }
              }
            }
          }

          animationFrameRef.current = requestAnimationFrame(loop)
        }

        animationFrameRef.current = requestAnimationFrame(loop)
      } catch (err) {
        if (!active) return
        setLastError(getCameraErrorMessage(err))
      }
    }

    init()

    return () => {
      active = false
      cancelAnimationFrame(animationFrameRef.current)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [flushUnsent, updateSamples])

  useEffect(() => {
    if (!isRecording) {
      void flushUnsent()
    }
  }, [isRecording, flushUnsent])

  const activeSessionName = sessionName.trim() || 'default_session'

  const sessionSamples = useMemo(
    () => samples.filter((s) => s.session_name === activeSessionName),
    [samples, activeSessionName]
  )

  const unsentCount = useMemo(
    () => sessionSamples.filter((s) => !s.uploaded).length,
    [sessionSamples]
  )

  const perLabelCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const lbl of LABELS) counts[lbl] = 0
    for (const s of sessionSamples) {
      counts[s.label] = (counts[s.label] ?? 0) + 1
    }
    return counts
  }, [sessionSamples])

  const visibleLabels = useMemo(
    () => LABELS.filter((label) => label.toLowerCase().includes(labelSearch.trim().toLowerCase())),
    [labelSearch]
  )

  const acceptedLabel = formatAcceptedHands(selectedLabel)
  const idealHands = getIdealHands(selectedLabel)
  const acceptedSpec = getAcceptedHands(selectedLabel)
  const isNoneSelected = isNoneLetter(selectedLabel)
  const handCountMismatch =
    !isNoneSelected &&
    nHands > 0 &&
    !isHandCountAccepted(selectedLabel, nHands)
  const needsIdealTwoHint =
    Array.isArray(acceptedSpec) &&
    acceptedSpec.includes(1) &&
    acceptedSpec.includes(2) &&
    idealHands === 2 &&
    nHands === 1
  const selectedLabelCount = perLabelCounts[selectedLabel] ?? 0
  const labelGoalProgress = Math.min(1, selectedLabelCount / TARGET_SAMPLES_PER_LABEL)

  const handleDeleteLast = useCallback(async () => {
    const matching = samplesRef.current.filter(
      (s) => s.session_name === activeSessionName
    )
    if (matching.length === 0) {
      setStatusMessage('No samples in current session to delete.')
      return
    }

    const toRemove = matching.slice(-DELETE_BATCH_SIZE)
    const removeIds = new Set(toRemove.map((s) => s.id))
    const uploadedRemovedCount = toRemove.filter((s) => s.uploaded).length

    updateSamples((prev) => prev.filter((s) => !removeIds.has(s.id)))

    if (uploadedRemovedCount > 0) {
      const res = await apiDeleteLastSamples(
        uploadedRemovedCount,
        activeSessionName
      )
      if (res === null) {
        setStatusMessage(
          `Removed ${toRemove.length} local samples (backend offline; ${uploadedRemovedCount} previously sent rows not removed remotely).`
        )
        return
      }
      setStatusMessage(
        `Removed ${toRemove.length} local samples and ${res.deleted} backend samples.`
      )
      return
    }

    setStatusMessage(`Removed ${toRemove.length} unsent samples from session.`)
  }, [activeSessionName, updateSamples])

  const handleDownloadCSV = useCallback(async () => {
    const localSessionRows = samplesRef.current.filter(
      (s) => s.session_name === activeSessionName
    )

    if (localSessionRows.length > 0) {
      const featureHeaders = Array.from(
        { length: TOTAL_FEATURE_SIZE },
        (_, i) => `f${i}`
      )
      const header = ['label', 'session_id', 'n_hands', ...featureHeaders].join(
        ','
      )
      const lines = [header]

      for (const s of localSessionRows) {
        lines.push(
          [
            escapeCsvCell(s.label),
            escapeCsvCell(activeSessionName),
            String(s.n_hands),
            ...s.features.map((v) => String(v)),
          ].join(',')
        )
      }

      const blob = new Blob([lines.join('\n') + '\n'], {
        type: 'text/csv;charset=utf-8;',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `own_samples_${activeSessionName}_${Date.now()}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setStatusMessage(
        `Downloaded ${localSessionRows.length} samples offline CSV (${TOTAL_FEATURE_SIZE} features).`
      )
      return
    }

    const remoteCsv = await apiExportSamplesCSV()
    if (!remoteCsv) {
      setStatusMessage(
        `No local samples for "${activeSessionName}" and backend is offline.`
      )
      return
    }

    const blob = new Blob([remoteCsv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `samples_export_${Date.now()}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    setStatusMessage('Downloaded CSV from backend.')
  }, [activeSessionName])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-neutral-100">
            Letter samples
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            Captures {TOTAL_FEATURE_SIZE}-feature normalized vectors at {TARGET_SAMPLE_RATE_HZ} samples/sec (0-hand frames skipped)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <Badge tone={nHands > 0 ? 'success' : 'neutral'}>Hands: {nHands}</Badge>
          <Badge>Accepted: {acceptedLabel}</Badge>
          <Badge tone="accent">Ideal: {idealHands === 'any' ? 'any' : `${idealHands} hand${idealHands === 2 ? 's' : ''}`}</Badge>
          <Badge tone={skippedCount > 0 ? 'warning' : 'neutral'}>Skipped: {skippedCount}</Badge>
          <Badge>Total: {sessionSamples.length}</Badge>
        </div>
      </div>

      <GlassCard className="p-4 sm:p-5">
        <div className="grid gap-4 xl:grid-cols-[minmax(12rem,1fr)_minmax(11rem,0.8fr)_auto_auto] xl:items-end">
          <div className="flex flex-col gap-1.5">
          <label htmlFor="session-input" className="text-[11px] text-neutral-400">
            <span className="font-medium text-neutral-200">Step 2 · Session ID</span>
          </label>
          <input
            id="session-input"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            placeholder="train_s1"
            className="min-h-10 rounded-xl border border-white/10 bg-black/25 px-3 text-sm text-neutral-100 placeholder:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80"
          />
          <span className="text-[11px] text-neutral-500">Use train_*, val_*, or test_* to identify the split.</span>
        </div>

        <div className="flex min-h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2">
          <span className="text-[11px] text-neutral-500">Selected label</span>
          <span className="font-display text-lg font-semibold text-violet-200">{selectedLabel}</span>
          <span className="text-[11px] text-neutral-400">{selectedLabelCount} samples · {acceptedLabel} hand(s)</span>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2">
          <ProgressRing value={labelGoalProgress} size={48} stroke={4} label={`Session sample goal for ${selectedLabel}`}>
            <span className="font-mono text-[10px] text-neutral-200">{selectedLabelCount}/{TARGET_SAMPLES_PER_LABEL}</span>
          </ProgressRing>
          <div className="min-w-24">
            <div className="text-[11px] font-medium text-neutral-200">Session goal</div>
            <div className="mt-0.5 text-[10px] text-neutral-500">Display only · no auto-stop</div>
            <ProgressBar value={labelGoalProgress * 100} className="mt-2 h-1" />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!cameraReady}
            onClick={() => {
              setIsRecording((prev) => !prev)
              setStatusMessage(
                !isRecording ? `Recording "${selectedLabel}"...` : 'Paused'
              )
            }}
            variant={isRecording ? 'danger' : 'primary'}
            icon={isRecording ? <Pause size={15} /> : <Play size={15} />}
          >
            {isRecording ? 'Stop Recording' : 'Start Recording'}
          </Button>

          <Button
            onClick={() => void handleDeleteLast()}
            disabled={sessionSamples.length === 0}
            icon={<Trash2 size={14} />}
            size="sm"
          >
            Delete {DELETE_BATCH_SIZE}
          </Button>

          <Button
            onClick={() => void handleDownloadCSV()}
            icon={<Download size={14} />}
            size="sm"
          >
            Download CSV
          </Button>
        </div>
        </div>
      </GlassCard>

      {handCountMismatch && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
        >
          <span className="font-semibold">
            {idealHands === 2 ? 'Show both hands' : 'Show only one hand'}
          </span>{' '}
          &mdash; &quot;{selectedLabel}&quot; accepts n_hands = {acceptedLabel},
          currently detected n_hands = {nHands}. Mismatched frames are skipped while
          recording (skipped: {skippedCount}).
        </div>
      )}

      {needsIdealTwoHint && (
        <div className="rounded-xl border border-neutral-700 bg-neutral-900/80 px-4 py-2 text-xs text-neutral-300">
          Hint: &quot;{selectedLabel}&quot; is ideally 2 hands (1 hand is also
          accepted and recorded).
        </div>
      )}

      {isNoneSelected && (
        <div className="rounded-xl border border-violet-500/35 bg-violet-950/25 px-4 py-2.5 text-xs text-violet-200">
          Record relaxed hands, hands moving between letters, half-formed signs,
          fists, open palms, hands entering and leaving the frame.
        </div>
      )}

      {lastError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-300/20 bg-rose-500/[0.08] px-4 py-3 text-sm text-rose-100">
          <AlertCircle size={16} aria-hidden="true" />
          {lastError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 shadow-2xl shadow-black/30">
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              style={{ transform: 'scaleX(-1)' }}
              muted
              playsInline
            />
            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              style={{ transform: 'scaleX(-1)' }}
            />
            {!cameraReady && !lastError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950/80 text-xs text-neutral-300">
                <Camera size={22} className="text-violet-200" aria-hidden="true" />
                <span>Initializing camera and hand landmarker…</span>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-300 border-r-transparent" />
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="glass-surface rounded-xl p-3">
              <div className="text-[11px] text-neutral-400">Session Total</div>
              <div className="text-xl font-bold font-mono text-violet-300 mt-0.5">
                {sessionSamples.length}
              </div>
            </div>
            <div className="glass-surface rounded-xl p-3">
              <div className="text-[11px] text-neutral-400">Unsent Buffer</div>
              <div className="text-xl font-bold font-mono text-neutral-100 mt-0.5">
                {unsentCount}
              </div>
            </div>
            <div className="glass-surface rounded-xl p-3">
              <div className="text-[11px] text-neutral-400">Status</div>
              <div className="text-xs font-medium text-neutral-200 mt-1.5 truncate">
                {statusMessage}
              </div>
            </div>
          </div>
        </div>

        <GlassCard className="lg:col-span-6 space-y-4 p-4 sm:p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-sm font-medium text-neutral-100">Step 2 · Choose a label</h3>
              <p className="mt-1 text-xs text-neutral-500">Counts show samples collected in this session.</p>
            </div>
            <label className="relative block sm:w-56">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" aria-hidden="true" />
              <input
                type="search"
                value={labelSearch}
                onChange={(event) => setLabelSearch(event.target.value)}
                placeholder="Search labels"
                aria-label="Search letter labels"
                className="min-h-9 w-full rounded-lg border border-white/10 bg-black/25 pl-9 pr-3 text-xs text-neutral-100 placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80"
              />
            </label>
          </div>

          {visibleLabels.length > 0 ? (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {visibleLabels.map((l) => {
              const count = perLabelCounts[l] ?? 0
              const pct = Math.min(100, Math.round((count / TARGET_SAMPLES_PER_LABEL) * 100))
              const isSelected = l === selectedLabel
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => setSelectedLabel(l)}
                  aria-pressed={isSelected}
                  aria-label={`${l}, ${count} samples${isSelected ? ', selected' : ''}`}
                  className={`rounded-xl border p-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 cursor-pointer ${isSelected
                    ? 'border-violet-300/40 bg-violet-400/[0.12]'
                    : 'border-white/[0.07] bg-black/20 hover:border-white/20 hover:bg-white/[0.04]'
                    }`}
                >
                  <div className="font-display text-base font-semibold text-neutral-100">{l}</div>
                  <div className="my-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="font-mono text-[10px] text-neutral-400">
                    {count} / {TARGET_SAMPLES_PER_LABEL}
                  </div>
                </button>
              )
            })}
            </div>
          ) : (
            <p className="rounded-xl border border-white/[0.07] bg-black/15 px-4 py-6 text-center text-xs text-neutral-400" role="status">
              No letter labels match “{labelSearch}”.
            </p>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
