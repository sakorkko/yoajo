import * as T from 'three/webgpu'
import {Break,Fn,If,Loop,abs,cameraPosition,cameraViewMatrix,cross,dot,exp2,float,int,interleavedGradientNoise,ivec2,luminance,max,min,mix,normalView,normalViewGeometry,normalWorld,normalize,outputStruct,positionWorld,property,reflect,screenCoordinate,smoothstep,texture,uniform,uv,vec2,vec3,vec4} from 'three/tsl'
import {wet} from './weather.js'

// PROTOTYPE, only with ?mirror= in the address: what stands around a wet road, mirrored in it. Three ways to compare, and L
// goes through them while driving.
// ssr: each frame's picture is searched for what its ground mirrors, and the next frame's ground shows it.
// planar: the scene is drawn once more as seen from under the ground, for puddles and water, blurred on the wet road.
// both: the second for puddles and water, the first for the rest of the wet road.
const NAMES=['off','ssr','planar','both'] as const
export type Mirror=typeof NAMES[number]
const query=new URLSearchParams(location.search),asked=query.get('mirror') as Mirror|null
/** Whether the materials are built with reflections in them. Without `?mirror=` the game is as it was. */
export const mirroring=asked!==null
let mode:Mirror=asked&&NAMES.includes(asked)?asked:'off'
/** Shares of the picture's width and height that the two are drawn at, and how many steps a search takes. */
const SCALE=Number(query.get('scale')??.5),STEPS=Number(query.get('steps')??32)

// Whether the last picture is too old to search.
let stale=true
/** Sets the kind of reflection, `off` being the game without any. It takes effect at the next frame and compiles nothing. */
export function setMirror(to:Mirror){mode=to;glossy.value=+(to!=='off');stale=true}

/** What lies on the ground and mirrors, or would only cover the view from below. The view from below leaves these out. */
export const flat=new Set<T.Material>()

type Float=T.Node<'float'>;type Vec2=T.Node<'vec2'>;type Vec3=T.Node<'vec3'>;type Vec4=T.Node<'vec4'>
const target=(options:T.RenderTargetOptions)=>new T.RenderTarget(1,1,{type:T.HalfFloatType,...options})

// The game's picture before it goes to the screen, and what the search makes of it: `sharp` holds the mirrored light and, in the
// alpha, how sure it is; `far` how far off the mirrored thing is, as a share of the whole way from the eye. `soft` is `sharp`
// blurred as a rough road blurs it.
const picture=target({samples:4,depthTexture:new T.DepthTexture(1,1,T.FloatType)})
const found=target({count:2,depthBuffer:false}),soft=target({depthBuffer:false})
// The view from below. It has the formats of the game's own picture, so every shader is shared.
const under=target({samples:4,depthTexture:new T.DepthTexture(1,1,T.FloatType),generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,anisotropy:16})
const below=new T.PerspectiveCamera()

/** 1 while one of the reflecting versions is on: the wet asphalt is darker and smoother in them. */
export const glossy=uniform(+(mode!=='off'))
const searching=uniform(0),puddles=uniform(0),roads=uniform(0)
const size=uniform(new T.Vector2()),lens=uniform(new T.Vector4()),depths=uniform(new T.Vector2()),toView=uniform(new T.Matrix4()),lastView=uniform(new T.Matrix4()),lastLens=uniform(new T.Matrix4())
const plane=uniform(new T.Vector4(0,1,0,0)),belowView=uniform(new T.Matrix4()),clip=uniform(new T.Vector3()),cut=uniform(1)

const seen=texture(picture.texture),seenDepth=texture(picture.depthTexture!)
// `lens` is the projection's x and y scale and shift, `depths` what turns a depth into 1/distance, which is linear on the screen.
const nearness=(at:Vec2)=>{const d=seenDepth.load(ivec2(at)).r;return d.lessThanEqual(0).select(float(0),d.add(depths.x).div(depths.y))}
const spot=(at:Vec2,k:Float)=>{const n=vec2(at.x.mul(2).sub(1),at.y.mul(-2).add(1));return vec3(n.add(lens.zw).div(lens.xy).div(k),k.reciprocal().negate())}
const project=(p:Vec3)=>{const q=p.xy.mul(lens.xy).div(p.z.negate()).sub(lens.zw);return vec2(q.x.mul(.5).add(.5),q.y.mul(-.5).add(.5))}

