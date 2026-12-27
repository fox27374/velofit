import { useEffect, useRef, useState } from 'preact/hooks'
import type { Discipline } from '../buyfit/sizing'
import { type Failure, FitError, type Measurement, measure, type Position } from './measure'
import { drawSkeleton } from './skeleton'
import { ANGLES, nextStep, TARGETS, verdict } from './targets'
import { failureDetail, openVideo, type RunStats } from './video'

type Result = { measurement: Measurement; stills: Record<Position, string>; stats: RunStats }
type State =
  | { step: 'start' }
  | { step: 'analysing'; file: File }
  | { step: 'failed'; reason: Failure; detail?: string }
  | { step: 'done'; result: Result }

const POSITIONS: { position: Position; label: string }[] = [
  { position: 'bottom', label: 'Pedal at the bottom' },
  { position: 'front', label: 'Pedal forward' },
  { position: 'top', label: 'Pedal at the top' },
]

const FAILURES: Record<Failure, { title: string; fix: string }> = {
  unreadable: {
    title: 'This video could not be read',
    fix: 'The browser cannot play it, or the page was in the background for too long. Film again with the normal camera app, and keep this page open while it works.',
  },
  model: {
    title: 'The body detection failed',
    fix: 'Reload this page, check your connection and choose the same video again. If it fails again, the details below say why.',
  },
  short: {
    title: 'The video is too short',
    fix: 'Keep pedaling for at least 20 seconds, then stop the recording.',
  },
  nobody: {
    title: 'No rider was found',
    fix: 'The whole body has to be in the picture, from head to feet, in good light.',
  },
  hidden: {
    title: 'The leg next to the camera is hidden',
    fix: 'Hip, knee and foot have to be visible all the way around. Move the camera back, clear anything standing in front of the bike, and wear something that stands out from the background.',
  },
  'not-side-on': {
    title: 'The camera is not square to the bike',
    fix: 'Put the camera straight to the side, level with your hip, so that it sees the bike exactly from the side.',
  },
  unsteady: {
    title: 'No steady pedaling was found',
    fix: 'Pedal evenly at 40 to 110 turns a minute for at least 20 seconds. Only the first minute of a video is searched.',
  },
}

const reasonOf = (error: unknown): Failure => {
  if (error instanceof FitError) return error.reason
  console.error(error)
  return 'model'
}

/** Moves screen readers and the scroll position to what just appeared. */
const focus = (element: HTMLElement | null) => element?.focus()

export function Fit({ onHome, onGuide }: { onHome: () => void; onGuide: () => void }) {
  const [state, setState] = useState<State>({ step: 'start' })
  const [discipline, setDiscipline] = useState<Discipline>('road')
  const choose = (file: File) => setState({ step: 'analysing', file })

  return (
    <div className="buyfit-page">
      <button className="buyfit-back" onClick={onHome}>
        &larr; Home
      </button>
      <h1>Bike Fitting</h1>
      {state.step === 'analysing' ? (
        <Analysing
          key={state.file}
          file={state.file}
          onDone={(result) => setState({ step: 'done', result })}
          onFailed={(reason, detail) => setState({ step: 'failed', reason, detail })}
          onCancel={() => setState({ step: 'start' })}
        />
      ) : (
        <>
          {state.step === 'failed' && (
            <section className="fit-callout">
              <h2 tabIndex={-1} ref={focus}>
                {FAILURES[state.reason].title}
              </h2>
              <p>{FAILURES[state.reason].fix}</p>
              {state.detail && (
                <details className="buyfit-details">
                  <summary>Details</summary>
                  <p className="buyfit-help fit-error">{state.detail}</p>
                </details>
              )}
            </section>
          )}
          {state.step === 'start' && (
            <p>
              Put your bike on a trainer, film yourself from the side for 30 seconds, and see your joint
              angles. The video stays on this device.
            </p>
          )}
          <label className="buyfit-field buyfit-field--plain fit-type">
            <strong>Bike type</strong>
            <select
              className="buyfit-select"
              value={discipline}
              onChange={(e) => setDiscipline((e.target as HTMLSelectElement).value as Discipline)}
            >
              <option value="road">Road</option>
              <option value="triathlon">Triathlon / TT</option>
            </select>
          </label>
          {state.step === 'done' && <Results result={state.result} discipline={discipline} />}
          <section className="fit-choose">
            {state.step === 'done' && <h2>Film again</h2>}
            <div className="fit-actions">
              <VideoInput label="Record a video" primary capture onFile={choose} />
              <VideoInput label="Choose a video" onFile={choose} />
            </div>
            {state.step !== 'done' && (
              <ul className="buyfit-steps">
                <li>Camera on a stand, straight to the side, level with your hip.</li>
                <li>Whole body and both wheels in the picture.</li>
                <li>
                  {discipline === 'road' ? 'Hands on the hoods.' : 'Forearms on the pads.'} Pedal evenly for 30
                  seconds.
                </li>
              </ul>
            )}
            <button type="button" className="buyfit-back" onClick={onGuide}>
              How to film it well &rarr;
            </button>
          </section>
          <p className="buyfit-note">
            Experimental. Nobody has checked these numbers against a fitter's tools yet. This is not medical
            advice: if riding hurts, see a professional.
          </p>
        </>
      )}
    </div>
  )
}

