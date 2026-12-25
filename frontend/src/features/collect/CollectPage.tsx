import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import {
  Camera,
  DownloadSimple,
  MagnifyingGlass,
  Pause,
  Play,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react'
import { COLOR_TOKENS } from '../../design/tokens'
import { WordCollectTab } from './WordCollectTab'
import {
  Button,
  Chip,
  Panel,
  ProgressBar,
  ProgressRing,
  Tabs,
} from '../../components/ui'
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
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const safe: StoredSample[] = []
    for (const s of parsed) {
      if (
        s &&
        typeof s === 'object' &&
        !Array.isArray(s) &&
        typeof (s as StoredSample).id === 'number' &&
        Number.isFinite((s as StoredSample).id) &&
        typeof (s as StoredSample).label === 'string' &&
        typeof (s as StoredSample).session_name === 'string' &&
        typeof (s as StoredSample).n_hands === 'number' &&
        Number.isFinite((s as StoredSample).n_hands) &&
        (s as StoredSample).n_hands >= 0 &&
        (s as StoredSample).n_hands <= 2 &&
        typeof (s as StoredSample).uploaded === 'boolean' &&
        Array.isArray((s as StoredSample).features) &&
        (s as StoredSample).features.length === TOTAL_FEATURE_SIZE &&
        (s as StoredSample).features.every(
          (v: unknown) => typeof v === 'number' && Number.isFinite(v)
        )
      ) {
        const item = s as StoredSample
        safe.push({
          id: item.id,
          label: item.label,
          session_name: item.session_name,
          n_hands: item.n_hands,
          features: [...item.features],
          uploaded: item.uploaded,
        })
      }
    }
    return safe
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

/**
 * Renders hand landmarks outside React state in two tones: accent (hand 1) and paper (hand 2).
 */
function drawOverlay(
  ctx: CanvasRenderingContext2D,
  hands: NormalizedLandmark[][],
  width: number,
  height: number
) {
  ctx.clearRect(0, 0, width, height)
  const tones = [COLOR_TOKENS.accent, COLOR_TOKENS.paper]

  for (const [handIdx, landmarks] of hands.entries()) {
    const tone = tones[handIdx % tones.length]
    ctx.strokeStyle = tone
    ctx.fillStyle = tone
    ctx.lineWidth = 1.5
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
      ctx.arc(lm.x * width, lm.y * height, i === 0 ? 3.5 : 2.25, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function escapeCsvCell(value: string): string {
  const formulaSafe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replaceAll('"', '""')}"`
  }
  return formulaSafe
}

export function CollectPage() {
  const [collectMode, setCollectMode] = useState<'letters' | 'words'>('letters')

  return (
    <div className="space-y-8">
      {/* Step 1: Mode header */}
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--line)] pb-6 md:flex-row md:items-end">
        <div className="space-y-2">
          <Chip>Step 1 · Collection mode</Chip>
          <h1 className="font-display text-3xl font-semibold text-[var(--ink)] sm:text-4xl">
            Collect labeled samples
          </h1>
          <p className="max-w-2xl text-sm text-[var(--ink-2)]">
            Record hand geometry locally and export clean CSV sessions. Camera video never leaves your device.
          </p>
        </div>

        <Tabs<'letters' | 'words'>
          label="Step 1 · Mode"
          value={collectMode}
          onChange={setCollectMode}
          items={[
            { id: 'letters', label: 'Letters' },
            { id: 'words', label: 'Words' },
          ]}
        />
      </header>

      <ol
        aria-label="Collection steps"
        className="grid grid-cols-1 divide-y divide-[var(--line)] border border-[var(--line)] bg-[var(--paper-2)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        {[
          { step: '01', title: 'Mode', detail: collectMode === 'letters' ? 'Static letters (131 features)' : 'Dynamic words (30 x 135)' },
          { step: '02', title: 'Label', detail: 'Search and pick a target sign' },
          { step: '03', title: 'Session and record', detail: 'Name split, record, export CSV' },
        ].map((item) => (
          <li key={item.step} className="flex items-baseline gap-3 px-4 py-3">
            <span className="font-mono text-xs font-semibold text-[var(--accent)]">
              {item.step}
            </span>
            <div>
              <span className="text-sm font-medium text-[var(--ink)]">{item.title}</span>
              <span className="ml-2 text-xs text-[var(--muted)]">{item.detail}</span>
            </div>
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
  const [cameraRetryCount, setCameraRetryCount] = useState<number>(0)
  const [lastError, setLastError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string>('Idle')

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const animationFrameRef = useRef<number>(0)
  const lastSampleTimeRef = useRef<number>(0)
  const samplesRef = useRef<StoredSample[]>(samples)
  const flushingRef = useRef<boolean>(false)
  const overlayClearRef = useRef<boolean>(true)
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
    let stoppedByHidden = false
    let failed = false

    const stopMediaTracks = () => {
      cancelAnimationFrame(animationFrameRef.current)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
        stream = null
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
    }

    async function init() {
      if (!navigator.mediaDevices?.getUserMedia) {
        failed = true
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
              overlayClearRef.current = true
            }

            const now = performance.now()
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime
              // Video frames are raw/unmirrored; CSS scaleX(-1) is visual-only.
              const results = landmarker.detectForVideo(video, now)
              const ctx = canvas.getContext('2d')
              if (ctx) {
                if (results.landmarks.length > 0) {
                  drawOverlay(ctx, results.landmarks, canvas.width, canvas.height)
                  overlayClearRef.current = false
                } else if (!overlayClearRef.current) {
                  ctx.clearRect(0, 0, canvas.width, canvas.height)
                  overlayClearRef.current = true
                }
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
        failed = true
        stopMediaTracks()
        setLastError(getCameraErrorMessage(err))
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (active && !failed) {
          active = false
          stoppedByHidden = true
          isRecordingRef.current = false
          setIsRecording(false)
          setCameraReady(false)
          stopMediaTracks()
        }
      } else if (stoppedByHidden) {
        stoppedByHidden = false
        setCameraRetryCount((c) => c + 1)
      }
    }

    const onPageHide = () => {
      active = false
      stopMediaTracks()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)

    if (document.hidden) {
      stoppedByHidden = true
    } else {
      void init()
    }

    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      stopMediaTracks()
    }
  }, [flushUnsent, updateSamples, cameraRetryCount])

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
    () =>
      LABELS.filter((label) =>
        label.toLowerCase().includes(labelSearch.trim().toLowerCase())
      ),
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
        `Downloaded ${localSessionRows.length} samples (${TOTAL_FEATURE_SIZE + 3} columns).`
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
    <div className="space-y-6">
      {/* Step 2: Label grid */}
      <Panel surface="paper" className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--line)] pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
              Step 2 · Choose a label
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-2)]">
              Counts below reflect samples collected in session{' '}
              <span className="font-mono text-[var(--ink)]">{activeSessionName}</span>.
            </p>
          </div>
          <label className="relative block sm:w-60">
            <MagnifyingGlass
              size={15}
              weight="regular"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={labelSearch}
              onChange={(event) => setLabelSearch(event.target.value)}
              placeholder="Search A-Z or NONE"
              aria-label="Search letter labels"
              className="min-h-9 w-full rounded-[var(--radius-input)] border border-[var(--line)] bg-[var(--paper-2)] pl-9 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            />
          </label>
        </div>

        {visibleLabels.length > 0 ? (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7 lg:grid-cols-9">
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
                  className={`cursor-pointer rounded-[var(--radius-chip)] border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--paper-2)] ring-1 ring-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--paper)] hover:border-[var(--ink)]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1">
                    <span
                      className={`font-display text-sm font-semibold ${
                        isSelected ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {l}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      {count}
                    </span>
                  </div>
                  <div className="mt-2 h-0.5 w-full overflow-hidden bg-[var(--line)]">
                    <div
                      className="h-full bg-[var(--accent)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              )
            })}
          </div>
        ) : (
          <p
            className="border-y border-[var(--line)] py-6 text-center text-xs text-[var(--muted)]"
            role="status"
          >
            No letter labels match &ldquo;{labelSearch}&rdquo;.
          </p>
        )}

        {isNoneSelected && (
          <div className="rounded-[var(--radius-chip)] border border-[var(--line)] bg-[var(--paper-2)] px-4 py-3 text-xs text-[var(--ink)]">
            Record relaxed hands, hands moving between letters, half-formed signs,
            fists, open palms, hands entering and leaving the frame.
          </div>
        )}
      </Panel>

      {/* Step 3: Session ID + Recording panel + camera stage */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <Panel surface="paper" className="space-y-5 p-5 sm:p-6">
            <div className="border-b border-[var(--line)] pb-4">
              <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                Step 3 · Session ID and recording
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-2)]">
                Captures {TOTAL_FEATURE_SIZE}-feature vectors at {TARGET_SAMPLE_RATE_HZ} Hz (CSV has 134 columns: label, session_id, n_hands, f0..f130).
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="session-input"
                className="block text-xs font-medium text-[var(--ink)]"
              >
                Session ID
              </label>
              <input
                id="session-input"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                placeholder="train_s1"
                className="min-h-10 w-full rounded-[var(--radius-input)] border border-[var(--line)] bg-[var(--paper-2)] px-3 font-mono text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              />
              <p className="text-xs text-[var(--muted)]">
                Use <code className="font-mono text-[var(--ink)]">train_*</code>,{' '}
                <code className="font-mono text-[var(--ink)]">val_*</code>, or{' '}
                <code className="font-mono text-[var(--ink)]">test_*</code> prefixes so training, validation, and held-out test sessions stay separate.
              </p>
            </div>

            {/* Progress ring + accepted-hands metadata */}
            <div className="flex flex-wrap items-center gap-4 border-y border-[var(--line)] py-4">
              <ProgressRing
                value={labelGoalProgress}
                size={68}
                stroke={4}
                tone="accent"
                label={`Session sample target for ${selectedLabel}`}
              >
                {selectedLabelCount}/{TARGET_SAMPLES_PER_LABEL}
              </ProgressRing>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone="accent">Selected: {selectedLabel}</Chip>
                  <Chip>
                    Accepted hands: {acceptedLabel}
                  </Chip>
                  <Chip>
                    Ideal: {idealHands === 'any' ? 'any' : `${idealHands} hand${idealHands === 2 ? 's' : ''}`}
                  </Chip>
                </div>
                <ProgressBar
                  value={labelGoalProgress * 100}
                  label="Target sample progress"
                />
              </div>
            </div>

            {/* Live telemetry counters */}
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-[var(--muted)]">Live n_hands</dt>
                <dd className="font-mono mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
                  {nHands}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Skipped</dt>
                <dd
                  className={`font-mono mt-1 text-lg font-semibold tabular-nums ${
                    skippedCount > 0 ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
                  }`}
                >
                  {skippedCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Session total</dt>
                <dd className="font-mono mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
                  {sessionSamples.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Unsent</dt>
                <dd className="font-mono mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
                  {unsentCount}
                </dd>
              </div>
            </dl>

            {handCountMismatch && (
              <div
                role="status"
                className="rounded-[var(--radius-chip)] border border-[var(--err)] bg-[var(--paper-2)] px-3.5 py-2.5 text-xs text-[var(--ink)]"
              >
                <span className="font-semibold text-[var(--err)]">
                  {idealHands === 2 ? 'Show both hands.' : 'Show only one hand.'}
                </span>{' '}
                &ldquo;{selectedLabel}&rdquo; accepts n_hands = {acceptedLabel}, detected {nHands}. Mismatched frames are skipped (skipped: {skippedCount}).
              </div>
            )}

            {needsIdealTwoHint && (
              <p className="rounded-[var(--radius-chip)] border border-[var(--line)] bg-[var(--paper-2)] px-3.5 py-2 text-xs text-[var(--ink-2)]">
                Hint: &ldquo;{selectedLabel}&rdquo; is ideally 2 hands (1 hand is also accepted and recorded).
              </p>
            )}

            {lastError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-[var(--radius-chip)] border border-[var(--err)] bg-[var(--paper-2)] px-3.5 py-2.5 text-xs text-[var(--err)]"
              >
                <WarningCircle size={15} weight="regular" aria-hidden="true" />
                <span>{lastError}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 pt-1">
              <Button
                disabled={!cameraReady}
                onClick={() => {
                  setIsRecording((prev) => !prev)
                  setStatusMessage(
                    !isRecording ? `Recording "${selectedLabel}"` : 'Stopped'
                  )
                }}
                variant={isRecording ? 'danger' : 'primary'}
                icon={
                  isRecording ? (
                    <Pause size={15} weight="regular" />
                  ) : (
                    <Play size={15} weight="regular" />
                  )
                }
              >
                {isRecording ? 'Stop' : 'Start'}
              </Button>

              <Button
                variant="secondary"
                onClick={() => void handleDownloadCSV()}
                icon={<DownloadSimple size={15} weight="regular" />}
              >
                Download CSV
              </Button>

              <Button
                variant="ghost"
                onClick={() => void handleDeleteLast()}
                disabled={sessionSamples.length === 0}
                icon={<Trash size={15} weight="regular" />}
              >
                Delete {DELETE_BATCH_SIZE}
              </Button>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-6">
          <div className="border border-[var(--line)] bg-[var(--stage)]">
            <div className="relative aspect-video w-full overflow-hidden bg-[var(--stage)]">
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
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--paper)] text-xs text-[var(--ink)]">
                  <Camera size={22} weight="regular" aria-hidden="true" />
                  <span>Initializing camera and hand landmarker...</span>
                </div>
              )}
              {cameraReady && isRecording && (
                <div className="absolute left-3 top-3 border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--paper)]">
                  REC · {selectedLabel}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ink-2)] bg-[var(--stage)] px-4 py-2.5 font-mono text-xs tabular-nums text-[var(--paper)]">
              <span>Hands: {nHands} · Accepted: {acceptedLabel}</span>
              <span className="text-[var(--line)]">{statusMessage}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
