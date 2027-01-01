import { openDrawing } from '../../../src/three/room.ts'
import { BODY } from '../../../src/spec/instrument.ts'
import { Stage } from './stage.ts'

/**
 * One view of the instrument alone, as large as the window and on nothing: `about.html?pose=tone`. `site/scripts/shots.mjs` makes the
 * stills with it, so a still and the instrument that takes its place are the same picture.
 */
export async function pose(id: string) {
  const room = document.createElement('div')
  room.style.cssText = 'position: fixed; inset: 0'
  document.documentElement.style.background = document.body.style.background = 'none'
  document.body.replaceChildren(room)
  const stage = new Stage(await openDrawing(), devicePixelRatio)
  await stage.load(new URL('./models/synth01.glb', document.baseURI).href)
  stage.enter(room, id)
  stage.renderer.domElement.style.cssText = 'width: 100%; height: 100%'
  // Every part has come to rest at once. The drawing is read in the same breath, before the browser takes it away.
  stage.show(0.5, 0.5, 9)
  const draw = () => { stage.show(0.5, 0.5, 9); return stage.renderer.domElement.toDataURL('image/png') }
  Object.assign(window, { draw })
  document.documentElement.dataset.out = JSON.stringify(stage.place(BODY.panel.w, BODY.display.y + 30))
  document.documentElement.dataset.posed = id
}