const light=property('vec4'),farness=property('vec4')
const search=Fn(()=>{
  light.assign(0);farness.assign(vec4(1))
  const way=farness.x,at=screenCoordinate.xy.floor().div(SCALE).add(.5/SCALE).floor().toVar(),k0=nearness(at).toVar()
  If(k0.greaterThan(1/220),()=>{
    const from=at.add(.5).div(size).toVar(),p=spot(from,k0).toVar(),up=toView.mul(vec4(0,1,0,0)).xyz.toVar()
    // The slope of the ground, from its neighbours in the picture. What is steep is no road.
    const side=at.add(vec2(3,0)),ahead=at.sub(vec2(0,3)),ks=nearness(side).toVar(),ka=nearness(ahead).toVar()
    const n=normalize(cross(spot(side.add(.5).div(size),ks.max(1e-4)).sub(p),spot(ahead.add(.5).div(size),ka.max(1e-4)).sub(p))).toVar()
    n.assign(dot(n,up).greaterThan(.97).select(n,up))
    const r=reflect(p.normalize(),n).toVar(),reach=float(140).toVar()
    If(r.z.greaterThan(-.02),()=>{reach.assign(min(reach,p.z.negate().sub(.3).div(r.z.add(.02).max(.001))))})
    const q=p.add(r.mul(reach)).toVar(),to=project(q).toVar(),k1=q.z.negate().reciprocal().toVar(),d=to.sub(from).toVar()
    // As far as the picture goes.
    const room=vec2(d.x.greaterThan(0).select(from.x.oneMinus(),from.x),d.y.greaterThan(0).select(from.y.oneMinus(),from.y)).div(abs(d).max(1e-5)).toVar()
    const last=min(room.x,room.y).min(1).toVar(),noise=interleavedGradientNoise(screenCoordinate.xy).toVar(),before=float(0).toVar()
    Loop({start:int(1),end:int(STEPS),type:'int',condition:'<='},({i})=>{
      const s=float(i).sub(noise.mul(.9)).div(STEPS).mul(last).toVar(),k=mix(k0,k1,s).toVar(),there=nearness(from.add(d.mul(s)).mul(size)).toVar()
      If(there.greaterThan(k.mul(1.004)),()=>{
        const a=before.toVar(),b=s.toVar()
        Loop(5,()=>{const m=a.add(b).mul(.5).toVar();If(nearness(from.add(d.mul(m)).mul(size)).greaterThan(mix(k0,k1,m).mul(1.002)),()=>{b.assign(m)}).Else(()=>{a.assign(m)})})
        const met=spot(from.add(d.mul(b)),mix(k0,k1,b)).sub(p).toVar(),long=met.length().toVar()
        const hit=from.add(d.mul(b)).toVar(),deep=mix(k0,k1,b).reciprocal().toVar(),wall=nearness(hit.mul(size)).reciprocal()
        // A ray that passes behind something has not met it, and uneven ground does not mirror itself.
        If(deep.sub(wall).lessThan(deep.mul(.03).add(.25)).and(dot(met,n).greaterThan(max(float(.05),long.mul(.012)))),()=>{
          const edge=smoothstep(0,.09,min(hit.x,hit.x.oneMinus())).mul(smoothstep(0,.14,hit.y)),c=seen.sample(hit).level(float(0)).rgb.toVar()
          // Lamps have their smears already, so their glare counts for little here.
          c.divAssign(luminance(c).mul(1.1).max(1))
          light.assign(vec4(c,1).mul(edge))
          way.assign(long.div(long.add(p.length())))
          Break()
        })
      })
      before.assign(s)
    })
  })
  return light
})

