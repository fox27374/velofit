/** The bike both drawings share, facing right. */
function Bike() {
  return (
    <>
      <circle cx="36" cy="70" r="20" />
      <circle cx="116" cy="70" r="20" />
      <path d="M36 70 70 72 105 49 102 40 62 42zM70 72 59 36M52 36h14M105 49l11 21M102 40l-1-6h9q7 2 3 9" />
    </>
  )
}

/** A frame with stack and reach marked: what BuyFit matches bikes by. */
export function BuyFitIcon() {
  return (
    <svg class="home-icon" viewBox="0 -10 160 104" aria-hidden="true">
      <Bike />
      <path class="home-icon-mark" d="M70 16h32M70 11v10M102 11v10M147 40v32M142 40h10M142 72h10" />
      <path class="home-icon-guide" d="M70 24v44M102 24v12M108 40h32M74 72h66" />
    </svg>
  )
}

/** A rider with the measured joints marked, as on the stills of a result. */
export function FitIcon() {
  return (
    <svg class="home-icon" viewBox="0 -10 160 104" aria-hidden="true">
      <g class="home-icon-back">
        <Bike />
      </g>
      <circle cx="101" cy="2" r="7" />
      <path class="home-icon-mark" d="M112 33 95 29 88 12 58 30 82 50 70 84" />
      {[
        [112, 33],
        [95, 29],
        [88, 12],
        [58, 30],
        [82, 50],
        [70, 84],
      ].map(([x, y]) => (
        <circle key={x} class="home-icon-joint" cx={x} cy={y} r="3.5" />
      ))}
    </svg>
  )
}
