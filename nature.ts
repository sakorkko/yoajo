import {obstacle} from './surfaces.js'
import {altitude} from './elevation.js'
import * as THREE from 'three/webgpu'


const tau = Math.PI * 2

type TreeKind = 'spruce' | 'sapling' | 'pine' | 'birch'
type PlantedTree = readonly [kind: TreeKind, x: number, z: number, scale: number]
type Plot = { bounds: readonly [x0: number, z0: number, x1: number, z1: number], trees: readonly PlantedTree[] }

// Hand-placed trees surveyed from Street View and the NLS orthophoto. Each plot suppresses random
// trees inside its bounds (after consuming random() unchanged) and places its own list instead.
const planted: readonly Plot[] = [
  {
    // Vanha kauppa, Saareksentie (building 310): corner pine, south bushes, two slim birches right
    // of the steps, dense birch grove along Saareksentie to the north, spruces and birches behind.
    bounds: [1166, -866, 1195, -830],
    trees: [
      ['pine', 1185.0, -837.8, 0.80], ['pine', 1179.0, -836.8, 0.88],
      ['birch', 1184.4, -833.4, 0.36], ['birch', 1183.6, -835.2, 0.34], ['birch', 1182.4, -832.4, 0.38],
      ['birch', 1181.2, -834.0, 0.34], ['birch', 1180.2, -835.6, 0.58], ['birch', 1178.4, -832.8, 0.38],
      ['birch', 1176.8, -835.8, 0.65], ['birch', 1174.5, -833.5, 0.36], ['birch', 1173.2, -837.2, 0.72],
      ['birch', 1187.9, -848.5, 0.62], ['birch', 1188.6, -849.8, 0.72], ['birch', 1188.4, -848.2, 0.28],
      ['birch', 1190.8, -851.5, 0.92], ['birch', 1192.4, -853.2, 0.88], ['birch', 1189.2, -853.6, 0.96],
      ['birch', 1191.5, -855.8, 0.84], ['birch', 1193.2, -856.6, 0.76], ['birch', 1187.8, -856.2, 0.95],
      ['birch', 1190.2, -858.8, 0.88], ['birch', 1192.8, -860.4, 0.78],
      ['birch', 1189.6, -850.5, 0.36], ['birch', 1191.8, -854.5, 0.34],
      ['spruce', 1182.5, -857.5, 0.96], ['spruce', 1178.5, -858.5, 1.04], ['spruce', 1185.0, -860.8, 0.92],
      ['birch', 1181.2, -855.8, 0.40], ['birch', 1184.5, -855.2, 0.36],
      ['spruce', 1172.0, -854.5, 0.98], ['spruce', 1171.2, -848.5, 1.02], ['pine', 1170.5, -843.0, 0.94],
      ['birch', 1173.0, -845.5, 0.80], ['birch', 1173.5, -851.5, 0.75], ['spruce', 1174.5, -860.5, 0.90],
    ],
  },
]