// Rough water on asphalt draws what it mirrors out towards the viewer, the more the further off that is.
const REACH=.16,TAPS=11
const spread=Fn(()=>{
  const sum=vec4(0).toVar(),all=float(0).toVar(),light=texture(found.textures[0]),way=texture(found.textures[1]),noise=interleavedGradientNoise(screenCoordinate.xy).sub(.5)
  Loop({start:int(-TAPS),end:int(TAPS),type:'int',condition:'<='},({i})=>{
    const t=float(i).add(noise).div(TAPS).toVar(),at=uv().add(vec2(t.mul(t).mul(t.sign()).mul(noise).mul(.012),t.mul(REACH))).toVar(),wide=way.sample(at).level(float(0)).r.mul(REACH*.4).add(.004).toVar(),o=t.mul(REACH).div(wide).toVar()
    const w=exp2(o.mul(o).mul(-1.5)).div(wide).mul(at.y.greaterThan(0).and(at.y.lessThan(1)).select(1,0))
    sum.addAssign(light.sample(at).level(float(0)).mul(w));all.addAssign(w)
  })
  return sum.div(all.max(1e-4))
})

const quad=(node:T.Node)=>{const m=new T.NodeMaterial();m.fragmentNode=node;m.depthTest=m.depthWrite=false;m.blending=T.NoBlending;return new T.QuadMesh(m)}
const both=(node:Vec4)=>{const m=new T.NodeMaterial();m.colorNode=node;m.outputNode=outputStruct(light,farness) as T.Node;m.depthTest=m.depthWrite=false;m.blending=T.NoBlending;return new T.QuadMesh(m)}

/** What a surface mirrors: its light in rgb and in the alpha how much of the sky's reflection it stands in front of. `still` is how
 * much of the surface is open water, which mirrors sharply; the rest blurs. */
export const mirrored=(still:Float,film:Float)=>Fn(()=>{
  if(query.has('glass'))still=float(1)
  const out=vec4(0).toVar(),tilt=normalView.sub(normalViewGeometry).toVar()
  If(wet.greaterThan(0).and(searching.greaterThan(0)),()=>{
    const p=lastView.mul(vec4(positionWorld,1)).toVar(),c=lastLens.mul(p).toVar(),at=vec2(c.x.div(c.w).mul(.5).add(.5),c.y.div(c.w).mul(-.5).add(.5)).toVar()
    const inside=smoothstep(0,.03,min(at.x,at.x.oneMinus())).mul(at.y.lessThan(1.02).select(1,0)),way=texture(found.textures[1],at).level(float(0)).r
    const shift=vec2(tilt.x,tilt.y.negate()).mul(way).toVar()
    const rough=texture(soft.texture,at.add(shift.mul(.12))).level(float(0)),clear=texture(found.textures[0],at.add(shift.mul(.5))).level(float(0))
    out.assign(mix(rough.mul(film).mul(roads),clear,still).mul(inside))
  })
  If(wet.greaterThan(0).and(puddles.greaterThan(0)),()=>{
    const eye=positionWorld.sub(cameraPosition).toVar(),off=dot(plane.xyz,positionWorld).add(plane.w).toVar(),near=smoothstep(2.6,.9,abs(off)).toVar()
    If(near.greaterThan(0),()=>{
      const r=reflect(eye.normalize(),normalWorld).toVar(),smooth=reflect(eye.normalize(),plane.xyz).toVar()
      const see=(way:Vec3,far:Float)=>{const c=belowView.mul(vec4(positionWorld.add(way.mul(far)),1)).toVar();return vec2(c.x.div(c.w).mul(.5).add(.5),c.y.div(c.w).mul(-.5).add(.5)).toVar()}
      // How far off the mirrored thing is, as a share of the whole way: the cut at the ground makes the depth say just that.
      const share=(at:Vec2)=>{const n=vec2(at.x.mul(2).sub(1),at.y.mul(-2).add(1)),rise=dot(clip,vec3(n.div(lens.xy),-1));return texture(under.depthTexture!).load(ivec2(at.clamp(0,.999).mul(size).mul(SCALE))).r.oneMinus().div(cut.mul(rise).max(1e-4)).clamp(0,.97)}
      const first=share(see(smooth,float(6))).toVar(),far=eye.length().mul(first.div(first.oneMinus())).clamp(.05,90).toVar()
      const at=see(mix(smooth,r,still.mul(.85).add(.15).mul(float(14).div(eye.length()).clamp(.12,1))).normalize(),far).toVar(),edge=smoothstep(0,.02,min(at.x,at.x.oneMinus(),at.y,at.y.oneMinus()))
      // The road's roughness blurs it, upright far more than sideways.
      const blur=first.mul(roads.oneMinus()).mul(still.oneMinus()).toVar(),picked=texture(under.texture,at).grad(vec2(blur.mul(.012),0),vec2(0,blur.mul(.13))).toVar()
      picked.rgb.divAssign(luminance(picked.rgb).mul(1.1).max(1))
      const share2=mix(film.mul(roads.oneMinus()),float(1),still)
      out.assign(mix(out,vec4(picked.rgb,picked.a).mul(edge).mul(share2),mix(roads.oneMinus(),float(1),still).mul(near)))
    })
  })
  return out
})().toVar() as Vec4
/** How much of what comes from the mirrored direction the surface sends on, as three.js reckons it for the sky. */
export const sheen=(rough:Float)=>{
  const nv=dot(normalWorld,cameraPosition.sub(positionWorld).normalize()).clamp(.01,1),r=rough.mul(vec4(-1,-.0275,-.572,.022)).add(vec4(1,.0425,1.04,-.04)).toVar()
  const a=min(r.x.mul(r.x),exp2(nv.mul(-9.28))).mul(r.x).add(r.y)
  return a.mul(-1.04).add(r.z).mul(.04).add(a.mul(1.04).add(r.w))
}

