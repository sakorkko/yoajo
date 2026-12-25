import * as T from 'three/webgpu'
import {attribute,cameraPosition,cameraViewMatrix,cos,dFdx,dFdy,diffuseColor,distance,float,instanceIndex,int,interleavedGradientNoise,luminance,mix,normalGeometry,normalView,outputStruct,positionGeometry,positionViewDirection,positionWorld,renderGroup,screenCoordinate,sin,smoothstep,texture,time,uniform,uniformArray,uv,varying,vec2,vec3,vec4} from 'three/tsl'
import {autumn,dyed,frost,snow,turning,white} from '../weather/season.js'
import {cutout} from '../render/stage.js'
import {breathe} from '../page/pace.js'
import {fineness} from '../page/phone.js'
import {gust,lean,noiseAt,wet,wind} from '../weather/weather.js'

// How the trees of the town look: their materials near by, and the pictures of whole trees that stand for them far off. A picture holds no
// light but the colour, the normals and how deep in the crown each spot is, so that it is lit, snowed on and turned yellow like the tree itself.

type Float=T.Node<'float'>;type Vec2=T.Node<'vec2'>;type Vec3=T.Node<'vec3'>;type Vec4=T.Node<'vec4'>
/** The numbers of a tree: where its foot is and how it is turned; its size across and up, its detail (in a picture its shape) and a number of its own;
 *  how readily it bends, how bright it is and which way it leans. */
const root=attribute<'vec4'>('root','vec4'),size=attribute<'vec4'>('size','vec4'),more=attribute<'vec4'>('more','vec4')
const give=attribute<'vec2'>('give','vec2'),light=attribute<'vec2'>('light','vec2')
/** From where the details are chosen, and how far fine, plain and rough trees go. nature.ts leaves out the same ones. */
export const eye=uniform(new T.Vector3()).setGroup(renderGroup),edges=uniform(new T.Vector3()).setGroup(renderGroup)
/** Where, as a part of its reach, a detail begins to give way to the next. */
export const FADE=.86

const turned=(p:Vec3,by:Float)=>{const c=cos(by),s=sin(by);return vec3(p.x.mul(c).add(p.z.mul(s)),p.y,p.z.mul(c).sub(p.x.mul(s)))}
const grain=(shift:number)=>interleavedGradientNoise(screenCoordinate.xy.add(shift))
/** Bent by the wind and leaning, `up` metres above its foot. */
const bent=(up:Float)=>lean(root.xyz,up,up.mul(up).mul(more.x),1.25).add(vec3(more.z,0,more.w).mul(up))
const blow=wind.mul(wind).mul(gust(root.xyz).mul(.75).add(.25)),flutter=sin(time.mul(10.5).add(give.y.mul(40)).add(give.x.mul(5)))
/** Each branch works by itself from the trunk outwards. Leaves stream downwind and flutter, needles hardly stir. */
function standing(stream:number,heave:number,shiver:number){
  const p=positionGeometry.mul(size.xyx),branch=sin(time.mul(2.9).add(give.y.mul(25)).add(root.x))
  const own=vec3(blow.mul(branch.mul(.35).add(.65)).mul(stream),blow.mul(branch).mul(heave).add(blow.sqrt().mul(flutter).mul(shiver)),blow.mul(flutter.add(branch)).mul(heave*.4)).mul(give.x)
  return turned(p,root.w).add(root.xyz).add(bent(p.y.max(0))).add(own)
}
const inView=(n:Vec3)=>cameraViewMatrix.mul(vec4(n,0)).xyz.normalize()
/** Towards the sun or the moon, for `lit`. */
export const sunny=uniform(new T.Vector3(0,1,0)).setGroup(renderGroup)
/** Where a crown looks for shadows: out of itself, or it would be black inside. */
const lit=positionWorld.add(sunny.mul(light.x.mul(1.6).add(.4)))
const away=distance(root.xyz,eye),gone=(edge:Float)=>smoothstep(edge.mul(FADE),edge,away)
/** A tree between two details is in both, each on the pixels that the other leaves out. */
const shown=grain(0).lessThan(varying(size.z.equal(0).select(float(1),gone(size.z.equal(1).select(edges.x,edges.y)))))
  .and(grain(0).greaterThanEqual(varying(gone(size.z.equal(0).select(edges.x,size.z.equal(1).select(edges.y,edges.z))))))