const inPlantedPlot = (x: number, z: number) => planted.some(({ bounds: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1)


function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Each whorl carries textured branches pitched independently around the trunk.
function crown(random: () => number, kind: 'spruce' | 'pine' | 'birch', height: number, count: number) {
  const pos = [], uv = [], colors = [], indices = []
  const birch = kind === 'birch'
  const start = kind === 'pine' ? .53 : birch ? .34 : .16
  for (let b = 0; b < count; b++) {
    const t = b / count
    const a = b * 2.4 + random() * .6
    const y = height * (start + (.96 - start) * t)
    const span = (kind === 'spruce' ? 1 - t : Math.sqrt(1 - t)) * height * .21 + .45
    const r = span * (.72 + random() * .45)
    const up = r * ((birch ? .58 : -.36) + random() * .53 + t ** 4)
    const bank = random() * 2.9 - 1.45
    const dx = Math.cos(a), dz = Math.sin(a)
    const size = r * (count < 50 ? .94 : .62)
    const light = (.44 + .55 * t) * (.78 + .45 * random())
    const i = pos.length / 3
    for (const v of [0, 1]) for (const u of [-1, 1]) {
      const w = size * u * (v ? 1 : .58)
      pos.push(dx*r*v - dz*w*Math.cos(bank), y + up*v + w*Math.sin(bank), dz*r*v + dx*w*Math.cos(bank))
      uv.push((u+1)/2, v)
      const l = light * (v ? 1.45 : .62)
      colors.push(l * (birch ? 1.1 : .76), l, l * (birch ? .74 : 1.12))
    }
    indices.push(i,i+1,i+2,i+1,i+3,i+2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.userData.height = height
  return geo
}

// Split the forest into blocks for camera culling on the village streets.
export async function addNature(scene: THREE.Scene, wooded: (p: THREE.Vector3) => boolean) {
  const [fir, leaf, pineBark, birchBark] = await Promise.all(['pine','aspen','pine-bark','birch-bark'].map(async name => {
    const map = await new THREE.TextureLoader().loadAsync('./'+name+'.webp')
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapT = THREE.RepeatWrapping
    return map
  }))
  const foliage = [fir, leaf].map(map => new THREE.MeshLambertMaterial({
    map, side: THREE.DoubleSide, vertexColors: true, alphaTest: .44, alphaToCoverage: true,
  }))
  const bark = [pineBark, birchBark].map(map => {
    map.repeat.y = 5
    return new THREE.MeshLambertMaterial({map})
  })
  const trunk = new THREE.CylinderGeometry(.026,.21,1,7,1,true).translate(0,.5,0)
  const random = randomSource(81413)
  const models: Record<string, THREE.BufferGeometry> = {
    spruce: crown(random,'spruce',13,102),
    sapling: crown(random,'spruce',6.9,62),
    pine: crown(random,'pine',15.4,88),
    distantSpruce: crown(random,'spruce',14,37),
    distantPine: crown(random,'pine',15,36),
    birch: crown(random,'birch',10.7,112),
  }
  const treeKinds = ['spruce', 'pine', 'spruce', 'birch', 'pine', 'sapling']
  const transform = new THREE.Object3D()
  const tint = new THREE.Color()
  const sectionSize = 110
  const woodland = new THREE.Group()
  woodland.name = 'Tervola woodland and verges'
  scene.add(woodland)

  for (let x=-120;x<1730;x+=sectionSize) for(let z=-1250;z<550;z+=sectionSize){
    const instances: Record<string, { p: THREE.Vector3, scale: number, width: number, yaw: number, shade: number }[]> = Object.fromEntries(Object.keys(models).map(kind => [kind, []]))
    for(let i=0;i<180;i++){
      const p=new THREE.Vector3(x+random()*sectionSize,0,z+random()*sectionSize)
      if(!wooded(p))continue
      p.y=altitude(p.x,p.z)-.86
      const kind=random()<.68?(random()<.58?'distantSpruce':'distantPine'):treeKinds[Math.floor(random()*treeKinds.length)]
      const entry={p,scale:.66+random()*.72,width:.75+random()*.39,yaw:random()*tau,shade:.73+random()*.34}
      if(!inPlantedPlot(p.x,p.z))instances[kind].push(entry)
    }
    for (const plot of planted) for (const [kind, tx, tz, scale] of plot.trees) {
      if (tx < x || tx >= x + sectionSize || tz < z || tz >= z + sectionSize) continue
      const h = Math.abs(Math.sin(tx * 12.9898 + tz * 78.233) * 43758.5453) % 1
      const bush = scale < .42
      instances[kind].push({
        p: new THREE.Vector3(tx, altitude(tx, tz) - (bush ? 1.55 : .86), tz),
        scale,
        width: bush ? 1.35 : .88 + h * .24,
        yaw: h * tau,
        shade: .80 + ((h * 7) % 1) * .24,
      })
    }
    for (const [kind, placements] of Object.entries(instances)) {
      if (!placements.length) continue
      const height = models[kind].userData.height
      const type = kind === 'birch' ? 1 : 0
      const stems = new THREE.InstancedMesh(trunk, bark[type], placements.length)
      const mesh = new THREE.InstancedMesh(models[kind], foliage[type], placements.length)
      mesh.castShadow = !kind.startsWith('distant')
      mesh.receiveShadow = true
      for (const [i, { p, scale, width, yaw, shade }] of placements.entries()) {
        obstacle(p.x,p.z,.46,.46)
        transform.position.copy(p)
        transform.rotation.y = yaw
        transform.scale.set(scale * width, scale, scale * width)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
        transform.scale.set(scale, scale * height * .98, scale)
        transform.updateMatrix()
        stems.setMatrixAt(i, transform.matrix)
        mesh.setColorAt(i, tint.setRGB(shade * 1.02, shade, shade * 0.91))
      }
      mesh.computeBoundingSphere()
      woodland.add(mesh)
      stems.castShadow = mesh.castShadow
      stems.receiveShadow = true
      woodland.add(stems)
    }
  }
}

/* Adapted foliage and bark textures from EZ Tree
MIT License

Copyright (c) 2024 Daniel Greenheck

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
