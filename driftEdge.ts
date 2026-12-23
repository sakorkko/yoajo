import type {Look} from './driftHud.js'

/** The score large at the top, with a light on the edge of the screen that the tail swings towards, as tall as the angle. */
export const edge:Look=score=>{
  score.dataset.look='edge'
  score.insertAdjacentHTML('beforeend','<u></u><s></s><s></s>')
  document.getElementById('hud')!.append(score)
}