/** Light goes round the edge of a crown and, by `through`, on through its leaves towards whoever looks against it: greener through leaves, bluer through snow.
 *  A crown faces a low sun as the ground doesn't, so it takes less of the sun's colour, or the snow on it would be tan beside the snow below. */
class Crown extends T.PhongLightingModel{
  constructor(readonly through:Float){super(false)}
  direct({lightDirection,lightColor,reflectedLight}:T.LightingModelDirectInput){
    const to=lightDirection as Vec3,facing=normalView.dot(to).add(.3).div(1.3).clamp(),against=positionViewDirection.negate().dot(to).clamp()
    const glow=against.pow(4).mul(1.3).add(.3).mul(this.through),sun=lightColor as Vec3,tint=mix(mix(vec3(.85,1.1,.45),vec3(1.02,1,.35),turning),vec3(.8,.95,1.2),snow)
    ;(reflectedLight.directDiffuse as Vec3).addAssign(diffuseColor.rgb.mul(facing.add(tint.mul(glow))).mul(mix(vec3(luminance(sun)),sun,mix(.7,.3,snow))).mul(1/Math.PI))
  }
}
/** The sky lights a crown from above more than its normals say. */
const lifted=(n:Vec3)=>inView(n.add(vec3(0,.45,0)))
class Foliage extends T.MeshLambertNodeMaterial{
  static get type(){return 'Foliage'}
  constructor(readonly through:Float,options?:T.MeshLambertNodeMaterialParameters){super(options)}
  setupLightingModel(){return new Crown(this.through)}
}

// How much of the snow lies: on what is level and open to the sky, in clumps.
const lumps=()=>{const p=positionWorld,at=(k:number)=>noiseAt(vec2(p.x.add(p.y.mul(.6)),p.z.sub(p.y.mul(.7))).mul(k));return at(1.9).mul(.55).add(at(6.5).mul(.45))}
/** `holds` is `holding`, how level a spray lies and faces the sky. The needles on top show through it, by how bright `rgb`, the picture there, is. */
const laden=(holds:Float,sky:Float,rgb:Vec3)=>smoothstep(.25,.75,holds.mul(sky.mul(.5).add(.5)).add(lumps().sub(.5).mul(.7)).add(luminance(rgb).sub(.05).mul(2.5)).add(.12))
const holding=(level:Float,normal:Vec3)=>level.mul(.85).add(normal.y.mul(.2))
const hoar=(sky:Float)=>lumps().mul(.7).add(sky.mul(.35)).clamp(0,.85)
/** A tree's own number, and what its kind turns to. */
const luck=size.w.fract(),kind=int(size.w.floor())
/** How bare a tree is: each loses its leaves in its own time, and in autumn some are ahead of the others. */
const bare=snow.mul(1.5).sub(luck.mul(.5)).max(autumn.mul(smoothstep(.45,1,luck.mul(7).fract())).mul(.5)).clamp()
// The dyes of birch, aspen, rowan, alder, willow and bush, from the first tree of a kind to turn to the last.
const DYES=[[[1.6,1.65,.1],[2.6,1.6,.05]],[[2,1.65,.06],[3.3,1.15,.04]],[[3.1,.75,.1],[3.3,.3,.1]],[[.85,1.05,.38],[1.15,1.12,.22]],[[1.15,1.3,.25],[1.75,1.35,.14]],[[1.6,1.4,.1],[3,.55,.1]]]
const dyes=uniformArray<'vec3'>(DYES.flat().map(c=>new T.Vector3(...c)),'vec3')
/** What a tree's leaves turn to. Neighbours are alike, since they stand on the same ground. */
const dye=varying(mix(dyes.element(kind.mul(2)),dyes.element(kind.mul(2).add(1)),luck.mul(.65).add(smoothstep(.25,.75,noiseAt(root.xz.div(60))).mul(.35))))
/** How far they have: the leaves inside a crown are the last. A few trees are still half green. */
const ahead=varying(turning.mul(smoothstep(0,.35,luck.mul(3).fract()).mul(.6).add(1)))
const turnedBy=(sky:Float)=>ahead.sub(sky.oneMinus().mul(.65)).clamp()
/** Sprays are darker inside the crown, down to `least`. Their alpha rises by `filled` with each mip level, which keeps crowns as full far off as near by, and is cut at `cut`. */
const deep=(sky:Float,least:number)=>mix(float(least),float(1.15),sky)
const NEEDLES={least:.5,filled:.14,cut:.5},LEAVES={least:.45,filled:.2,cut:.4},TWIGS={least:.45,filled:.2,cut:.22},GREEN=vec3(1.2,1.42,1.2)
/** The mip level that is read. */
const coarse=(at:Vec2,wide:number)=>{const step=at.mul(wide),x=dFdx(step),y=dFdy(step);return x.dot(x).max(y.dot(y)).max(1).log2().mul(.5)}

