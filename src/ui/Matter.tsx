/**
 * What round controls are made of: one light from above, a little to the left, for every barrel, cap and block. Drawn once, used by every knob and fader
 * through its name. A chamfer goes from light to dark; the dish inside it goes the other way, because it is hollow.
 */
const Fade = ({ id, of, x2 = 0.34 }: { id: string; of: [number, string, number?][]; x2?: number }) => <linearGradient id={id} x1={0.5 - x2 / 2} y1="0" x2={0.5 + x2 / 2} y2="1">{of.map(([at, c, a]) => <stop key={at} offset={at} stopColor={c} stopOpacity={a} />)}</linearGradient>
export const Matter = () => <svg className="sr" aria-hidden="true"><defs>
  <Fade id="m-white" of={[[0, '#fbfcf9'], [0.45, '#f0f1ed'], [1, '#d3d6d0']]} />
  <Fade id="m-yellow" of={[[0, '#ffc92e'], [0.45, '#f6b800'], [1, '#d89b00']]} />
  <Fade id="m-dish" of={[[0, '#000000', 0.13], [0.5, '#000000', 0.02], [0.56, '#ffffff', 0], [1, '#ffffff', 0.42]]} />
  <Fade id="m-rim" of={[[0, '#ffffff', 0.86], [0.4, '#ffffff', 0.2], [0.58, '#000000', 0.06], [1, '#000000', 0.38]]} />
  <Fade id="m-barrel" of={[[0, '#5b6062'], [0.34, '#2b2e2f'], [1, '#0a0b0c']]} />
  <Fade id="m-steel" of={[[0, '#ffffff', 0.62], [0.36, '#ffffff', 0.06], [1, '#000000', 0]]} />
  <Fade id="m-block" x2={0} of={[[0, '#ffffff'], [0.3, '#eceee9'], [0.46, '#c3c6c1'], [0.54, '#d2d5d0'], [0.7, '#eceee9'], [1, '#bdc0bb']]} />
  <Fade id="m-bevel" of={[[0, '#ffffff', 0.34], [0.45, '#ffffff', 0.05], [0.6, '#000000', 0.06], [1, '#000000', 0.4]]} />
  <radialGradient id="m-contact"><stop offset=".86" stopColor="#000" stopOpacity=".62" /><stop offset=".93" stopColor="#000" stopOpacity=".34" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
  <radialGradient id="m-cast"><stop offset=".6" stopColor="#000" stopOpacity=".46" /><stop offset=".78" stopColor="#000" stopOpacity=".24" /><stop offset=".9" stopColor="#000" stopOpacity=".07" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
  <Fade id="m-soft" x2={0} of={[[0, '#000000', 0.5], [0.6, '#000000', 0.3], [1, '#000000', 0]]} />
</defs></svg>
