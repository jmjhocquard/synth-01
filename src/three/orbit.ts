import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'

/**
 * Updates the controls and tells whether that moved the camera.
 * What `update` returns cannot be used for this: at the nearest distance the radius it works out again from the position may round to just under the limit.
 * It then reports a new zoom every time, and a picture that is drawn until nothing changes would be drawn for ever.
 */
export function moved(controls: OrbitControls): boolean {
  const { position } = controls.object, before = position.clone()
  controls.update()
  return before.distanceTo(position) > 1e-6
}
