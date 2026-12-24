// The reindeer and the moose of the roads, sculpted with the tools of driver.mjs: x to the right, y up and z ahead, in metres,
// from the ground between the hooves. build-models.mjs turns them into animals.glb, facing -z, and animalModel.ts moves them:
// their joints stand there too, in `frames`. The fourth number of a colour says what it is on: EYE, BAND, HORN or the roughness of a coat.
import { blend, both, chain, join, merged, oval, rgb, rod, skin, step } from './driver.mjs'

const { sin, abs, max } = Math
const EYE = .1, BAND = .2, HORN = .6, HOOF = .7, COAT = .95
const wide = (f, by) => (x, y, z) => f(x * by, y, z)
const black = rgb(0x14110f), antler = rgb(0x8a7458), tip = rgb(0xc9b795)
// Uneven, as fur is, so that no side is of one colour.
const mottled = (x, y, z) => 1 + .09 * sin(x * 31 + sin(z * 17) * 2) * sin(y * 27 + sin(x * 19 + z * 13) * 2) + .07 * sin(z * 43 + y * 21)
const fur = (color, x, y, z) => [...color.map(v => v * mottled(x, y, z)), COAT]
const hoof = (x, z, size) => join(.004, oval([x - .021 * size, .032 * size, z + .04 * size], [.021 * size, .034 * size, .058 * size]), oval([x + .021 * size, .032 * size, z + .04 * size], [.021 * size, .034 * size, .058 * size]), rod([x, .05 * size, z + .02 * size], [x, .12 * size, z], .03 * size, .029 * size))
const horn = (y0, y1) => (x, y) => [...blend(antler, tip, step(y0, y1, y)), HORN]
const plain = (color, kind) => () => [...color, kind]
const eyes = ([x, y, z], r) => skin(both(oval([x, y, z], [r * .7, r, r * 1.1])), [-x - .05, y - .05, z - .05], [x + .05, y + .05, z + .05], .004, 90, plain(black, EYE))

const reindeer = () => {
  const body = join(.09, oval([0, 1, .27], [.19, .275, .34]), oval([0, .985, -.12], [.215, .245, .42]), oval([0, 1.02, -.45], [.165, .2, .25]), oval([0, 1.2, .24], [.075, .08, .26]))
  const neck = wide(join(.05, rod([0, 1.07, .42], [0, 1.27, .82], .2, .115), rod([0, .93, .56], [0, 1.1, .78], .115, .07)), 1.25)
  const head = join(.03, oval([0, 1.33, .87], [.08, .09, .115]), rod([0, 1.31, .93], [0, 1.2, 1.15], .072, .053), oval([0, 1.195, 1.165], [.056, .054, .06]), oval([0, 1.26, .93], [.05, .065, .09]))
  const ears = both(oval([.13, 1.375, .8], [.075, .034, .02], -.35, .45))
  const fore = chain([[.105, 1, .36], [.125, .76, .33], [.125, .48, .385], [.125, .42, .375], [.125, .18, .362], [.125, .13, .368], [.125, .07, .385]], [.105, .062, .039, .031, .027, .034, .03])
  const hind = chain([[.085, 1.02, -.42], [.125, .8, -.33], [.13, .62, -.45], [.125, .5, -.565], [.125, .43, -.55], [.125, .18, -.503], [.125, .13, -.497], [.125, .07, -.48]], [.15, .098, .058, .042, .033, .028, .035, .03])
  const all = join(.045, join(.07, body, both(fore), both(hind)), neck, join(.02, head, ears), rod([0, 1.08, -.68], [0, 1, -.73], .045, .03), both(join(.002, hoof(.125, .37, 1.15), hoof(.125, -.495, 1.15))))
  const grey = rgb(0x574b41), dark = rgb(0x382f29), light = rgb(0x8f8475), white = rgb(0xbdb4a5)
  const coat = skin(all, [-.3, -.03, -.85], [.3, 1.6, 1.3], .0125, 4200, (x, y, z) => {
    if (y < .072) return [...black, HOOF]
    if (z > 1.2 && y > 1.2) return [...blend(black, dark, .4), HOOF]
    let c = blend(grey, dark, .75 * step(1.02, 1.24, y) * step(.5, .3, z))
    // A dark band along the flank over a pale belly, a pale neck and mane, and a white rump.
    c = blend(c, dark, .6 * step(.7, .8, y) * step(.93, .84, y) * step(.42, .3, z) * step(-.5, -.35, z))
    c = blend(c, light, step(.76, .7, y) * step(.42, .3, abs(z)))
    c = blend(c, light, .9 * step(.42, .66, z) * step(.98, .84, z))
    c = blend(c, white, .7 * step(1.12, 1, y) * step(.42, .56, z) * step(.9, .75, z))
    c = blend(c, white, step(-.6, -.69, z) * step(.72, .84, y))
    c = blend(c, dark, .85 * step(.74, .58, y))
    c = blend(c, white, .7 * step(.15, .1, y))
    c = blend(c, dark, .65 * step(.88, .97, z))
    c = blend(c, white, .9 * step(1.13, 1.18, z))
    return fur(c, x, y, z)
  })
  return merged(coat, eyes([.062, 1.325, .945], .0165))
}
const spread = both(join(.012,
  chain([[.04, 1.39, .84], [.085, 1.48, .74], [.15, 1.6, .62], [.225, 1.76, .55], [.255, 1.92, .57], [.235, 2.05, .67], [.2, 2.12, .77]], [.022, .02, .018, .017, .015, .012, .006]),
  chain([[.06, 1.43, .8], [.075, 1.49, .92], [.06, 1.55, 1.05]], [.014, .012, .012]), chain([[.06, 1.55, 1.04], [.055, 1.6, 1.1]], [.011, .005]), chain([[.068, 1.53, 1], [.08, 1.5, 1.09]], [.011, .005]),
  chain([[.11, 1.53, .69], [.15, 1.62, .82], [.16, 1.72, .9]], [.014, .011, .005]), chain([[.16, 1.62, .81], [.2, 1.66, .88]], [.01, .005]),
  chain([[.215, 1.74, .555], [.25, 1.81, .45]], [.012, .005]), chain([[.255, 1.9, .57], [.28, 2.03, .52]], [.012, .005]), chain([[.24, 2.02, .645], [.24, 2.14, .63]], [.011, .005])))