export type Pictures={needles:T.Texture,leaves:T.Texture,bark:T.DataArrayTexture}
/** The materials of trees near by, and of what casts their shadows, which are drawn from instances of their own. */
export function near({needles,leaves,bark}:Pictures){
  const soaked=mix(float(1),light.x.mul(.3).add(.62),wet),normal=varying(turned(normalGeometry.div(size.xyx),root.w).normalize())
  const spray=(map:T.Texture,{least,filled,cut}:typeof NEEDLES,through:number,move:[number,number,number],color:(rgb:Vec3)=>Vec3,left:Float)=>{
    const m=new Foliage(light.x.mul(through),{side:T.DoubleSide,alphaTest:cut,...cutout}),q=texture(map,uv())
    m.maskNode=shown;m.receivedShadowPositionNode=lit;m.positionNode=standing(...move);m.normalNode=lifted(normal)
    m.colorNode=vec4(color(q.rgb).mul(deep(light.x,least)).mul(soaked).mul(varying(more.y)),q.a.mul(coarse(uv(),2048).mul(filled).add(1)).mul(left))
    const shade=new T.MeshBasicNodeMaterial({side:T.DoubleSide,alphaTest:.4})
    shade.positionNode=m.positionNode;shade.colorNode=vec4(0,0,0,q.a.mul(left))
    return {m,shade}
  }
  const p=positionWorld,tuft=noiseAt(vec2(p.x.add(p.y),p.z.sub(p.y)).mul(1.1)),lost=varying(bare)
  const fir=spray(needles,NEEDLES,.4,[.1,.07,.008],rgb=>rgb.mul(GREEN),float(1))
  // A gust turns up the pale undersides of leaves. They go in tufts.
  const leafy=spray(leaves,LEAVES,1,[.42,.17,.045],rgb=>dyed(rgb.mul(mix(vec3(1),vec3(1.3,1.32,1.5),varying(blow.mul(flutter.mul(.5).add(.5)).mul(give.x)))),dye,turnedBy(light.x)),smoothstep(0,.15,tuft.add(.2).sub(lost.mul(1.25))))
  const twigs=spray(leaves,TWIGS,.2,[.2,.1,.01],rgb=>rgb,smoothstep(.1,.6,lost))
  const shaded=white.mul(light.x.mul(.45).add(.65))
  frost(fir.m,laden(holding(light.y,normal),light.x,texture(needles,uv()).rgb),shaded)
  frost(twigs.m,hoar(light.x),shaded)
  const wood=new T.MeshLambertNodeMaterial(),shade=new T.MeshBasicNodeMaterial()
  wood.maskNode=shown;wood.positionNode=shade.positionNode=standing(.1,.05,0);wood.normalNode=inView(normal)
  wood.colorNode=stem(bark).mul(mix(1,.7,wet))
  frost(wood,smoothstep(.45,.75,normal.y.add(lumps().sub(.5).mul(.5))))
  return {fir,leafy,twigs,wood:{m:wood,shade}}
}
const tone=attribute<'vec2'>('tone','vec2')
/** The colour of bark: `tone` is where it has changed and which bark it is. A birch's is dark where it isn't white, a pine's turns from grey to orange. */
function stem(bark:T.DataArrayTexture){
  const q=texture(bark,uv()).depth(int(varying(tone.y).add(.5))).rgb
  return tone.y.lessThan(1.5).select(mix(q,vec3(.5,.21,.09).mul(luminance(q).mul(5).add(.35)),tone.x),mix(vec3(.045,.03,.028),q,tone.x))
}