function VideoInput({
  label,
  primary,
  capture,
  onFile,
}: {
  label: string
  primary?: boolean
  /** Opens the camera app instead of the gallery, on phones. */
  capture?: boolean
  onFile: (file: File) => void
}) {
  return (
    <label className={primary ? 'fit-button is-primary' : 'fit-button'}>
      <input
        type="file"
        accept="video/*"
        capture={capture ? 'environment' : undefined}
        onChange={(e) => {
          const file = (e.target as HTMLInputElement).files?.[0]
          if (file) onFile(file)
        }}
      />
      {label}
    </label>
  )
}

function Analysing({
  file,
  onDone,
  onFailed,
  onCancel,
}: {
  file: File
  onDone: (result: Result) => void
  onFailed: (reason: Failure, detail?: string) => void
  onCancel: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [share, setShare] = useState(0)

  useEffect(() => {
    const stop = new AbortController()
    const url = URL.createObjectURL(file)
    // Without it the phone goes dark halfway and the browser stops decoding.
    const wakeLock = navigator.wakeLock?.request('screen').catch(() => null)
    analyse(video.current!, url, stop.signal, setShare)
      .then(
        (result) => stop.signal.aborted || onDone(result),
        (error) => {
          if (stop.signal.aborted) return
          const reason = reasonOf(error)
          onFailed(reason, reason === 'model' ? failureDetail(error) : undefined)
        },
      )
      .finally(() => {
        URL.revokeObjectURL(url)
        wakeLock?.then((lock) => lock?.release())
      })
    return () => stop.abort()
  }, [])

  return (
    <section className="fit-analysing">
      <h2 tabIndex={-1} ref={focus}>
        Measuring your position
      </h2>
      <progress aria-label="Progress" value={share} />
      <p className="buyfit-help">
        {share ? `${Math.round(share * 100)} %` : 'Getting ready'}. Keep this page open; it can take a minute or
        two.
      </p>
      <video ref={video} className="fit-video" muted playsInline preload="auto" />
      <button type="button" className="buyfit-done" onClick={onCancel}>
        Cancel
      </button>
    </section>
  )
}

async function analyse(
  element: HTMLVideoElement,
  url: string,
  signal: AbortSignal,
  onProgress: (share: number) => void,
): Promise<Result> {
  const video = await openVideo(element, url, signal)
  const measurement = await measure(video.sampleAt, video.duration, onProgress)
  const stats = video.stats()
  const still = (position: Position) => {
    const { t, points } = measurement.stills[position]
    return video.still(t, (context) => drawSkeleton(context, points!, measurement.side))
  }
  // One after the other: they share one video element.
  const bottom = await still('bottom')
  const front = await still('front')
  const top = await still('top')
  return { measurement, stats, stills: { bottom, front, top } }
}

function Results({ result, discipline }: { result: Result; discipline: Discipline }) {
  const { measurement, stills, stats } = result
  const { first, later } = nextStep(measurement.angles, discipline)
  const targets = TARGETS[discipline]
  return (
    <>
      <section className="fit-callout">
        <h2 tabIndex={-1} ref={focus}>
          {first ? 'Change this first' : 'Nothing to change'}
        </h2>
        <p>{first ? first.text : 'Every angle that could be scored is within its target range.'}</p>
        {first && (
          <p className="buyfit-help">
            Change one thing at a time, in small steps, then film again.
            {later.length > 0 &&
              ` After that, check again: ${later.map((l) => l.label.toLowerCase()).join('; ')}.`}
          </p>
        )}
      </section>

      {measurement.cameraLow && (
        <section className="fit-callout">
          <h2>The camera was too low</h2>
          <p>
            The angles can be off by a few degrees. Put the camera level with your hip and film again before you change
            anything.
          </p>
        </section>
      )}

      <section className="fit-stills">
        {POSITIONS.map(({ position, label }) => (
          <figure key={position}>
            <img src={stills[position]} alt={`You on the bike, ${label.toLowerCase()}, with the measured joints marked`} />
            <figcaption>{label}</figcaption>
          </figure>
        ))}
      </section>

      <section>
        <h2>Your angles</h2>
        <p className="buyfit-help">
          Middle value of {measurement.strokes} pedal strokes at {Math.round(measurement.cadence)} turns a minute,{' '}
          {measurement.side} side.
        </p>
        <ul className="fit-angles">
          {ANGLES.map(({ key, label, how }) => {
            const value = measurement.angles[key]
            const { range } = targets[key]
            const result = value !== null && range ? verdict(value, range) : null
            return (
              <li key={key} className="buyfit-result">
                <strong>{label}</strong>
                <span className="fit-value">
                  {value === null ? 'not visible' : `${Math.round(value)}°`}
                  {result && <em className={result === 'in range' ? 'is-ok' : 'is-off'}>{result}</em>}
                </span>
                <span className="buyfit-delta">
                  {range ? `Target ${range[0]}–${range[1]}°. ` : 'For information, no agreed target. '}
                  {how}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      <details className="buyfit-details">
        <summary>About this run</summary>
        <p className="buyfit-help">
          {(stats.totalMs / 1000).toFixed(0)} s for {stats.frames} pictures from a {stats.width}×{stats.height}{' '}
          video. {(stats.exactSeeks * 100).toFixed(1)} % showed the moment asked for. Per picture:{' '}
          {stats.seekMs.toFixed(0)} ms to find it, {stats.poseMs.toFixed(0)} ms to detect the body ({stats.backend}).
        </p>
      </details>
    </>
  )
}
