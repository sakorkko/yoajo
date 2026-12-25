import * as T from 'three/webgpu'
import {attribute,float,mix,mx_noise_float,mx_worley_noise_float,positionWorld,smoothstep,texture,vec3} from 'three/tsl'
import {altitude} from '../map/elevation.js'
import {carriageway,lines} from '../map/roads.js'
import {frost} from '../weather/season.js'
import {damp} from '../weather/wetness.js'

// Nelostie's junction at Kuksa: the raised medians between its two carriageways, and what is painted on the road around them,
// all measured from the orthophoto. Places are metres along a carriageway and to the left of its centre, where the median is.
type Pt=[x:number,z:number]
const [south,north]=lines.filter(l=>l.profile===carriageway&&l.coords.length>5&&l.coords[0][0]<-500).sort((a,b)=>a.coords[0][1]-b.coords[0][1])
function spot(coords:Pt[],s:number,o:number):Pt{
  for(let i=1;;i++){
    const [x,z]=coords[i-1],[u,v]=coords[i],d=Math.hypot(u-x,v-z)
    if(s<=d||i===coords.length-1)return [x+((u-x)*s+(v-z)*o)/d,z+((v-z)*s-(u-x)*o)/d]
    s-=d
  }
}
// How far along the northbound carriageway lies across from a place on the southbound one.
function across(s:number){
  const [x,z]=spot(south.coords,s,0)
  let best=0,least=Infinity
  for(let t=0;t<420;t++){
    const [a,b]=spot(north.coords,t,0),d=Math.hypot(a-x,b-z)
    if(d<least){least=d;best=t}
  }
  return best
}
// The ground between the two, `rim` metres clear of each centre.
function between(from:number,to:number,rim:number){
  const near:Pt[]=[],far:Pt[]=[]
  for(let s=from;s<=to;s+=4){near.push(spot(south.coords,s,rim));far.push(spot(north.coords,across(s),rim))}
  return [...near,...far.reverse()]
}
/** The outlines of the raised islands: the two medians and the one in Siltatie's mouth. */
export const medians:Pt[][]=[between(100,244,3.8),between(268,352,3.8),[[-726.8,-127.1],[-723.2,-126.5],[-715.9,-120.2],[-709.9,-116],[-711.1,-114.5],[-718.9,-119.2],[-725,-123.8]]]

export function addKuksa(scene:T.Scene,turf:T.Texture){
  const pos:number[]=[],kind:number[]=[],index:number[]=[]
  // `what` is 0 for concrete, 1 for stones, 2 for grass and 3 for paint.
  const vertex=([x,z]:Pt,lift:number,what:number)=>{pos.push(x,altitude(x,z)-.676+lift,z);kind.push(what);return pos.length/3-1}
  function flat(points:Pt[],lift:number,what:number){
    const ids=points.map(p=>vertex(p,lift,what))
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(...p)),[]))index.push(ids[a],ids[b],ids[c])
  }
  const inset=(points:Pt[],by:number)=>points.map(([x,z],i):Pt=>{
    const [a,b]=points.at(i-1)!,[u,v]=points[(i+1)%points.length],d=Math.hypot(u-a,v-b),turn=T.ShapeUtils.area(points.map(p=>new T.Vector2(...p)))>0?1:-1
    return [x-(v-b)/d*by*turn,z+(u-a)/d*by*turn]
  })
  for(const outline of medians){
    const inner=inset(outline,.18),rings=[[outline,-.06],[outline,.1],[inner,.12],[inner,.09]] as const
    rings.slice(1).forEach(([to,up],k)=>{
      const [from,down]=rings[k],a=from.map(p=>vertex(p,down,0)),b=to.map(p=>vertex(p,up,0))
      a.forEach((_,i)=>{const j=(i+1)%a.length;index.push(a[i],a[j],b[i],b[i],a[j],b[j])})
    })
    flat(inner,.09,1)
  }
  for(const [from,to] of [[106,122],[138,158],[283,297],[310,326]]){
    const line=(o:number)=>[0,.5,1].map((t):Pt=>{const s=from+(to-from)*t,[a,b]=spot(south.coords,s,3.3),[u,v]=spot(north.coords,across(s),3.3);return [a+(u-a)*o,b+(v-b)*o]})
    flat([...line(.3),...line(.7).reverse()],.12,2)
  }
  // Bars across the wedges where the carriageways part.
  for(const [from,to] of [[42,98],[356,384]])for(let s=from;s<to;s+=2.6){
    const a=spot(south.coords,s,3.5),b=spot(north.coords,across(s+1.6),3.5),c=spot(north.coords,across(s+1.6)-.5,3.5),d=spot(south.coords,s+.5,3.5)
    flat([a,b,c,d],.012,3)
  }
  // Lane arrows, 5 m long: the way they point is up, and their lanes lie to each side of the centre.
  const shaft:Pt[]=[[-.08,0],[.08,0],[.08,3],[.32,3],[0,5],[-.32,3],[-.08,3]],bent:Pt[]=[[-.08,0],[.08,0],[.08,2.6],[.55,3.3],[.55,2.75],[1.05,3.95],[.55,4.7],[.55,4.05],[-.08,3.1]]
  const arrow=(coords:Pt[],s:number,o:number,shape:Pt[],turn=1)=>flat(shape.map(([a,b])=>spot(coords,s+b,o-a*turn)),.012,3)
  for(const s of [75,107.5,134.5]){arrow(north.coords,s,1.7,shaft);arrow(north.coords,s,-1.6,bent)}
  for(const s of [169.5,202.5,230]){arrow(south.coords,s,-1.7,shaft);arrow(south.coords,s,1.7,bent,-1)}
  // Where Siltatie stops for Nelostie.
  flat([[-724,-128.1],[-719.4,-131.8],[-719.1,-131.4],[-723.7,-127.7]],.012,3)

  const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pos,3)).setAttribute('kind',new T.Float32BufferAttribute(kind,1)).setIndex(index)
  geometry.computeVertexNormals()
  const what=attribute<'float'>('kind','float'),is=(n:number)=>what.sub(n).abs().lessThan(.5),{x,z}=positionWorld,place=vec3(x,0,z)
  const grain=mx_noise_float(place.mul(3)).mul(.12).add(1),cell=mx_worley_noise_float(place.mul(5.5))
  // Round field stones set in mortar.
  const stones=mix(vec3(.3,.285,.27),vec3(.1,.095,.09),smoothstep(.28,.62,cell)).mul(mx_noise_float(place.mul(2.3)).mul(.35).add(1))
  const material=new T.MeshStandardNodeMaterial({roughness:.85,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
  material.colorNode=is(3).select(vec3(.6,.585,.53).mul(grain),is(2).select(texture(turf,positionWorld.xz.mul(.17)).rgb.mul(vec3(.82,.95,.8)),is(1).select(stones,vec3(.34,.33,.31).mul(grain)))).mul(mix(1,is(3).select(.85,.6),damp))
  material.roughnessNode=mix(.85,is(3).select(.3,is(2).select(.85,.5)),damp)
  // The ploughs scrape some of the paint clear.
  frost(material,is(3).select(smoothstep(-.2,.5,mx_noise_float(place.mul(1.4))).mul(.35).add(.6),float(.93)),mix(vec3(.8,.84,.9),vec3(.42,.43,.46),is(3).select(float(1),float(0))))
  const mesh=new T.Mesh(geometry,material)
  mesh.receiveShadow=true
  scene.add(mesh)
}
