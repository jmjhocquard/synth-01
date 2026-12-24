/** Signal families. The patch rules in `src/patch/rules.ts` decide which may meet. */
export type SignalType = 'audio' | 'cv' | 'pitch' | 'gate'
export type Domain = 'voice' | 'global'
export type ControlKind = 'knob' | 'knobL' | 'selector' | 'fader' | 'switch' | 'button'
export type Curve = 'lin' | 'exp' | 'int' | 'enum'
export type Unit = '' | 'Hz' | 's' | '%' | 'st' | 'ct' | 'oct' | 'dB' | 'bpm' | 'grains/s' | 'steps'

export interface ParamDef {
  /** Global id, `module.param`. Also the 3D node name after `ctl:`. */
  id: string
  module: string
  key: string
  /** Text printed on the panel. */
  label: string
  /** Full accessible name. */
  name: string
  kind: ControlKind
  curve: Curve
  min: number
  max: number
  def: number
  unit: Unit
  options?: readonly string[]
  /** One sentence shown in the inspector. */
  help: string
  /** Centre on its surface, millimetres from the lower-left corner. */
  x: number
  y: number
  index: number
}

export interface PortDef {
  id: string
  module: string
  key: string
  label: string
  name: string
  dir: 'in' | 'out'
  type: SignalType
  /** Output wired internally to this input while no cable is plugged in. */
  normal?: string
  x: number
  y: number
  index: number
}

export interface ModuleDef {
  id: string
  title: string
  name: string
  domain: Domain
  help: string
  /** Panel rectangle, millimetres. */
  x: number
  y: number
  w: number
  h: number
  params: ParamDef[]
  inputs: PortDef[]
  outputs: PortDef[]
}
