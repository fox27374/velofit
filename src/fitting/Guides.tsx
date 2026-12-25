import type { Discipline } from '../buyfit/sizing'
import { ANGLES, TARGETS } from './targets'

const RESEARCH_DOC = 'https://github.com/fox27374/velofit/blob/main/doc/fit-targets-research.md'

export function HowTo({ onHome, onFit }: { onHome: () => void; onFit: () => void }) {
  return (
    <div className="buyfit-page">
      <button className="buyfit-back" onClick={onHome}>
        &larr; Home
      </button>
      <h1>How to Measure</h1>
      <section>
        <h2>Set up</h2>
        <ol className="buyfit-steps">
          <li>Put the bike on a trainer and level it: the front wheel as high as the back wheel.</li>
          <li>
            Put the phone on a tripod or a shelf, straight to the side of the bike, level with your hip and 3 to 4
            metres away. Either side works. Zooming in from further back is better than standing close.
          </li>
          <li>Hold the phone sideways, with your whole body and both wheels in the picture.</li>
          <li>Light the side the camera sees, and keep windows behind the camera.</li>
          <li>Wear tight clothes that stand out from the background, and your cycling shoes.</li>
        </ol>
      </section>
      <section>
        <h2>Film</h2>
        <ol className="buyfit-steps">
          <li>Start the recording, get on, and ride as you always do: hands on the hoods, or forearms on the pads.</li>
          <li>Pedal evenly at your normal cadence for 30 seconds, in a gear with some resistance.</li>
          <li>Stop the recording and pick the video. Getting on and off does not disturb the result.</li>
        </ol>
        <p className="buyfit-help">
          Only the first minute is searched. Normal video is fine; slow motion is not, because it changes the cadence.
        </p>
      </section>
      <section>
        <h2>Change something</h2>
        <p>
          Change one thing at a time, in small steps, and film again from the same place. Start with the saddle: moving
          it changes every other angle too.
        </p>
      </section>
      <button type="button" className="buyfit-done" onClick={onFit}>
        Go to Bike Fitting
      </button>
    </div>
  )
}

export function Tables({ onHome }: { onHome: () => void }) {
  return (
    <div className="buyfit-page">
      <button className="buyfit-back" onClick={onHome}>
        &larr; Home
      </button>
      <h1>Fitting Tables</h1>
      <p>
        The ranges Bike Fitting compares you with. They describe where most riders end up, not a rule: up to 5° outside
        counts as slightly off.
      </p>
      {(
        [
          ['road', 'Road'],
          ['triathlon', 'Triathlon / TT'],
        ] as [Discipline, string][]
      ).map(([discipline, title]) => (
        <section key={discipline}>
          <h2>{title}</h2>
          <ul className="fit-angles">
            {ANGLES.map(({ key, label, how }) => {
              const { range, evidence, source } = TARGETS[discipline][key]
              return (
                <li key={key} className="buyfit-result">
                  <strong>{label}</strong>
                  <span className="fit-value">{range ? `${range[0]}–${range[1]}°` : 'not scored'}</span>
                  <span className="buyfit-delta">{how}</span>
                  <span className="buyfit-delta">
                    {evidence}: {source}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="buyfit-help">
        <a href={RESEARCH_DOC} target="_blank" rel="noopener noreferrer">
          Read the research &rarr;
        </a>
      </p>
    </div>
  )
}
