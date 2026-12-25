import * as THREE from 'three/webgpu'
import { abs, materialEmissive, mix, normalView, positionGeometry, positionViewDirection, positionWorld, reflectVector, sin, smoothstep, time, uniform, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { fitCabin, type Panel } from './cabin.js'
import { createDriver, type Point, type Seat } from './driver.js'
import { createEggs } from './basketModel.js'
import { cabin as hull, createWreck, pieces, scratched } from './crash.js'
import { damaged } from './damage.js'
import { batchTree } from '../render/models.js'
import { ownPlate } from './plate.js'
import { daylight, night } from '../weather/daytime.js'
import { air, noiseAt } from '../weather/weather.js'
import { bonnetOrChase, chase, followWheels, liftOf, turnWheels, tyres, wheelie, type RideModel } from './rideModel.js'
import { fitWipers, glassOf, screens } from './wipers.js'

function paintTexture(width: number, height: number, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  // A canvas on the graphics card comes out black as a texture in some browsers, and this keeps it off there.
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  paint(context, width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// Meshes that move together can share a draw call when their materials match.
function batchMeshes(group: THREE.Group) {
  const batches = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>()
  for (const mesh of group.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
    const key = `${mesh.material.id}:${mesh.castShadow}:${mesh.receiveShadow}:${Boolean(mesh.geometry.index)}`
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key)!.push(mesh)
  }
  for (const meshes of batches.values()) {
    if (meshes.length === 1) continue
    const geometry = mergeGeometries(meshes.map(mesh => {
      mesh.updateMatrix()
      return mesh.geometry.applyMatrix4(mesh.matrix)
    }))
    const { material, castShadow, receiveShadow } = meshes[0]
    const batch = new THREE.Mesh(geometry, material)
    batch.castShadow = castShadow
    batch.receiveShadow = receiveShadow
    group.remove(...meshes)
    group.add(batch)
  }
}

// The player's cars, models/r32.sculta, w124.sculta and felicia.sculta, share one set of materials: their paint,
// glass and lamp materials become the game's clearcoat, night glass and lit lamps. The wheel_* groups
// pivot at the hubs. Plates sit on each model's rear recess, in glb space.
const plates = { r32: [0, .484, 2.242], w124: [0, .728, 2.482], felicia: [0, .706, 1.856] } as const
const frontPlates = { r32: undefined, w124: [0, .428, -2.17], felicia: [0, .428, -1.992] } as const
const seats: Record<keyof typeof plates, Seat & { eye: Point }> = {
  r32: { hips: [.345, .46, .06], wheel: [.375, .85, -.215], eye: [.365, 1.12, .1] },
  w124: { hips: [-.37, .5, .06], wheel: [-.37, .88, -.3], eye: [-.37, 1.15, .05] },
  felicia: { hips: [-.335, .5, -.06], wheel: [-.335, .85, -.42], eye: [-.335, 1.14, -.07] },
}
// White figures on the coupe's two large dials, the Mercedes with its speed in the middle, and the plain green-lit ones of the Felicia.
const panels: Record<keyof typeof plates, Panel> = {
  r32: { at: [.375, .895, -.352], tilt: .2, size: [.29, .135], ink: '#f2f2ee', glow: '#ff9a4a', needle: '#ff5a1c',
    speed: { at: [.062, .004], r: .056, to: 280, step: 40, text: 'km/h' }, revs: { at: [-.062, .004], r: .056, to: 10, step: 1, full: .8, red: 8, text: 'x1000' }, mirror: [.1, 1.17, -.341, .218, .048], small: [[-.133, -.03, .017, 'CH', .5], [.133, -.03, .017, 'EF', .7]] },
  w124: { at: [-.37, .945, -.392], tilt: .2, size: [.35, .12], ink: '#f4f1e6', glow: '#ffc27a', needle: '#ff8a2a',
    speed: { at: [0, 0], r: .056, to: 240, step: 40, text: 'km/h' }, revs: { at: [.113, 0], r: .047, to: 6, step: 1, full: .85, red: 5, text: 'x1000' }, mirror: [-.17, 1.19, -.337, .24, .054], small: [[-.113, .022, .024, 'CH', .5], [-.113, -.034, .024, 'EF', .8]] },
  felicia: { at: [-.335, .92, -.496], tilt: .3, size: [.32, .11], face: '#101214', ink: '#e8efe9', glow: '#7dff9a', needle: '#ff4a2a',
    speed: { at: [.07, 0], r: .05, to: 180, step: 20, text: 'km/h' }, revs: { at: [-.07, 0], r: .05, to: 7, step: 1, full: .86, red: 6, text: 'x1000' }, mirror: [-.07, 1.205, -.507, .222, .046], small: [[0, .024, .02, 'CH', .5], [0, -.034, .02, 'EF', .45]] },
}
const tin = new THREE.MeshStandardMaterial({ color: '#8d9298', metalness: .6, roughness: .4 })
const lit = (color: THREE.ColorRepresentation) => new THREE.MeshBasicMaterial({ color, toneMapped: false })
const paint = new THREE.MeshPhysicalNodeMaterial({
  roughness: .23, metalness: .36, clearcoat: 1, clearcoatRoughness: .07,
})
/** How shiny the wax on the paint is: 0 is none, 1 a show car. */
const SHINE = .6
// The scene's reflections are a smooth sky with nothing in front of it. The wax mirrors that sky down to a tree line
// some 25 m off, which glides along the body as the car moves, and most where one looks along the panel.
const up = reflectVector.y, seen = positionWorld.xz.add(reflectVector.xz.mul(25))
const treetops = noiseAt(seen.div(7)).mul(.16).add(noiseAt(seen.div(19)).mul(.16)).add(.02)
const mirrored = air.rgb.mul(mix(vec3(1), mix(vec3(.2, .27, .45), vec3(.13, .25, .45), daylight), smoothstep(.1, .6, up)))
const grazing = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(3)
// By day only the paint's own glow fades, which `fade` would do to the mirrored sky too.
paint.userData.fades = true
paint.emissiveNode = materialEmissive.mul(night).add(mirrored.mul(smoothstep(treetops, treetops.add(.05), up)).mul(grazing.mul(.8).add(.16)).mul(SHINE))
/** The paint that all the garden gnomes give: real metal, unlike the others. */
export const GOLD = '#ffb62e'
// The paint of the cars that a crash can break.
const coat = scratched(paint), coats = [paint, coat]
function dye(coat: THREE.MeshPhysicalNodeMaterial, color: THREE.ColorRepresentation) {
  const gold = color === GOLD
  coat.color.set(color)
  coat.metalness = gold ? .92 : .36
  coat.emissive.copy(coat.color).multiplyScalar(gold ? .2 : .115)
}
function setPaint(color: THREE.ColorRepresentation) {
  for (const coat of coats) dye(coat, color)
}
setPaint('#246dff')
const glass = new THREE.MeshPhysicalMaterial({
  color: '#0c182b', roughness: .11, metalness: .52, clearcoat: 1, clearcoatRoughness: .09,
  emissive: '#081126',
})
export const brakes = lit('#ff0827')
const swaps: Record<string, THREE.Material> = { paint, glass, taillight: brakes, headlight: lit('#ecfbff'), indicator: lit('#ff9a2e'), tailcore: lit('#c8101e') }

// Nitrous burns blue out of the exhausts, whose ends these are in glb space. The cars share the flame.
const exhausts = { r32: [[-.515, .262, 2.25]], w124: [[-.47, .268, 2.52], [-.526, .268, 2.52]], felicia: [[-.48, .236, 1.87]] } as const
const burning = uniform(0)
const flame = new THREE.MeshBasicNodeMaterial({ name: 'flames', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
const along = positionGeometry.z, flicker = sin(time.mul(71)).mul(.5).add(sin(time.mul(113))).mul(.1).add(1)
flame.positionNode = positionGeometry.mul(vec3(1, 1, burning.mul(flicker)))
flame.colorNode = mix(vec3(.75, .9, 1.6), vec3(.08, .22, 1.5), smoothstep(0, .45, along)).mul(smoothstep(0, .55, abs(normalView.z))).mul(along.oneMinus()).mul(burning).mul(1.6)
const plume = new THREE.ConeGeometry(1, 1, 20, 8, true).rotateX(Math.PI / 2).translate(0, 0, .5)

/** One of the player's cars. With `lamps`, the material of its tail lamps, it is another player's: in a paint of its own, without wipers, and whole with few parts to draw unless it `breaks`. */
export function createCar(model: keyof typeof plates, group: THREE.Group, lamps?: THREE.Material, breaks = !lamps): RideModel {
  // Spin about the steered axle, not the body's.
  const wheels = ['fl', 'fr', 'rl', 'rr'].map(corner => group.getObjectByName(`wheel_${corner}`)!)
  const { group: seated, phone, passenger, headless, update } = createDriver(group, seats[model])
  const breakable = breaks ? damaged[model] : undefined, own = lamps && (breaks ? scratched(paint) : paint.clone()), skin = own ?? coat, windows: THREE.Material[] = [], materials: Record<string, THREE.Material> = { ...swaps, paint: skin, taillight: lamps ?? brakes }
  // Its windows are its own, since they clear for whoever sits inside.
  group.traverse(o => {
    const { material } = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
    if ((material?.name === 'tint' || material?.name === 'laminated') && !materials[material.name]) windows.push(materials[material.name] = material.clone())
  })
  const parts = pieces(group, breakable ?? {}, materials)
  batchTree(group, materials, new Set([...wheels, seated, ...[...parts.values()].map(part => part.group)]))
  for (const wheel of wheels) {
    if (!breakable) batchTree(wheel, materials)
    wheel.rotation.order = 'YXZ'
  }
  // Glass that can break is in panes, and the wipers need the front and the rear one together.
  const pane = (name: string) => parts.get(name)!.group.children[0] as THREE.Mesh
  const panes = breakable && [...parts.values()].filter(({ kind }) => kind === 'glass').map(({ name }) => pane(name))
  const glass = breakable ? mergeGeometries([pane('screen_f').geometry, pane('screen_r').geometry]) : glassOf(group.children as THREE.Mesh[], 'tint')
  const wipe = own ? undefined : fitWipers(group, screens[model], glass, panes, parts.get('screen_r')?.home)

  const numberPlate = (text: string) => paintTexture(512, 122, (c, w, h) => {
    const wash = c.createLinearGradient(0, 0, 0, h)
    wash.addColorStop(0, '#ffffff')
    wash.addColorStop(1, '#a7b5ca')
    c.fillStyle = wash
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#164897'
    c.fillRect(0, 0, 57, h)
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.font = 'bold 24px sans-serif'
    c.fillText('FIN', 29, 103)
    c.fillStyle = '#fbe977'
    for (let i = 0; i < 12; i++) c.fillRect(26 + 18 * Math.sin(i * Math.PI / 6), 36 + 18 * Math.cos(i * Math.PI / 6), 5, 5)
    c.fillStyle = '#091021'
    c.font = 'bold 98px sans-serif'
    c.fillText(text, 282, 96, 420)
  })
  const face = new THREE.MeshBasicMaterial({ map: numberPlate(own ? '' : ownPlate), toneMapped: false })
  function plate(at: readonly number[], name: string) {
    const front = at[2] < 0, geometry = new THREE.PlaneGeometry(.5, .11, 8, 2), back = geometry.clone().rotateY(Math.PI)
    const holder = parts.get(name)?.group ?? group
    for (const [side, material] of [[geometry, face], [back, tin]] as const) {
      side.rotateY(front ? Math.PI : 0).translate(at[0], at[1], at[2])
      holder.add(new THREE.Mesh(side, material))
    }
  }
  plate(plates[model], 'plate_r')
  const at = frontPlates[model]
  if (at) plate(at, 'plate_f')
  const flames = exhausts[model].map(at => {
    const mesh = new THREE.Mesh(plume, flame)
    mesh.position.fromArray(at); mesh.scale.set(.075, .075, .95)
    mesh.visible = false
    group.add(mesh)
    return mesh
  })
  const wreck = breakable && createWreck(group, parts, wheels, [seated, ...flames], skin, hull(breakable, seats[model].hips[0])), film = bonnetOrChase()
  const cabin = fitCabin(group, seats[model].eye, panels[model], { headless }, windows)
  return {
    group, cabin: true, phone, passenger, setPaint: own ? color => dye(own, color) : setPaint, contacts: tyres(wheels, .21), repair: wreck?.repair, broken: wreck?.broken, blows: wreck?.blows, take: wreck?.take, lit: wreck?.lit,
    setPlate(text) {
      face.map!.dispose()
      face.map = numberPlate(text)
    },
    animate(v, frame) {
      if (v.crash) wreck?.hit(v)
      if (!own) burning.value = THREE.MathUtils.damp(burning.value, +(v.boost && frame.mounted), 14, frame.dt)
      for (const mesh of flames) mesh.visible = !own && burning.value > .02
      turnWheels(wheels, v, frame, wheels[0].position.y)
      update(v.steer, frame.mounted)
      cabin.update(v, frame)
      wheelie(group, wheels[2].position, liftOf(v) * .215)
      group.rotation.z = 0
      v.broken = !!wreck?.update(v, frame.dt)
      wipe?.(frame.dt, frame.mounted)
    },
    camera(camera, v, view) {
      ;(view.mode === 3 && !view.tuning ? cabin.camera : film)(camera, v, view)
      wreck?.jolt(camera)
    },
  }
}


// The front hubs steer independently of wheel spin. The rear freewheel allows coasting.
export function createTrike():RideModel{
  const group=new THREE.Group()
  const finish=(color:THREE.ColorRepresentation)=>new THREE.MeshStandardMaterial({color,roughness:.52})
  const frame=finish(0x894aff),rubber=finish(0x151721),silver=finish(0xb9c7d4)
  const shorts=finish(0x22263b),jersey=finish(0xef4825),skin=finish(0xb87554)
  const white=new THREE.MeshBasicMaterial({color:0xe9ffff})
  const red=new THREE.MeshBasicMaterial({color:0xff1235})
  const V=THREE.Vector3
  function oval(m:THREE.Material,x:number,y:number,z:number,a:number,b:number,c:number){
    const part=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),m)
    part.position.set(x,y,z);part.scale.set(a,b,c)
    group.add(part)
    return part
  }
  function align(part:THREE.Object3D,a:THREE.Vector3,b:THREE.Vector3){
    const delta=b.clone().sub(a)
    part.position.lerpVectors(a,b,.5)
    part.scale.y=delta.length()
    part.quaternion.setFromUnitVectors(new V(0,1,0),delta.normalize())
  }
  function tube(m:THREE.Material,r:number,a?:number[],b?:number[],parent=group){
    const part=new THREE.Mesh(new THREE.CylinderGeometry(r,r,1,10),m)
    parent.add(part)
    if(a)align(part,new V(...a),new V(...b!))
    return part
  }
  function ring(parent:THREE.Object3D,m:THREE.Material,x:number,y:number,z:number,r:number,width:number){
    const part=new THREE.Mesh(new THREE.TorusGeometry(r,width,10,64),m)
    part.rotation.y=Math.PI/2
    part.position.set(x,y,z)
    parent.add(part)
    return part
  }
  const wheels=[-.54,.54,0].map(x=>{
    const wheel=new THREE.Group()
    wheel.position.set(x,.34,x?-.63:.63)
    wheel.rotation.order='YXZ'
    ring(wheel,rubber,0,0,0,.313,.027)
    ring(wheel,silver,0,0,0,.285,.012)
    tube(silver,.032,[-.065,0,0],[.065,0,0],wheel)
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16
      tube(silver,.002,[i%2?.032:-.032,0,0],[0,.285*Math.cos(a),.285*Math.sin(a)],wheel)
    }
    tube(white,.008,[0,.2,0],[0,.25,0],wheel)
    batchMeshes(wheel)
    return wheel
  })
  const crank=[0,.315,.08],seat=[0,.91,.21],stem=[0,.86,-.4]
  tube(frame,.033,crank,seat)
  tube(frame,.036,crank,stem)
  tube(frame,.026,[0,.76,.18],stem)
  tube(frame,.036,stem,[0,.34,-.63])
  tube(frame,.033,[-.54,.34,-.63],[.54,.34,-.63])
  tube(silver,.018,stem,[0,1.05,-.35])
  tube(silver,.016,[-.34,1.05,-.35],[.34,1.05,-.35])
  oval(rubber,0,.91,.2,.125,.043,.16)
  oval(red,0,.84,.869,.052,.025,.022)
  oval(white,0,1.05,-.404,.045,.04,.034)
  ring(group,silver,.085,.315,.08,.105,.012)
  ring(group,silver,.085,.34,.63,.043,.009)
  oval(shorts,0,1,.19,.16,.12,.14)
  oval(jersey,0,1.27,.065,.201,.342,.143).rotation.x=-.42
  oval(white,0,1.34,.043,.204,.031,.148).rotation.x=-.42
  tube(skin,.067,[0,1.46,-.04],[0,1.59,-.085])
  oval(skin,0,1.66,-.114,.112,.138,.119)
  oval(rubber,0,1.68,-.14,.119,.039,.115)
  oval(white,0,1.746,-.11,.135,.091,.165)
  for(const x of [-.065,0,.065])oval(rubber,x,1.82-x*x*3,-.11,.014,.021,.093)
  for(const s of [-1,1]){
    tube(rubber,.005,[.085,.315+s*.105,.08],[.085,.34+s*.043,.63])
    tube(frame,.016,[s*.066,.34,.63],[s*.036,.315,.08])
    tube(frame,.014,[s*.066,.34,.63],[s*.035,.78,.18])
    tube(frame,.02,[s*.45,.34,-.63],[0,.54,-.54])
    tube(rubber,.023,[s*.22,1.05,-.35],[s*.35,1.05,-.35])
    tube(jersey,.063,[s*.148,1.451,-.01],[s*.246,1.235,-.113])
    tube(skin,.044,[s*.246,1.235,-.113],[s*.285,1.06,-.35])
    oval(rubber,s*.285,1.06,-.35,.052,.052,.06)
  }
  tube(silver,.012,[-.17,1.05,-.35],[-.17,1.123,-.35])
  const bell=new THREE.Mesh(new THREE.CylinderGeometry(.062,.014,.125,28,1,true),silver)
  bell.rotation.x=-Math.PI/2
  bell.position.set(-.17,1.123,-.423)
  group.add(bell)
  ring(group,silver,-.17,1.123,-.486,.062,.005).rotation.y=0
  oval(rubber,-.17,1.123,-.473,.055,.055,.005)
  // Woven pannier on a rack that clears the rear tyre.
  const wicker=finish(0xae622d),cane=finish(0xe4aa60)
  const fur=finish(0xf58329),cream=finish(0xffeed4),stripe=finish(0x9b3b13)
  for(const s of [-1,1]){
    tube(silver,.012,[s*.077,.34,.63],[s*.158,.739,.85])
    tube(silver,.012,[s*.158,.739,.85],[s*.158,.739,.428])
    tube(silver,.012,[s*.158,.739,.428],[0,.79,.2])
  }
  const basket=new THREE.Mesh(new THREE.CylinderGeometry(.243,.192,.244,40,1,true),wicker),under=new THREE.Mesh(new THREE.CircleGeometry(.192,40).rotateX(Math.PI/2),wicker)
  basket.position.set(0,.866,.664);under.position.set(0,.744,.664)
  for(const part of [basket,under]){part.scale.z=.87;group.add(part)}
  for(let i=0;i<13;i++){
    const hoop=ring(group,i%2?cane:wicker,0,.748+i*.02,.664,.195+i*.0042,i===12?.016:.009)
    hoop.rotation.set(Math.PI/2,0,0);hoop.scale.y=.87
  }
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16,x=Math.cos(a),z=Math.sin(a)*.87
    tube(cane,.006,[.197*x,.75,.664+.197*z],[.248*x,.99,.664+.248*z])
  }
  // The cat and its cushion, which make room for eggs.
  const seated=new THREE.Group(),bodyStart=group.children.length
  oval(shorts,0,.99,.664,.234,.026,.202)
  oval(fur,0,.994,.674,.143,.157,.129)
  oval(cream,0,1.02,.779,.09,.116,.048)
  for(const s of [-1,1])oval(cream,s*.101,1,.862,.047,.034,.054)
  const tail=new THREE.CatmullRomCurve3([[.13,1,.68],[.24,1.034,.713],[.295,.945,.738],[.288,.811,.768],[.342,.799,.8]].map(p=>new V(...p)))
  group.add(new THREE.Mesh(new THREE.TubeGeometry(tail,24,.029,10,false),fur))
  oval(cream,.342,.799,.8,.034,.033,.031)
  seated.add(...group.children.slice(bodyStart))
  batchMeshes(seated);batchMeshes(group)
  const cat=new THREE.Group(),pink=finish(0xf47f83)
  const faceStart=group.children.length
  oval(fur,0,0,0,.142,.118,.119)
  for(const s of [-1,1]){
    for(const inner of [false,true]){
      const ear=new THREE.Mesh(new THREE.ConeGeometry(inner?.044:.064,inner?.093:.143,4),inner?pink:fur)
      ear.position.set(s*.093,.097,inner?.042:.004)
      ear.rotation.z=-s*.32;ear.rotation.y=.78;group.add(ear)
    }
    oval(rubber,s*.055,.008,.109,.021,.027,.014)
    oval(white,s*.05,.017,.122,.006,.007,.004)
    oval(cream,s*.029,-.039,.111,.048,.036,.023)
    oval(stripe,s*.046,.075,.08,.011,.036,.017).rotation.z=-s*.26
    for(let i=0;i<3;i++)tube(cream,.002,[s*.058,-.04,.127],[s*.165,-.026-i*.021,.108])
  }
  oval(stripe,0,.081,.083,.012,.037,.019)
  oval(pink,0,-.023,.135,.017,.012,.009)
  cat.add(...group.children.slice(faceStart))
  batchMeshes(cat)
  cat.position.set(0,1.147,.744)
  seated.add(cat);group.add(seated)
  const {eggs,update,settle}=createEggs(group,seated)
  const bulb=oval(jersey,-.17,1.123,-.306,.048,.049,.067)
  const lamp=new THREE.SpotLight(0xe4f6ff,55,26,.55,.72,1.45)
  lamp.position.set(0,1.05,-.46)
  lamp.target.position.set(0,0,-9)
  group.add(...wheels,lamp,lamp.target)
  const legs=[-1,1].map(s=>({
    s,hip:new V(s*.122,1,.19),thigh:tube(shorts,.077),shin:tube(skin,.046),
    knee:oval(skin,0,0,0,.061,.061,.061),arm:tube(silver,.014),
    shoe:oval(white,0,0,0,.056,.046,.128),pedal:oval(rubber,0,0,0,.075,.016,.06)
  }))
  let phase=0
  function pedal(distance:number){
    phase+=distance/1.02
    for(const {s,hip,thigh,shin,knee,shoe,arm,pedal} of legs){
      const foot=pedal.position.set(s*.139,.315+s*.17*Math.cos(phase),.08-s*.17*Math.sin(phase))
      align(arm,new V(s*.098,.315,.08),foot)
      shoe.position.copy(foot);shoe.position.y+=.05
      const ankle=shoe.position.clone();ankle.z+=.053;ankle.y+=.035
      // Solve two equal leg segments with the knee bent toward the handlebars.
      const d=ankle.clone().sub(hip)
      const bend=new V(0,-d.z,d.y).normalize().multiplyScalar(Math.sqrt(Math.max(0,.41**2-d.lengthSq()/4)))
      knee.position.lerpVectors(hip,ankle,.5).add(bend)
      align(thigh,hip,knee.position);align(shin,knee.position,ankle)
    }
  }
  pedal(0)
  return {
    group,eggs,repair:settle,contacts:tyres(wheels,.05),setPaint(color){frame.color.set(color);frame.metalness=color===GOLD?.8:0;frame.roughness=color===GOLD?.28:.52},
    animate(v,frame){
      const {travelled,input:{gas,brake,hand,shift},honking,dt}=frame
      const lift=liftOf(v)
      turnWheels(wheels,v,frame,.34)
      if(gas&&!brake&&(!hand||shift))pedal(travelled)
      wheelie(group,wheels[2].position,lift*.83)
      bulb.scale.y=THREE.MathUtils.damp(bulb.scale.y,honking?.024:.049,24,dt)
      cat.rotation.set(-.35*lift,.34*Math.sin(performance.now()*.0016),-.16*v.steer)
      update(dt)
    },
    camera(camera,v,view){
      const {tuning,mode}=view,hood=!tuning&&mode===2,lift=liftOf(v)
      const height=hood?1.64+lift*.28:tuning?1.22:mode?3.1:1.98
      chase(camera,v,view,followWheels(v,view),hood?-.27:tuning?3.2:mode?6:4.45,height,tuning?0:5.5,tuning?.78:hood?1.08+lift*1.35:.94+lift*.24)
    },
  }
}
