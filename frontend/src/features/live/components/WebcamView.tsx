import { useCallback, useEffect, useRef, useState } from 'react'
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import {
  ArrowsClockwise,
  Camera,
  CameraSlash,
  WarningCircle,
} from '@phosphor-icons/react'
import { COLOR_TOKENS } from '../../../design/tokens'
import { getCameraErrorMessage } from '../../../lib/cameraError'
import { getHandLandmarker, resetHandLandmarker } from '../../../lib/handLandmarker'
import { normalizeLandmarks } from '../../../lib/normalize'
import { Button, EmptyState, Logo } from '../../../components/ui'

interface WebcamViewProps {
  onFeatures?: (features: Float32Array, handsDetected: number) => void
  onLandmarks?: (landmarks: NormalizedLandmark[][], handsDetected: number) => void
  onStatusChange?: (status: CameraStatus) => void
  mirrorView?: boolean
  showLandmarks?: boolean
  committing?: boolean
  modelStatus?: 'loading' | 'ready' | 'error'
  isFirstLoad?: boolean
}

type CameraStatus = 'loading' | 'ready' | 'error'
type StartupFailureKind = 'camera' | 'model'
type ErrorCategory =
  | 'permission-denied'
  | 'no-camera'
  | 'camera-in-use'
  | 'camera'
  | 'tracker'

class StartupError extends Error {
  readonly kind: StartupFailureKind
  readonly originalError: unknown

  constructor(kind: StartupFailureKind, originalError: unknown) {
    super(
      originalError instanceof Error
        ? originalError.message
        : String(originalError)
    )
    this.name = 'StartupError'
    this.kind = kind
    this.originalError = originalError
  }
}

function classifyErrorCategory(
  kind: StartupFailureKind,
  originalError: unknown
): ErrorCategory {
  if (kind === 'model') return 'tracker'
  if (originalError instanceof DOMException) {
    if (
      originalError.name === 'NotAllowedError' ||
      originalError.name === 'PermissionDeniedError'
    ) {
      return 'permission-denied'
    }
    if (
      originalError.name === 'NotFoundError' ||
      originalError.name === 'DevicesNotFoundError'
    ) {
      return 'no-camera'
    }
    if (
      originalError.name === 'NotReadableError' ||
      originalError.name === 'TrackStartError'
    ) {
      return 'camera-in-use'
    }
  }
  return 'camera'
}

/**
 * Draws detected hand landmarks directly on the overlay canvas outside React state.
 * Hand 1 uses the brand accent tone; Hand 2 uses the warm paper tone.
 */
