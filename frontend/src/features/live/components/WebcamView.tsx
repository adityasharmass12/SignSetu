import { useCallback, useEffect, useRef, useState } from 'react'
import { HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import { AlertTriangle, Camera, RefreshCw } from 'lucide-react'
import { getCameraErrorMessage } from '../../../lib/cameraError'
import { getHandLandmarker, resetHandLandmarker } from '../../../lib/handLandmarker'
import { normalizeLandmarks } from '../../../lib/normalize'
import { Badge, Button, EmptyState } from '../../../components/ui'

interface WebcamViewProps {
  onFeatures?: (features: Float32Array, handsDetected: number) => void
  onLandmarks?: (landmarks: NormalizedLandmark[][], handsDetected: number) => void
  onStatusChange?: (status: CameraStatus) => void
  mirrorView?: boolean
  showLandmarks?: boolean
  committing?: boolean
}

type CameraStatus = 'loading' | 'ready' | 'error'
type StartupFailureKind = 'camera' | 'model'

class StartupError extends Error {
  readonly kind: StartupFailureKind
  readonly originalError: unknown

  constructor(
    kind: StartupFailureKind,
    originalError: unknown
  ) {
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

function drawHandOverlay(
  ctx: CanvasRenderingContext2D,
  hands: NormalizedLandmark[][],
  width: number,
  height: number
) {
  ctx.clearRect(0, 0, width, height)

  const palettes = [
    { bone: 'rgba(167, 139, 250, 0.9)', joint: '#c4b5fd' },
    { bone: 'rgba(103, 232, 249, 0.88)', joint: '#67e8f9' },
  ]

  for (const [handIndex, landmarks] of hands.entries()) {
    const palette = palettes[handIndex % palettes.length]
    ctx.strokeStyle = palette.bone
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
      const x = lm.x * width
      const y = lm.y * height
      ctx.beginPath()
      ctx.arc(x, y, i === 0 ? 4 : 2.5, 0, Math.PI * 2)
      ctx.fillStyle = palette.joint
      ctx.fill()
      ctx.strokeStyle = '#f5f3ff'
      ctx.lineWidth = 1
      ctx.stroke()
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
  const [errorKind, setErrorKind] = useState<StartupFailureKind>('camera')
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

    async function start() {
      setStatus('loading')
      setErrorMessage('')
      setLoadingCamera(true)
      setLoadingLandmarker(true)
      displayedHandsRef.current = 0
      setHandsDetected((previous) => (previous === 0 ? previous : 0))
      setFps(0)

      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorKind('camera')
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
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: 'user',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          }).then(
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
                cancelAnimationFrame(animationFrameId)
                if (stream) {
                  stream.getTracks().forEach((track) => track.stop())
                }
                try {
                  resetHandLandmarker(landmarker)
                } catch (resetError) {
                  console.error('Failed to reset the hand tracker:', resetError)
                }
                setErrorKind('model')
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
        cancelAnimationFrame(animationFrameId)
        if (stream) {
          stream.getTracks().forEach((track) => track.stop())
        }
        const startupError =
          err instanceof StartupError ? err : new StartupError('camera', err)
        setErrorKind(startupError.kind)
        setStatus('error')
        setErrorMessage(
          startupError.kind === 'model'
            ? `Hand tracking model failed to load: ${startupError.message}`
            : getCameraErrorMessage(startupError.originalError)
        )
      }
    }

    start()

    return () => {
      active = false
      cancelAnimationFrame(animationFrameId)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [retryCount])

  const loadingMessage =
    loadingCamera && loadingLandmarker
      ? 'Requesting camera permission and loading hand tracker...'
      : loadingCamera
        ? 'Waiting for camera permission...'
        : loadingLandmarker
          ? 'Loading hand tracker...'
          : 'Starting camera preview...'
  const frameState =
    status !== 'ready'
      ? 'border-white/10'
      : committing
        ? 'border-cyan-300/60 shadow-[0_0_48px_rgb(103_232_249/14%)]'
        : handsDetected > 0
          ? 'border-violet-300/50 shadow-[0_0_44px_rgb(167_139_250/12%)]'
          : 'border-white/10'

  return (
    <div className="w-full space-y-3">
      <div className={`relative aspect-video w-full overflow-hidden rounded-[var(--radius-xl)] border bg-[#08090d] shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-300 ${frameState}`}>
        <video
          ref={videoRef}
          playsInline
          muted
          aria-label="Mirrored live camera feed"
          className={`h-full w-full object-cover transition-opacity duration-500 ${status === 'ready' ? 'opacity-100' : 'opacity-30'}`}
          style={{ transform: mirrorView ? 'scaleX(-1)' : 'none' }}
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ transform: mirrorView ? 'scaleX(-1)' : 'none' }}
        />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/20" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-2 sm:left-4 sm:top-4">
          <Badge tone={handsDetected ? 'accent' : 'neutral'} className="border-white/10 bg-black/45 px-3 py-1.5 text-xs backdrop-blur-md">
            <span className={`h-1.5 w-1.5 rounded-full ${handsDetected > 0 ? 'bg-violet-300 shadow-[0_0_8px_rgb(196_181_253/80%)]' : 'bg-neutral-500'}`} />
            Hands detected: {handsDetected}
          </Badge>
          <Badge className="border-white/10 bg-black/45 px-3 py-1.5 font-mono text-xs text-neutral-200 backdrop-blur-md">
            {fps} FPS
          </Badge>
        </div>

        {status === 'ready' && handsDetected === 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="absolute left-3 top-3 h-6 w-6 rounded-tl-md border-l border-t border-white/30 sm:left-5 sm:top-5 sm:h-8 sm:w-8" />
            <span className="absolute right-3 top-3 h-6 w-6 rounded-tr-md border-r border-t border-white/30 sm:right-5 sm:top-5 sm:h-8 sm:w-8" />
            <span className="absolute bottom-3 left-3 h-6 w-6 rounded-bl-md border-b border-l border-white/30 sm:bottom-5 sm:left-5 sm:h-8 sm:w-8" />
            <span className="absolute bottom-3 right-3 h-6 w-6 rounded-br-md border-b border-r border-white/30 sm:bottom-5 sm:right-5 sm:h-8 sm:w-8" />
            <div className="absolute inset-x-0 top-0 h-px animate-[scan_3.4s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-violet-200/50 to-transparent" />
            <div className="absolute inset-x-0 bottom-5 flex justify-center">
              <Badge className="border-white/10 bg-black/45 px-3 py-1.5 text-xs text-neutral-200 backdrop-blur-md">
                Center your hand in the frame
              </Badge>
            </div>
          </div>
        )}

        {status === 'ready' && (
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 sm:bottom-4 sm:left-4 sm:right-4">
            <Badge tone="success" className="border-white/10 bg-black/45 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              Camera live
            </Badge>
            <span className="text-[11px] text-white/70">{mirrorView ? 'Selfie view · mirrored' : 'Camera view · unmirrored'}</span>
          </div>
        )}

        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-neutral-950/55 p-6 text-center backdrop-blur-sm">
            <span className="grid h-14 w-14 place-items-center rounded-2xl border border-violet-300/20 bg-violet-300/10 text-violet-200">
              <Camera size={24} strokeWidth={1.6} />
            </span>
            <div className="space-y-2">
              <div className="mx-auto h-5 w-5 animate-spin rounded-full border-2 border-violet-300 border-r-transparent" />
              <p className="text-sm font-medium text-neutral-100">{loadingMessage}</p>
              <p className="text-xs text-neutral-400">Your video stays on this device.</p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 grid place-items-center bg-neutral-950/90 p-5 text-center">
            <EmptyState
              icon={<AlertTriangle size={24} />}
              title={errorKind === 'model' ? 'Hand tracker unavailable' : 'Camera unavailable'}
              description={errorMessage}
              action={<Button variant="primary" icon={<RefreshCw size={15} />} onClick={handleRetry}>Retry</Button>}
            />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between px-1 text-[11px] text-neutral-500">
        <span>
          {status === 'loading' && loadingMessage}
          {status === 'ready' && `Tracking active · ${mirrorView ? 'mirrored' : 'unmirrored'}`}
          {status === 'error' && (errorKind === 'model' ? 'Hand tracker unavailable' : 'Camera unavailable')}
        </span>
        <span className="hidden sm:inline">Live processing · no upload</span>
      </div>
    </div>
  )
}
