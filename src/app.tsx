import { useState } from 'preact/hooks'
import { BuyFit } from './buyfit/BuyFit'
import { Fit } from './fitting/Fit'
import { HowTo, Tables } from './fitting/Guides'
import { BuyFitIcon, FitIcon } from './HomeIcons'

type Screen = 'home' | 'fit' | 'howto' | 'tables' | 'buyfit'

const tools = [
  {
    screen: 'buyfit',
    title: 'BuyFit',
    blurb: 'Find a frame that fits, from three body measurements.',
    Icon: BuyFitIcon,
  },
  {
    screen: 'fit',
    title: 'Bike Fitting',
    blurb: 'Film yourself pedaling and see what to change on your bike.',
    state: 'experimental',
    Icon: FitIcon,
  },
] as const

const guides = [
  { screen: 'howto', title: 'How to Measure', blurb: 'Where to put the camera and what to do on the bike.' },
  { screen: 'tables', title: 'Fitting Tables', blurb: 'Every target range, and where it comes from.' },
] as const

function Home({ go }: { go: (s: Screen) => void }) {
  return (
    <>
      <div class="home-mark">
        <h1>
          velo<span>fit</span>
        </h1>
        <p>bike fitting, measured</p>
      </div>
      <nav>
        <div class="home-tools">
          {tools.map(({ screen, title, blurb, Icon, ...e }) => (
            <button key={screen} class={`home-tool is-${screen}`} onClick={() => go(screen)}>
              <Icon />
              <span class="home-tool-text">
                <strong>{title}</strong>
                {'state' in e && <em>{e.state}</em>}
                <span class="home-arrow" aria-hidden="true">
                  &rarr;
                </span>
                <span class="home-blurb">{blurb}</span>
              </span>
            </button>
          ))}
        </div>
        {guides.map(({ screen, title, blurb }) => (
          <button key={screen} class="home-entry" onClick={() => go(screen)}>
            <strong>{title}</strong>
            <span class="home-arrow" aria-hidden="true">
              &rarr;
            </span>
            <span class="home-blurb">{blurb}</span>
          </button>
        ))}
      </nav>
      <p class="home-privacy">Your measurements and videos never leave this device.</p>
    </>
  )
}

export function App() {
  const [screen, setScreen] = useState<Screen>('home')

  if (screen === 'home') return <Home go={setScreen} />
  if (screen === 'buyfit') return <BuyFit onHome={() => setScreen('home')} />
  if (screen === 'fit') return <Fit onHome={() => setScreen('home')} onGuide={() => setScreen('howto')} />
  if (screen === 'howto') return <HowTo onHome={() => setScreen('home')} onFit={() => setScreen('fit')} />
  return <Tables onHome={() => setScreen('home')} />
}
