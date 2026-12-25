// Evaluates models/*.sculta into meshopt-compressed public/models/*.glb, and writes the roads of town.json as lines for
// the map that shows while the game loads (startMap.ts).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { Document, Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, flatten, join, meshopt, quantize, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'

const exec = promisify(execFile)
const outDir = 'public/models'
fs.mkdirSync(outDir, { recursive: true })

const town = JSON.parse(fs.readFileSync('src/map/town.json', 'utf8'))
const line = coords => 'M' + coords.map(p => p.map(Math.round)).join('L')
const named = town.roads.filter(([kind, name]) => name && kind !== 'cycleway' && kind !== 'footway')
const [[x, z], [u, w]] = town.bridge
fs.writeFileSync(path.join(outDir, 'roads.json'), JSON.stringify({
  roads: [...named.map(([, , coords]) => coords), town.bridge].map(line).join(''), route: line(town.route),
  // A first visit starts at the bridge's end.
  first: { x, z, angle: Math.atan2(u - x, z - w) },
}))

await MeshoptEncoder.ready
const io = new NodeIO()
  .setLogger(new Logger(Logger.Verbosity.SILENT))
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })

const files = fs.readdirSync('models').filter(f => f.endsWith('.sculta')).sort()
const sculta = path.resolve('node_modules/.bin/sculta')

// Skip rebuild when the .glb is newer than both its .sculta source and this script.
const scriptMtime = fs.statSync(new URL(import.meta.url)).mtimeMs
const queue = [...files]

async function build(file) {
  const name = path.basename(file, '.sculta')
  const src = path.join('models', file)
  const dst = path.join(outDir, `${name}.glb`)
  // Sculta has no import: a first line "# uses parts/car.sculta" puts the definitions of the files it names in front.
  const sources = [...fs.readFileSync(src, 'utf8').match(/^# uses (.+)/)?.[1].split(' ').map(part => path.join('models', part)) ?? [], src]
  const srcMtime = Math.max(...sources.map(f => fs.statSync(f).mtimeMs), scriptMtime)
  if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= srcMtime) return
  const tmp = path.join(outDir, `.${name}.${process.pid}.glb`)
  try {
    const run = exec(sculta, ['eval', '--strict', '--scene', '-o', tmp, '-'], { maxBuffer: 16 * 1024 * 1024 })
    run.child.stdin.end(sources.map(f => fs.readFileSync(f, 'utf8')).join('\n'))
    await run
    const doc = await io.read(tmp)
    // Player cars and cabins keep their node hierarchy so that their wheel_* groups and steering wheels can turn.
    const hasWheels = doc.getRoot().listNodes().some(n => /^(wheel_|steering$)/.test(n.getName()))
    const steps = hasWheels
      ? [dedup(), weld(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'high' })]
      : [dedup(), flatten(), join(), weld(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'high' })]
    await doc.transform(...steps)
    await io.write(tmp, doc)
    fs.renameSync(tmp, dst)
  } catch (err) {
    fs.rmSync(tmp, { force: true })
    throw err
  }
}

const workers = Math.min(files.length, Math.max(2, os.availableParallelism()))
await Promise.all(Array.from({ length: workers }, async () => {
  while (queue.length) await build(queue.shift())
}))

// The driver and the animals of the roads, whose parts keep their names. The animals borrow the driver's tools.
for (const name of ['driver', 'animals']) {
  const dst = path.join(outDir, `${name}.glb`)
  if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= Math.max(...['driver', name].map(file => fs.statSync(`models/${file}.mjs`).mtimeMs), scriptMtime)) continue
  const { parts } = await import(`../models/${name}.mjs`), doc = new Document().setLogger(new Logger(Logger.Verbosity.SILENT)), buffer = doc.createBuffer(), scene = doc.createScene()
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  for (const [part, make] of Object.entries(parts)) {
    const { index, position, normal, color } = make(), primitive = doc.createPrimitive().setIndices(accessor('SCALAR', new Uint16Array(index)))
    for (const [as, type, values] of [['POSITION', 'VEC3', position], ['NORMAL', 'VEC3', normal], ['COLOR_0', 'VEC4', color]]) primitive.setAttribute(as, accessor(type, new Float32Array(values)))
    scene.addChild(doc.createNode(part).setMesh(doc.createMesh(part).addPrimitive(primitive)))
  }
  await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 12 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }))
  await io.write(dst, doc)
}