// In the view from below only what stands near or looks large is drawn. `NEAR` metres are enough on a road, and a river shows more.
const NEAR=110,FAR=600,SMALL=.018
let within=NEAR
const ball=new T.Sphere()
class Drawing extends T.StandardDrawingPipeline{
  isCulled(o:T.Mesh,camera:T.Camera){
    if(super.isCulled(o,camera))return true
    if(camera!==below||!o.frustumCulled||!o.geometry||o instanceof T.InstancedMesh&&!o.boundingSphere)return false
    const sphere=o instanceof T.InstancedMesh?o.boundingSphere:o.geometry.boundingSphere
    if(!sphere||o instanceof T.SkinnedMesh)return false
    ball.copy(sphere).applyMatrix4(o.matrixWorld)
    const d=ball.center.distanceTo(below.position)
    return d-ball.radius>within||ball.radius<SMALL*d
  }
}

/** Draws the scene with its reflections. `level` gives the mirror's plane, a point on it and its normal, and says whether it is a river's. */
export function createMirror(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera,sun:T.DirectionalLight,level:(at:T.Vector3,up:T.Vector3)=>boolean){
  const shown=()=>mode==='off'?'now':mode,label=Object.assign(document.createElement('div'),{style:'position:fixed;left:50%;top:12px;transform:translateX(-50%);padding:4px 12px;border-radius:9px;background:#0009;color:#fff;font:600 15px Barlow,sans-serif;pointer-events:none;z-index:9'})
  label.id='mirror-mode';label.textContent=shown();document.body.append(label)
  addEventListener('keydown',e=>{if(e.code==='KeyL'&&!e.repeat){setMirror(NAMES[(NAMES.indexOf(mode)+1)%NAMES.length]);label.textContent=shown()}})
  const tracing=both(search()),spreading=quad(spread()),showing=new T.RenderPipeline(renderer,seen),peek=new T.RenderPipeline(renderer,texture(under.texture))
  const at=new T.Vector3(),up=new T.Vector3(0,1,0),wide=new T.Vector2(),x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3(),basis=new T.Matrix4(),old=new T.Color(),corner=new T.Vector3()
  let turn=0
  renderer.drawingPipeline=new Drawing()
  const hidden:{visible:boolean}[]=[]
  // Left out of the view from below: the ground, and all that glows or drifts without standing in the way of anything.
  const lookBelow=()=>{
    scene.traverse(o=>{
      if(!(o instanceof T.Mesh||o instanceof T.Sprite)||Array.isArray(o.material))return
      const {material,geometry}=o,{photo,lane}=geometry.attributes
      if(!material.depthWrite||photo||lane)flat.add(material)
    })
  }
  function drawBelow(){
    within=level(at,up)?FAR:NEAR
    plane.value.set(up.x,up.y,up.z,-up.dot(at))
    const over=up.dot(camera.position)+plane.value.w
    if(over<.05)return false
    // The camera mirrored, and turned the right way round again by its x axis, so that front faces stay front faces.
    camera.matrixWorld.extractBasis(x,y,z)
    for(const v of [x,y,z])v.reflect(up)
    basis.makeBasis(x.negate(),y,z);below.quaternion.setFromRotationMatrix(basis)
    below.position.copy(camera.position).addScaledVector(up,-2*over)
    below.fov=camera.fov;below.aspect=camera.aspect;below.near=camera.near;below.far=camera.far
    below.updateMatrixWorld();below.updateProjectionMatrix()
    belowView.value.multiplyMatrices(below.projectionMatrix,below.matrixWorldInverse)
    // Reversed depth is 1 at the near plane. This one lies in the ground and cuts off all that is under it.
    const m=below.projectionMatrix.elements,n=up.clone().transformDirection(below.matrixWorldInverse)
    let steep=.01
    for(const u of [-1,1])for(const v of [-1,1])steep=Math.max(steep,corner.set(u/m[0],v/m[5],-1).dot(n))
    const s=1/steep
    clip.value.copy(n);cut.value=s
    m[2]=-s*n.x;m[6]=-s*n.y;m[10]=-1-s*n.z;m[14]=s*over
    below.projectionMatrixInverse.copy(below.projectionMatrix).invert()
    if(!(turn++%90))lookBelow()
    for(const m of flat)if(m.visible){m.visible=false;hidden.push(m)}
    const {shadow}=sun,update=shadow.autoUpdate,alpha=renderer.getClearAlpha();renderer.getClearColor(old)
    shadow.autoUpdate=false;renderer.setClearColor(0,0);renderer.setRenderTarget(under)
    renderer.render(scene,below)
    renderer.setRenderTarget(null);renderer.setClearColor(old,alpha);shadow.autoUpdate=update
    for(const m of hidden)m.visible=true
    hidden.length=0
    return true
  }
  return ()=>{
    const on=mode!=='off'&&wet.value>0,search=on&&mode!=='planar',mirror=on&&mode!=='ssr'
    if(!on){searching.value=puddles.value=0;stale=true;renderer.render(scene,camera);return}
    camera.updateMatrixWorld()
    renderer.getDrawingBufferSize(wide);size.value.copy(wide)
    const w=Math.round(wide.x*SCALE),h=Math.round(wide.y*SCALE),p=camera.projectionMatrix.elements
    lens.value.set(p[0],p[5],p[8],p[9])
    if(mirror)under.setSize(w,h)
    puddles.value=+(mirror&&drawBelow());roads.value=+search
    if(query.has('peek')){peek.render();return}
    if(!search){searching.value=0;stale=true;renderer.render(scene,camera);return}
    if(picture.width!==wide.x||picture.height!==wide.y){picture.setSize(wide.x,wide.y);found.setSize(w,h);soft.setSize(w,h);stale=true}
    searching.value=+!stale
    renderer.setRenderTarget(picture);renderer.render(scene,camera)
    depths.value.set(p[10],p[14]);toView.value.copy(camera.matrixWorldInverse)
    renderer.setRenderTarget(found);tracing.render(renderer)
    renderer.setRenderTarget(soft);spreading.render(renderer)
    renderer.setRenderTarget(null);showing.render()
    lastView.value.copy(camera.matrixWorldInverse);lastLens.value.copy(camera.projectionMatrix)
    stale=false
  }
}