const collar = (x, y, z) => {
  // About the neck, which rises ahead by half a right angle's third.
  const u = (y - 1.165) * .447 + (z - .6) * .894, v = (y - 1.165) * .894 - (z - .6) * .447, d = Math.hypot(x * 1.2, v * .97) - .167
  return max(abs(d) - .008, abs(u) - .022)
}

const moose = () => {
  const body = join(.14, oval([0, 1.47, .4], [.255, .4, .45]), oval([0, 1.5, -.1], [.285, .34, .58]), oval([0, 1.53, -.6], [.225, .29, .34]), oval([0, 1.9, .34], [.115, .16, .4]))
  const neck = wide(join(.08, rod([0, 1.62, .62], [0, 1.78, 1.06], .31, .2), rod([0, 1.35, .72], [0, 1.6, 1.04], .16, .11)), 1.3)
  const head = join(.05, oval([0, 1.8, 1.17], [.108, .13, .16]), rod([0, 1.77, 1.24], [0, 1.55, 1.52], .102, .094), oval([0, 1.5, 1.58], [.092, .118, .11], -.5), oval([0, 1.6, 1.28], [.078, .12, .16]), oval([0, 1.43, 1.47], [.056, .05, .085]))
  const ears = both(oval([.21, 1.92, 1.04], [.155, .078, .036], -.6, .35)), bell = rod([0, 1.45, 1.1], [0, 1.25, 1.1], .065, .022)
  const fore = chain([[.15, 1.45, .5], [.19, 1.12, .44], [.19, .74, .505], [.19, .65, .49], [.19, .25, .472], [.19, .185, .48], [.19, .1, .5]], [.17, .098, .062, .048, .04, .05, .045])
  const hind = chain([[.12, 1.5, -.56], [.185, 1.2, -.44], [.195, .95, -.6], [.19, .77, -.765], [.19, .67, -.75], [.19, .25, -.68], [.19, .185, -.672], [.19, .1, -.65]], [.215, .14, .088, .064, .051, .043, .052, .046])
  const all = join(.06, join(.1, body, both(fore), both(hind)), neck, join(.03, head, ears, bell), rod([0, 1.6, -.9], [0, 1.52, -.95], .05, .03), both(join(.003, hoof(.19, .485, 1.65), hoof(.19, -.67, 1.65))))
  const brown = rgb(0x38281d), deep = rgb(0x211712), grey = rgb(0x73685a), rust = rgb(0x4b3728)
  const coat = skin(all, [-.4, -.03, -1.1], [.4, 2.2, 1.95], .0175, 4600, (x, y, z) => {
    if (y < .1) return [...black, HOOF]
    let c = blend(deep, brown, step(1.2, 1.7, y))
    c = blend(c, rust, .6 * step(1.72, 1.95, y) * step(1, .7, z))
    c = blend(c, grey, .9 * step(1.06, .72, y) * (z < 1 ? 1 : 0))
    c = blend(c, rust, .5 * step(1.2, 1.45, z))
    c = blend(c, grey, .5 * step(1.46, 1.62, z))
    c = blend(c, deep, .8 * step(1.64, 1.68, z) * step(1.46, 1.52, y))
    return fur(c, x, y, z)
  })
  return merged(coat, eyes([.088, 1.795, 1.285], .021))
}
const palms = both((() => {
  const tine = (from, to, r = .02) => chain([from, to], [r, .007])
  return join(.03, chain([[.07, 1.9, 1.13], [.2, 1.95, 1.08], [.34, 2, 1.04]], [.034, .03, .034]), oval([.48, 2.08, .95], [.17, .032, .2], .35, .5), tine([.36, 2, 1.06], [.45, 2.08, 1.36], .024), tine([.42, 2.03, 1.1], [.58, 2.16, 1.32], .023),
    tine([.55, 2.08, 1.04], [.74, 2.25, 1.14], .023), tine([.6, 2.12, .93], [.83, 2.32, .94], .023), tine([.58, 2.14, .82], [.78, 2.35, .74], .022), tine([.5, 2.14, .8], [.6, 2.33, .62], .02))
})())

/** What makes each part: its index, position, normal and colour. */
export const parts = {
  reindeer: () => merged(reindeer(), skin(spread, [-.35, 1.35, .38], [.35, 2.2, 1.16], .0085, 1100, horn(1.7, 2.1)), skin(collar, [-.2, .92, .45], [.2, 1.42, .78], .0065, 260, plain(rgb(0xff6a10), BAND))),
  moose: () => merged(moose(), skin(palms, [-.9, 1.85, .5], [.9, 2.42, 1.42], .012, 1100, horn(2, 2.3))),
}
