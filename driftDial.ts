import type {Look} from './driftHud.js'

/** The score inside the tachometer, in place of the odometer, with the angle as an arc around the dial. */
export const dial:Look=score=>{
  score.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 240 240"><path d="M120 -3A123 123 0 0 0 -3 120" pathLength="1"/><path d="M120 -3A123 123 0 0 1 243 120" pathLength="1"/></svg>')
  document.getElementById('dial')!.append(score)
}
