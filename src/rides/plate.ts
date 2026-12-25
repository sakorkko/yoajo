// The player's number plate, drawn by lot on the first visit and the same on all of their cars from then on. The Ö in the middle keeps it
// apart from the plates of real cars.

const KEY='yoajo.plate',any=(from:string)=>from[Math.floor(Math.random()*from.length)]
const draw=()=>`${any('HJKLMNPRSTVY')}Ö${any('KLMNPRSTV')}-${100+Math.floor(Math.random()*900)}`
export const ownPlate=localStorage.getItem(KEY)??draw()
localStorage.setItem(KEY,ownPlate)
