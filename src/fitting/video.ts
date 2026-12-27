import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { FitError, type Frame } from './measure'

// Pose detection works on a 256 px crop of the rider, so a 4K frame only costs time.
const MAX_SIDE = 1280
const SEEK_TIMEOUT_MS = 10_000
/** Slower than 25 fps, or a frame from somewhere else, counts as a miss. */
const SAME_FRAME_S = 0.04

type Backend = 'GPU' | 'CPU'

/** What the run looked like on this device, for judging whether it is fast and exact enough. */
export type RunStats = {
  backend: Backend
  frames: number
  /** Share of seeks that showed the frame asked for, 0-1. */
  exactSeeks: number
  seekMs: number
  poseMs: number
  totalMs: number
  width: number
  height: number
}

function once(video: HTMLVideoElement, event: string, trigger: () => void) {
  return new Promise<void>((resolve, reject) => {
    const settle = (finish: () => void) => {
      clearTimeout(timer)
      video.removeEventListener(event, done)
      video.removeEventListener('error', fail)
      finish()
    }
    const done = () => settle(resolve)
    const fail = () => settle(() => reject(new FitError('unreadable')))
    const timer = setTimeout(fail, SEEK_TIMEOUT_MS)
    video.addEventListener(event, done)
    video.addEventListener('error', fail)
    trigger()
  })
}

/** Moves to `t` and returns the time of the frame now showing. */
async function seek(video: HTMLVideoElement, t: number): Promise<number> {
  let shown: number | null = null
  let callback: number | undefined
  const listen = () => {
    callback = video.requestVideoFrameCallback?.((_now, frame) => {
      shown = frame.mediaTime
      listen()
    })
  }
  listen()
  await once(video, 'seeked', () => {
    video.currentTime = t
  })
  // The callback runs just after "seeked", maybe first for the frame before the
  // seek, and not at all if the frame did not change.
  for (let i = 0; callback !== undefined && i < 5; i++) {
    if (shown !== null && Math.abs(shown - t) <= SAME_FRAME_S) break
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  if (callback !== undefined) video.cancelVideoFrameCallback(callback)
  return shown ?? t
}

async function loadOnce(video: HTMLVideoElement, url: string) {
  await once(video, 'loadedmetadata', () => {
    video.src = url
  })
  // Recordings without a length in the header report Infinity until the end was visited.
  if (!Number.isFinite(video.duration)) {
    await once(video, 'durationchange', () => {
      video.currentTime = 1e7
    })
  }
  if (!video.videoWidth) throw new FitError('unreadable')
}

async function loadVideo(video: HTMLVideoElement, url: string) {
  // Chromium opens some WebM files so that every seek lands seconds away. Loading
  // again can help; if not, no result is better than one from the wrong frames.
  for (let attempt = 0; attempt < 3; attempt++) {
    await loadOnce(video, url)
    const t = Math.min(1, video.duration / 2)
    if (Math.abs((await seek(video, t)) - t) < 0.5) return
  }
  throw new FitError('unreadable')
}

// Kept for as long as the page is open: browsers hand out only a few WebGL
// contexts, so a new detector per video fails after a handful of them.
const landmarkers: Partial<Record<Backend, PoseLandmarker>> = {}
let backend: Backend = 'GPU'
let gpuTrusted = false
/** Why the GPU was given up, to show if the CPU fails as well. */
let gpuError: unknown

const messageOf = (error: unknown) =>
  // A script that does not load rejects with an Event, which has no message.
  error instanceof Error ? error.message : error instanceof Event ? `${error.type} event` : String(error)

/** The browser's own words for a failed detection, so that a phone without a console can report it. */
export function failureDetail(error: unknown): string {
  const cause = error instanceof FitError ? error.cause : error
  return [`${backend}: ${messageOf(cause)}`, ...(gpuError ? [`GPU, before that: ${messageOf(gpuError)}`] : [])].join('\n')
}

async function landmarkerFor(delegate: Backend): Promise<PoseLandmarker> {
  try {
    return (landmarkers[delegate] ??= await createLandmarker(delegate))
  } catch (error) {
    if (delegate === 'GPU') {
      gpuError = error
      backend = 'CPU'
      return landmarkerFor('CPU')
    }
    console.error(error)
    throw new FitError('model', { cause: error })
  }
}

async function createLandmarker(delegate: Backend): Promise<PoseLandmarker> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const base = new URL('mediapipe', document.baseURI).href
  return PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(base), {
    baseOptions: { modelAssetPath: `${base}/pose_landmarker_full.task`, delegate },
    runningMode: 'IMAGE',
    numPoses: 1,
  })
}

/**
 * Opens a video for frame-by-frame pose reading. `video` must be in the page:
 * browsers may not present frames of a detached one.
 */
export async function openVideo(video: HTMLVideoElement, url: string, signal: AbortSignal) {
  await loadVideo(video, url)
  signal.throwIfAborted()

  const canvas = document.createElement('canvas')
  const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight))
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  const context = canvas.getContext('2d')!

  await landmarkerFor(backend)

  const started = performance.now()
  let frames = 0
  let exact = 0
  let seekMs = 0
  let poseMs = 0

  /** Puts the frame at `t` on the canvas and returns the time that frame really has. */
  async function show(t: number): Promise<number> {
    const shown = await seek(video, t)
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return shown
  }

  async function sampleAt(t: number): Promise<Frame> {
    signal.throwIfAborted()
    const seekStart = performance.now()
    const time = await show(t)
    if (Math.abs(time - t) <= SAME_FRAME_S) exact++
    signal.throwIfAborted()
    const poseStart = performance.now()
    let landmarks
    try {
      landmarks = (await landmarkerFor(backend)).detect(canvas).landmarks[0]
    } catch (error) {
      if (backend === 'CPU') throw error
      // Some GPU drivers only fail on the first real frame.
      gpuError = error
      backend = 'CPU'
      landmarks = (await landmarkerFor('CPU')).detect(canvas).landmarks[0]
    }
    if (landmarks) {
      gpuTrusted = true
    } else if (backend === 'GPU' && !gpuTrusted && frames % 10 === 9) {
      // Other GPU drivers fail silently and find nobody, so ask the CPU as well.
      landmarks = (await landmarkerFor('CPU')).detect(canvas).landmarks[0]
      if (landmarks) backend = 'CPU'
    }
    seekMs += poseStart - seekStart
    poseMs += performance.now() - poseStart
    frames++
    const points = landmarks?.map((p) => ({
      x: p.x * canvas.width,
      y: p.y * canvas.height,
      // Outside the picture the model only guesses.
      visibility: p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 ? 0 : p.visibility,
    }))
    return { t: time, points: points ?? null }
  }

  return {
    duration: video.duration,
    sampleAt,
    /** The picture at `t`, with whatever `draw` puts on top. */
    async still(t: number, draw: (context: CanvasRenderingContext2D) => void): Promise<string> {
      signal.throwIfAborted()
      // A frame's own start time can round down to the frame before it.
      await show(t + 0.001)
      draw(context)
      return canvas.toDataURL('image/jpeg', 0.85)
    },
    stats: (): RunStats => ({
      backend,
      frames,
      exactSeeks: exact / frames,
      seekMs: seekMs / frames,
      poseMs: poseMs / frames,
      totalMs: performance.now() - started,
      width: video.videoWidth,
      height: video.videoHeight,
    }),
  }
}