function drawHandOverlay(
  ctx: CanvasRenderingContext2D,
  hands: NormalizedLandmark[][],
  width: number,
  height: number
) {
  ctx.clearRect(0, 0, width, height)

  const tones = [COLOR_TOKENS.accent, COLOR_TOKENS.paper]

  for (const [handIndex, landmarks] of hands.entries()) {
    const tone = tones[handIndex % tones.length]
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

export function WebcamView({
  onFeatures,
  onLandmarks,
  onStatusChange,
  mirrorView = true,
  showLandmarks = true,
  committing = false,
  modelStatus = 'ready',
  isFirstLoad = false,
}: WebcamViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const onFeaturesRef = useRef(onFeatures)
  const onLandmarksRef = useRef(onLandmarks)
  const onStatusChangeRef = useRef(onStatusChange)
  const showLandmarksRef = useRef(showLandmarks)
  const displayedHandsRef = useRef(0)
  const overlayIsClearRef = useRef(true)

  useEffect(() => {
    onFeaturesRef.current = onFeatures
  }, [onFeatures])

  useEffect(() => {
    onLandmarksRef.current = onLandmarks
  }, [onLandmarks])

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange
  }, [onStatusChange])

  useEffect(() => {
    showLandmarksRef.current = showLandmarks
  }, [showLandmarks])

  const [status, setStatus] = useState<CameraStatus>('loading')
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [errorCategory, setErrorCategory] = useState<ErrorCategory>('camera')
  const [loadingCamera, setLoadingCamera] = useState<boolean>(true)
  const [loadingLandmarker, setLoadingLandmarker] = useState<boolean>(true)
  const [fps, setFps] = useState<number>(0)
  const [handsDetected, setHandsDetected] = useState<number>(0)
  const [retryCount, setRetryCount] = useState<number>(0)

  useEffect(() => {
    onStatusChangeRef.current?.(status)
  }, [status])

  const handleRetry = useCallback(() => {
    setRetryCount((c) => c + 1)
  }, [])

  useEffect(() => {
    let active = true
    let animationFrameId = 0
    let stream: MediaStream | null = null
    let lastVideoTime = -1
    let frameCounter = 0
    let fpsWindowStart = performance.now()
    let stoppedByHidden = false
    let failed = false

    const stopMediaTracks = () => {
      cancelAnimationFrame(animationFrameId)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
        stream = null
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
    }

    async function start() {
      setStatus('loading')
      setErrorMessage('')
      setLoadingCamera(true)
      setLoadingLandmarker(true)
      displayedHandsRef.current = 0
      setHandsDetected((previous) => (previous === 0 ? previous : 0))
      setFps(0)

      if (!navigator.mediaDevices?.getUserMedia) {
        failed = true
        setErrorCategory('no-camera')
        setStatus('error')
        setErrorMessage('Camera API is not supported in this browser or context.')
        return
      }

      try {
        const [landmarker, mediaStream] = await Promise.all([
          getHandLandmarker().then(
            (loadedLandmarker) => {
              if (active) setLoadingLandmarker(false)
              return loadedLandmarker
            },
            (err: unknown) => {
              throw new StartupError('model', err)
            }
          ),
          navigator.mediaDevices
            .getUserMedia({
              video: {
                facingMode: 'user',
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            })
            .then(
              (loadedStream) => {
                if (!active) {
                  loadedStream.getTracks().forEach((track) => track.stop())
                } else {
                  stream = loadedStream
                  setLoadingCamera(false)
                }
                return loadedStream
              },
              (err: unknown) => {
                throw new StartupError('camera', err)
              }
            ),
        ])

        if (!active) {
          mediaStream.getTracks().forEach((t) => t.stop())
          return
        }

        stream = mediaStream
        const video = videoRef.current
        if (!video) {
          throw new StartupError(
            'camera',
            new Error('Camera preview is unavailable.')
          )
        }

        video.srcObject = mediaStream
        await video.play()

        if (!active) return
        setStatus('ready')

        const renderFrame = () => {
          if (!active) return

          const canvas = canvasRef.current
          if (video.readyState >= 2 && canvas) {
            let canvasResized = false
            if (
              canvas.width !== video.videoWidth ||
              canvas.height !== video.videoHeight
            ) {
              canvas.width = video.videoWidth
              canvas.height = video.videoHeight
              canvasResized = true
            }
            if (canvasResized) {
              overlayIsClearRef.current = true
            }

            const now = performance.now()
            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime
              let landmarks: NormalizedLandmark[][]
              try {
                landmarks = landmarker.detectForVideo(video, now).landmarks
              } catch (err) {
                if (!active) return
                active = false
                failed = true
                stopMediaTracks()
                try {
                  resetHandLandmarker(landmarker)
                } catch (resetError) {
                  console.error('Failed to reset the hand tracker:', resetError)
                }
                setErrorCategory('tracker')
                setErrorMessage(
                  `Hand tracking stopped unexpectedly: ${
                    err instanceof Error ? err.message : String(err)
                  }`
                )
                setStatus('error')
                return
              }

              const ctx = canvas.getContext('2d')
              if (ctx) {
                if (showLandmarksRef.current && landmarks.length > 0) {
                  drawHandOverlay(ctx, landmarks, canvas.width, canvas.height)
                  overlayIsClearRef.current = false
                } else if (!overlayIsClearRef.current) {
                  ctx.clearRect(0, 0, canvas.width, canvas.height)
                  overlayIsClearRef.current = true
                }
              }

              const detected = Math.min(landmarks.length, 2)
              if (displayedHandsRef.current !== detected) {
                displayedHandsRef.current = detected
                setHandsDetected(detected)
              }

              if (onFeaturesRef.current) {
                const features = normalizeLandmarks(landmarks)
                onFeaturesRef.current(features, detected)
              }

              if (onLandmarksRef.current) {
                onLandmarksRef.current(landmarks, detected)
              }

              frameCounter += 1
              const elapsed = now - fpsWindowStart
              if (elapsed >= 500) {
                setFps(Math.round((frameCounter * 1000) / elapsed))
                frameCounter = 0
                fpsWindowStart = now
              }
            }
          }

          animationFrameId = requestAnimationFrame(renderFrame)
        }

        animationFrameId = requestAnimationFrame(renderFrame)
      } catch (err) {
        if (!active) return
        active = false
        failed = true
        stopMediaTracks()
        const startupError =
          err instanceof StartupError ? err : new StartupError('camera', err)
        const category = classifyErrorCategory(
          startupError.kind,
          startupError.originalError
        )
        setErrorCategory(category)
        setStatus('error')
        setErrorMessage(
          startupError.kind === 'model'
            ? `Hand tracking model failed to load: ${startupError.message}`
            : getCameraErrorMessage(startupError.originalError)
        )
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (active && !failed) {
          active = false
          stoppedByHidden = true
          stopMediaTracks()
        }
      } else if (stoppedByHidden) {
        stoppedByHidden = false
        setRetryCount((c) => c + 1)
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
      void start()
    }

    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      stopMediaTracks()
    }
  }, [retryCount])

  const stagedLabel = loadingCamera
    ? 'Waiting for camera'
    : loadingLandmarker
      ? 'Loading hand tracker'
      : modelStatus === 'loading'
        ? 'Loading classifier'
        : 'Starting camera preview'

  const errorDetails: Record<
    ErrorCategory,
    { title: string; icon: typeof Camera }
  > = {
    'permission-denied': { title: 'Camera permission denied', icon: CameraSlash },
    'no-camera': { title: 'No camera found', icon: CameraSlash },
    'camera-in-use': { title: 'Camera is in use elsewhere', icon: Camera },
    camera: { title: 'Camera unavailable', icon: Camera },
    tracker: { title: 'Hand tracker unavailable', icon: WarningCircle },
  }

  const ErrorIcon = errorDetails[errorCategory].icon

  return (
    <div className="w-full border border-[var(--line)] bg-[var(--stage)]">
      <div className="relative aspect-video w-full overflow-hidden bg-[var(--stage)]">
        <video
          ref={videoRef}
          playsInline
          muted
          aria-label="Live camera preview"
          className={`h-full w-full object-cover transition-opacity duration-200 ${
            status === 'ready' ? 'opacity-100' : 'opacity-20'
          }`}
          style={{ transform: mirrorView ? 'scaleX(-1)' : 'none' }}
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ transform: mirrorView ? 'scaleX(-1)' : 'none' }}
        />

        {status === 'ready' && handsDetected === 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
            <span className="bg-[#121110]/85 px-3 py-1.5 font-sans text-xs text-[var(--paper)]">
              Show one or both hands
            </span>
          </div>
        )}

        {status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--paper)] p-6">
            <div className="w-full max-w-sm space-y-5 text-center">
              {isFirstLoad && (
                <div className="flex justify-center">
                  <Logo variant="mark" size="lg" alt="SignSetu" clearSpace />
                </div>
              )}
              <div className="space-y-1">
                <p className="font-display text-lg font-semibold text-[var(--ink)]">
                  {stagedLabel}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {isFirstLoad
                    ? 'First load downloads about 15 MB (around 17 seconds). Later visits load from browser cache.'
                    : 'Your video stays on this device.'}
                </p>
              </div>
              <ol className="space-y-2 border-t border-[var(--line)] pt-4 text-left font-mono text-xs">
                {[
                  { label: 'Waiting for camera', done: !loadingCamera },
                  { label: 'Loading hand tracker', done: !loadingLandmarker },
                  { label: 'Loading classifier', done: modelStatus === 'ready' },
                ].map((step) => (
                  <li
                    key={step.label}
                    className={`flex items-center justify-between ${
                      step.done ? 'text-[var(--ink)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    <span>{step.label}</span>
                    <span className={step.done ? 'text-[var(--ok)]' : 'text-[var(--muted)]'}>
                      {step.done ? 'Ready' : '...'}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 grid place-items-center bg-[var(--stage)] p-6">
            <EmptyState
              surface="stage"
              icon={<ErrorIcon size={22} weight="regular" />}
              title={errorDetails[errorCategory].title}
              description={errorMessage}
              action={
                <Button
                  variant="primary"
                  icon={<ArrowsClockwise size={15} weight="regular" />}
                  onClick={handleRetry}
                >
                  Retry
                </Button>
              }
            />
          </div>
        )}
      </div>

      {/* Solid ink bottom strip (no blur) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ink-2)] bg-[var(--stage)] px-4 py-2.5 font-mono text-xs tabular-nums text-[var(--paper)]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                status !== 'ready'
                  ? 'bg-[var(--muted)]'
                  : committing
                    ? 'bg-[var(--accent)]'
                    : handsDetected > 0
                      ? 'bg-[var(--ok)]'
                      : 'bg-[var(--muted)]'
              }`}
            />
            <span>Hands: {handsDetected}</span>
          </span>
          <span>{fps} FPS</span>
        </div>
        <div className="text-[11px] text-[var(--line)]">
          {status === 'loading' && stagedLabel}
          {status === 'ready' && (mirrorView ? 'Selfie mirrored' : 'Camera view')}
          {status === 'error' && errorDetails[errorCategory].title}
        </div>
      </div>
    </div>
  )
}