/** Views round a tree and how high they are taken from, a cell of the picture in pixels, and how many shapes lie beside each other. */
const ROUND=8,HIGH=[.05,.7],W=64*fineness,H=128*fineness,ACROSS=8,FINER=4
export type Shape={wood:T.BufferGeometry,sprays:T.BufferGeometry,needles:boolean,dye?:number,tall:number,wide:number}
/** Takes the pictures of all shapes and returns the material that draws them, on the quad `card`. Those with needles come first; any other tree, of shape `s`, loses its leaves for shape `s+toBare`. */
export async function taken(renderer:T.WebGPURenderer,shapes:Shape[],{needles,leaves,bark}:Pictures,toBare:number){
  // A frame is twice as high as wide and holds the tree from any side.
  const frames=shapes.map(({tall,wide})=>Math.max(Math.hypot(tall,wide)*1.02,wide*2.05)),frame=uniform(1),tall=uniform(1)
  const view=instanceIndex.toFloat(),around=view.mod(ROUND),row=view.div(ROUND).floor(),a=around.mul(2*Math.PI/ROUND),e=mix(float(HIGH[0]),float(HIGH[1]),row)
  const axes=(a:Float,e:Float)=>({right:vec3(cos(a),0,sin(a).negate()),up:vec3(sin(a).mul(sin(e)).negate(),cos(e),cos(a).mul(sin(e)).negate()),out:vec3(sin(a).mul(cos(e)),sin(e),cos(a).mul(cos(e)))})
  const {right,up,out}=axes(a,e),p=positionGeometry.sub(vec3(0,tall.mul(.5),0))
  const place=vec4(around.add(.5).add(p.dot(right).div(frame).mul(2)).div(ROUND).mul(2).sub(1),float(1).sub(row.add(.5).sub(p.dot(up).div(frame)).div(HIGH.length).mul(2)),p.dot(out).div(frame).mul(.45).add(.5),1)
  const print=(color:Vec3,alpha:Float,sky:Float,level:Float)=>{
    const m=new T.NodeMaterial(),n=varying(normalGeometry).normalize()
    m.side=T.DoubleSide;m.blending=T.NoBlending;m.vertexNode=place
    m.maskNode=alpha.greaterThan(.4)
    m.colorNode=vec4(color.max(0).sqrt().min(1),1)
    // The picture of these is cleared to an alpha of 1. The normal's height goes with how level the spray is, since both say how much snow it holds.
    m.outputNode=outputStruct(vec4(color.max(0).sqrt().min(1),1),vec4(n.x.mul(.5).add(.5),n.z.mul(.5).add(.5),sky,holding(level,n).add(.2).div(1.25))) as T.Node
    return m
  }
  const spray=(map:T.Texture,{least,filled}:typeof NEEDLES)=>{const q=texture(map,uv());return print((map===needles?q.rgb.mul(GREEN):q.rgb).mul(deep(light.x,least)),q.a.mul(coarse(uv(),2048).mul(filled).add(1)),light.x,light.y)}
  const fir=spray(needles,NEEDLES),leaf=spray(leaves,LEAVES),wood=print(stem(bark),float(1),float(.6),float(0))
  const target=(w:number,h:number,depthBuffer:boolean)=>new T.RenderTarget(w,h,{count:2,depthBuffer,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter})
  const sheet=target(W*FINER*ROUND,H*FINER*HIGH.length,true),all=target(W*ROUND*ACROSS,H*HIGH.length*Math.ceil(shapes.length/ACROSS),false)
  const copy=new T.NodeMaterial(),level=float(Math.log2(FINER))
  copy.depthTest=copy.depthWrite=false;copy.blending=T.NoBlending
  copy.colorNode=texture(sheet.textures[0],uv()).level(level)
  copy.outputNode=outputStruct(texture(sheet.textures[0],uv()).level(level),texture(sheet.textures[1],uv()).level(level)) as T.Node
  const quad=new T.QuadMesh(copy),stage=new T.Scene(),camera=new T.OrthographicCamera(),was=renderer.getClearColor(new T.Color()),wasAlpha=renderer.getClearAlpha(),{autoClear}=renderer
  // Kept to the end: three.js drops a shader with the last mesh that has it, and would make it anew for the next tree.
  const used:T.InstancedMesh[]=[]
  for(const [i,shape] of shapes.entries()){
    renderer.setClearColor(0,0)
    frame.value=frames[i];tall.value=shape.tall
    const meshes=[new T.InstancedMesh(shape.wood,wood,ROUND*HIGH.length),new T.InstancedMesh(shape.sprays,shape.needles?fir:leaf,ROUND*HIGH.length)]
    for(const m of meshes)m.frustumCulled=false
    stage.add(...meshes)
    renderer.autoClear=true;renderer.setRenderTarget(sheet);renderer.render(stage,camera)
    stage.remove(...meshes);used.push(...meshes)
    all.viewport.set(i%ACROSS*W*ROUND,Math.floor(i/ACROSS)*H*HIGH.length,W*ROUND,H*HIGH.length)
    // The mips are made after the last one.
    for(const t of all.textures)t.generateMipmaps=i===shapes.length-1
    renderer.autoClear=!i;renderer.setRenderTarget(all);quad.render(renderer)
    // Others draw too while this breathes.
    renderer.setRenderTarget(null);renderer.setClearColor(was,wasAlpha);renderer.autoClear=autoClear
    await breathe()
  }
  sheet.dispose();for(const m of [...used,fir,leaf,wood,copy])m.dispose()

  const sizes=uniformArray<'vec2'>(shapes.map(({tall},i)=>new T.Vector2(frames[i],tall)),'vec2'),mine=sizes.element(int(size.z.add(.5)))
  const heart=root.xyz.add(vec3(0,mine.y.mul(size.y).mul(.5),0)),to=cameraPosition.sub(heart),flat=to.xz.length().max(.01),way=to.x.atan(to.z),rise=to.y.atan(flat).max(0)
  const face=axes(way,rise),corner=positionGeometry.xy,side=corner.x.mul(mine.x).mul(size.x).mul(.5),high=corner.y.mul(mine.x).mul(size.y)
  const stands=heart.add(face.right.mul(side)).add(face.up.mul(high))
  // Nearer by the tree itself stands there, and the picture is drawn into a point.
  const here=varying(gone(edges.z)),kept=here.greaterThan(0).select(float(1),float(0))
  const conifer=varying(size.z.lessThan(shapes.filter(s=>s.needles).length-.5).select(float(1),float(0)))
  const m=new Foliage(float(1).sub(conifer.mul(.6)),{side:T.DoubleSide,alphaTest:.3,...cutout})
  m.positionNode=mix(root.xyz,stands.add(bent(high.add(mine.y.mul(size.y).mul(.5)).max(0))),kept)
  m.maskNode=grain(0).lessThan(here)
  // Between two views it is drawn from both, by the pixel.
  const at=way.sub(root.w).div(2*Math.PI/ROUND).add(ROUND*4),first=varying(at.floor()),next=varying(at.fract()),climb=varying(smoothstep(.2,.55,rise))
  const column=first.add(.5).floor().add(grain(17).lessThan(smoothstep(.25,.75,next)).select(float(1),float(0))).mod(ROUND),line=grain(41).lessThan(climb).select(float(1),float(0))
  const lost=varying(bare),shape=varying(size.z),which=shape.add(.5).floor().add(conifer.lessThan(.5).and(grain(73).lessThan(lost)).select(float(toBare),float(0)))
  const inCell=varying(corner.add(.5)),cells=vec2(ROUND*ACROSS,HIGH.length*Math.ceil(shapes.length/ACROSS))
  const spot=vec2(which.mod(ACROSS).mul(ROUND).add(column).add(inCell.x),which.div(ACROSS).floor().mul(HIGH.length).add(line).add(inCell.y.oneMinus())).div(cells)
  const steps=[dFdx(inCell).div(cells),dFdy(inCell).div(cells)] as const,read=(i:number)=>texture(all.textures[i],spot).grad(...steps)
  const colour=read(0).toVar(),shape2=read(1).div(colour.a.max(.004)).toVar(),nx=shape2.x.mul(2).sub(1),nz=shape2.y.mul(2).sub(1),sky=shape2.z
  const n=turned(vec3(nx,nx.mul(nx).add(nz.mul(nz)).oneMinus().max(0).sqrt(),nz),varying(root.w)),holds=read(1).a.sub(colour.a.oneMinus()).div(colour.a.max(.004)).mul(1.25).sub(.2)
  const leafy=conifer.oneMinus().mul(lost.oneMinus())
  m.normalNode=lifted(n)
  const own=colour.rgb.div(colour.a.max(.004)).pow(2)
  m.colorNode=vec4(dyed(own,dye,turnedBy(sky).mul(leafy)).mul(mix(float(1),sky.mul(.3).add(.62),wet)).mul(varying(more.y)),colour.a.mul(coarse(inCell.mul(vec2(W,H)),1).mul(.22).add(1)))
  frost(m,mix(hoar(sky).mul(smoothstep(.1,.6,lost)),laden(holds,sky,own),conifer),white.mul(sky.mul(.45).add(.65)))
  return m as T.Material
}
