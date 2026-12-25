import { PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { expect, test } from 'vitest'
import { moved } from '../../src/three/orbit.ts'

/** Controls as the stage has them, zoomed in as far as they go at one of many places and angles. */
function nearest(i: number) {
  const camera = new PerspectiveCamera(30, 1.9, 0.05, 20), c = new OrbitControls(camera, null)
  c.enableDamping = true
  c.minDistance = 0.22
  c.target.set(0.1, 0.04 + (i % 20) * 0.0061, -0.05 - Math.floor(i / 20) * 0.0047)
  camera.position.copy(c.target).addScaledVector(new Vector3(0.2 + i * 0.001, 1, 0.3 + i * 0.004).normalize(), 0.15)
  c.update()
  return c
}

test('a camera at its nearest distance rests, whatever its place rounds to', () => {
  let trusting = 0
  for (let i = 0; i < 400; i++) {
    const c = nearest(i)
    for (let k = 0; k < 50; k++) c.update()
    if (c.update()) trusting++
    expect(moved(c), `place ${i}`).toBe(false)
  }
  // The reason `moved` exists. If this ever fails, the controls no longer report a zoom that did not happen, and `moved` can go.
  expect(trusting).toBeGreaterThan(0)
})

test('a camera that is still on its way is seen to move', () => {
  const c = nearest(7)
  c.object.position.lerp(c.target, 0.5)
  expect(moved(c)).toBe(true)
  expect(moved(c)).toBe(false)
})
