import * as T from 'three/webgpu'
import {Fn,If,attribute,cross,dFdx,dFdy,dot,exp,faceDirection,float,floor,fract,int,length,max,min,mix,normalViewGeometry,normalWorldGeometry,positionView,property,sin,smoothstep,step,texture,varying,vec2,vec3} from 'three/tsl'
import {upturned} from '../weather/season.js'
import {kinds,type Kind} from './skins.js'
import {relief} from '../weather/wetness.js'

// Draws what skins.ts lays on the models: boards, bricks, seams and tiles in relief, the wear on them, and the rooms behind the windows.
// All of it fades out where it would be finer than the picture's points.
const pbr=attribute<'vec4'>('pbr','vec4'),glow=attribute<'vec4'>('glow','vec4'),laid=varying(glow.w)
laid.setInterpolation(T.InterpolationSamplingType.FLAT)
const finish=property('vec2'),shine=property('vec3'),turned=property('vec3')
/** The roughness and metalness, what the surface gives off, and its normal in view space. They hold once `surfaced` has been read. */
export const roughAt=finish.x,metalAt=finish.y,glowAt=shine,normalAt=turned

const dice=(a:T.Node<'float'>,b:T.Node<'float'>|number)=>fract(sin(dot(vec2(a,b),vec2(127.1,311.7))).mul(4375.85))
/** The colour of the surface whose material has the colour `base`. */
export const surfaced=Fn(([base]:[T.Node<'vec3'>])=>{
  const bits=int(laid).toVar(),kind=bits.bitAnd(31).toVar(),seed=float(bits.shiftRight(5).bitAnd(31)).toVar()
  const size=vec2(float(bits.shiftRight(10).bitAnd(127)),float(bits.shiftRight(17).bitAnd(127))).mul(.08).toVar()
  const is=(...names:Kind[])=>names.map(name=>kind.equal(kinds.indexOf(name))).reduce((a,b)=>a.or(b))
  const pane=kind.greaterThanEqual(kinds.indexOf('glass')).toVar()
  const p=pbr.zw.mul(pane.select(size,vec2(1))).toVar(),dx=dFdx(p).toVar(),dy=dFdy(p).toVar(),soft=dx.abs().add(dy.abs()).max(1e-4).toVar()
  // Which ways `p` grows on the surface, in view space.
  const n=normalViewGeometry.mul(faceDirection).toVar(),right=cross(dFdy(positionView),n).toVar(),down=cross(n,dFdx(positionView)).toVar()
  const across=right.mul(dx.x).add(down.mul(dy.x)).toVar(),up=right.mul(dx.y).add(down.mul(dy.y)).toVar()
  const shift=seed.mul(.37),wide=texture(relief,p.div(6.1).add(shift)).r.toVar(),streak=texture(relief,p.mul(vec2(.9,.07)).add(shift)).r.toVar()
  const grain=texture(relief,is('planks','logs').select(p.yx,p).mul(vec2(3.1,.31))).r.toVar(),grit=texture(relief,p.mul(2.3)).r.toVar()

  const color=base.toVar(),slope=vec2(0).toVar()
  finish.assign(pbr.xy);shine.assign(glow.rgb);turned.assign(n)
  // How much is left of a pattern that repeats every `period` metres.
  const left=(soft:T.Node<'float'>,period:number)=>smoothstep(period*.22,period*.6,soft).oneMinus()
  // How far from the nearest joint of such a pattern.
  const joint=(x:T.Node<'float'>)=>fract(x.add(.5)).sub(.5)
  // A ridge `half` wide each way from there: how much of it is here, and its slope at the edges. Where it is finer than a point of the picture, it is
  // spread over the points beside it, and the slopes of its two sides cancel out.
  const ridge=(d:T.Node<'float'>,half:number,soft:T.Node<'float'>)=>{
    const edge=soft.mul(1.2).max(.004)
    return {
      on:smoothstep(float(half).sub(edge),edge.add(half),d.abs()).oneMinus().mul(float(half*1.3).div(edge).add(.25).min(1)),
      slope:smoothstep(edge.mul(1.2).add(.004),0,d.abs().sub(half).abs()).mul(d.sign()).mul(smoothstep(half*2.2,half*.7,soft)),
    }
  }
  If(kind.greaterThan(0).and(pane.not()),()=>{
    const shade=float(1).toVar(),dull=mix(1,.55,float(is('steel')))
    If(is('boards'),()=>{
      const x=p.x.div(.17),d=joint(x).mul(.17).toVar(),seen=left(soft.x,.17),batten=ridge(d,.027,soft.x)
      slope.x.assign(batten.slope.mul(1.6).mul(seen))
      shade.assign(mix(.9,dice(floor(x),seed).mul(.26).add(.86).mul(mix(smoothstep(.027,.06,d.abs()).mul(.45).add(.55),1.08,batten.on)),seen))
    }).ElseIf(is('planks'),()=>{
      const y=p.y.div(.16),row=floor(y).toVar(),d=joint(y).mul(.16).toVar(),seen=left(soft.y,.16).toVar(),gap=ridge(d,.01,soft.y)
      const end=ridge(joint(p.x.div(4.2).add(dice(row,3))).mul(4.2),.003,soft.x).on.mul(left(soft.x,.05))
      slope.y.assign(gap.slope.mul(-1.3).add(.16).mul(seen))
      shade.assign(mix(.89,dice(row,seed.add(floor(p.x.div(4.2).add(dice(row,3)).add(.5)))).mul(.26).add(.87).mul(max(gap.on.mul(.78),end.mul(.5)).oneMinus()).mul(sin(y.add(.2).mul(Math.PI*2)).mul(-.1).add(1)),seen))
    }).ElseIf(is('logs'),()=>{
      const y=p.y.div(.2),d=joint(y).mul(2).toVar(),seen=left(soft.y,.2)
      slope.y.assign(d.sign().mul(d.abs().oneMinus()).mul(-1.1).mul(seen))
      shade.assign(mix(.86,smoothstep(0,.35,d.abs()).mul(.7).add(.3).mul(dice(floor(y),seed).mul(.24).add(.9)),seen))
    }).ElseIf(is('brick'),()=>{
      const y=p.y.div(.075),row=floor(y).toVar(),x=p.x.div(.285).add(row.mul(.5)),seen=left(soft.y,.075).toVar()
      const bed=ridge(joint(y).mul(.075),.0075,soft.y),head=ridge(joint(x).mul(.285),.0075,soft.x),mortar=max(bed.on,head.on.mul(left(soft.x,.12)))
      slope.assign(vec2(head.slope,bed.slope).mul(-.7).mul(seen))
      // From afar the joints still lighten the wall.
      color.assign(mix(color,vec3(.34,.32,.29),mix(.16,mortar.mul(.8),seen)))
      shade.assign(mix(1,dice(floor(x),row.add(seed)).mul(.44).add(.78),seen).mul(grit.sub(.5).mul(.24).add(1)))
    }).ElseIf(is('sheet'),()=>{
      const d=joint(p.x.div(.2)).mul(.2),seen=left(soft.x,.2),rib=ridge(d,.05,soft.x),lap=ridge(joint(p.x).mul(1),.003,soft.x).on.mul(left(soft.x,.06))
      slope.x.assign(rib.slope.mul(1.3).mul(seen))
      shade.assign(mix(.92,mix(.78,1.06,rib.on),seen).mul(lap.mul(.4).oneMinus()))
    }).ElseIf(is('seam'),()=>{
      const x=p.x.div(.56),d=joint(x).mul(.56),seen=left(soft.x,.4),seam=ridge(d,.02,soft.x)
      slope.assign(vec2(seam.slope.mul(1.3).mul(seen).add(wide.sub(.5).mul(.05)),grit.sub(.5).mul(.03)))
      shade.assign(mix(1,smoothstep(.02,.09,d.abs()).mul(.45).add(.55).max(seam.on.mul(1.08)).mul(dice(floor(x.add(.5)),seed).mul(.14).add(.93)),seen))
    }).ElseIf(is('tiles'),()=>{
      const y=p.y.div(.34),row=fract(y).toVar(),x=p.x.div(.3),seen=left(soft.x,.3).toVar(),rows=left(soft.y,.34).toVar(),edge=soft.y.div(.34).max(.03)
      slope.assign(vec2(sin(x.mul(Math.PI*2)).mul(.55).mul(seen),rows.mul(.12)))
      const under=smoothstep(edge.add(.07),edge.mul(.5),row).mul(rows)
      shade.assign(under.mul(.68).oneMinus().mul(mix(1,dice(floor(x),floor(y).add(seed)).mul(.3).add(.85),seen.mul(rows))).mul(mix(1,sin(x.mul(Math.PI*2).add(1.57)).mul(.1).add(.97),seen)))
    }).ElseIf(is('felt'),()=>{
      const lap=ridge(joint(p.y.div(.9)).mul(.9),.008,soft.y).on.mul(left(soft.y,.12))
      shade.assign(lap.mul(.55).oneMinus().mul(dice(floor(p.y.div(.9).add(.5)),seed).mul(.18).add(.91)))
      slope.assign(vec2(grit,grain).sub(.5).mul(.2))
    }).ElseIf(is('stone'),()=>{
      const y=p.y.div(.26),row=floor(y).toVar(),x=p.x.div(.48).add(dice(row,1)),wall=float(upturned.lessThan(.01)).mul(left(soft.y,.26)).toVar()
      const bed=ridge(joint(y).mul(.26),.01,soft.y),head=ridge(joint(x).mul(.48),.01,soft.x)
      slope.assign(vec2(head.slope,bed.slope).mul(-.7).mul(wall).add(vec2(grit,wide).sub(.5).mul(.6)))
      shade.assign(max(bed.on,head.on).mul(.5).mul(wall).oneMinus().mul(mix(1,dice(floor(x.add(.5)),floor(y.add(.5)).add(seed)).mul(.4).add(.8),wall)).mul(grit.mul(.3).add(.85)))
    }).ElseIf(is('plaster','concrete'),()=>{
      slope.assign(vec2(grit.sub(.5),grit.oneMinus().sub(.5)).mul(.16))
      shade.assign(grit.mul(.1).add(.95).mul(mix(1,wide.mul(.35).add(.82),float(is('concrete')))))
    })
    // The grain of wood, cracks in it, and its lighter and darker years.
    If(is('boards','planks','logs','timber'),()=>{
      const bare=mix(.45,1,float(is('timber','logs')))
      shade.mulAssign(grain.sub(.5).mul(.5).mul(bare).add(1));slope.x.addAssign(grain.sub(.5).mul(.16).mul(bare))
    })
    // Under a blue sky a yellow wall in the shade would turn as green as the grass, so yellow leans towards red.
    const yellow=min(color.r,color.g).sub(color.b).max(0).div(max(color.r,color.g).max(.01))
    color.mulAssign(vec3(1,-2.2,3.6).mul(yellow.mul(.1)).add(1))
    // Wear: the sun bleaches in blotches, rain runs down from the eaves and splashes earth up from the ground, and lichen grows on roofs.
    const wall=smoothstep(.6,.25,normalWorldGeometry.y.abs()).mul(mix(dull,0,float(is('timber')))).toVar(),tone=dice(seed,7).sub(.5)
    shade.mulAssign(wide.sub(.5).mul(.28).mul(dull).add(1).mul(tone.mul(.12).add(1)))
    color.mulAssign(vec3(tone.mul(.04).add(1),1,tone.mul(-.06).add(1)).mul(shade))
    const under=size.y.sub(p.y).max(0),runs=smoothstep(.55,.95,streak).mul(exp(under.mul(-.8))).mul(step(size.y,10)).mul(.55)
    const splash=smoothstep(1,0,p.y).mul(wide.mul(.5).add(grit.mul(.3)).add(.1))
    color.assign(mix(color,vec3(.09,.07,.05).add(color.mul(.25)),max(runs,splash.mul(.85)).mul(wall)))
    const lichen=smoothstep(.55,.9,wide.mul(.65).add(grit.mul(.35))).mul(float(is('tiles','felt','concrete')).mul(.16)).mul(upturned)
    color.assign(mix(color,vec3(.27,.29,.22),lichen))
    finish.x.assign(finish.x.add(grit.sub(.5).mul(.16)).add(lichen.mul(.2)).clamp(.05,1))
    const unit=across.dot(across).max(up.dot(up)).max(1e-12).inverseSqrt()
    turned.assign(n.sub(across.mul(slope.x).add(up.mul(slope.y)).mul(unit)).normalize())
  }).ElseIf(pane,()=>{
    // A line from the eye through the pane: how far it goes sideways and up for every metre into the room.
    const look=positionView.normalize(),into=vec2(dot(look,across.normalize()),dot(look,up.normalize())).div(dot(look,n).negate().max(.12)).toVar()
    // A long window has several lights, each with a curtain of its own.
    const many=max(1,floor(size.x.div(1.4).add(.5))).toVar(),wide1=size.x.div(many).toVar(),mine=floor(p.x.div(wide1)).toVar(),own=(n:number)=>dice(seed.add(mine.mul(3)),n)
    const q=vec2(p.x.sub(mine.mul(wide1)),p.y).add(into.mul(.1)).toVar(),style=own(1).toVar(),pick=own(2).toVar()
    const fade=left(soft.x,.11),folds=sin(q.x.mul(57).add(sin(q.x.mul(19)).mul(1.5))).mul(.22).mul(fade).add(.8)
    // Curtains at both sides, all across, or a blind let down some of the way.
    const narrow=step(wide1,.5),drawn=is('curtain').select(max(narrow,pick.mul(.2).add(.2)),step(style,.62).mul(pick.mul(.14).add(.1))).mul(wide1).toVar()
    const aside=smoothstep(drawn.add(.01),drawn.sub(.01),min(q.x,wide1.sub(q.x))),valance=smoothstep(.2,.18,size.y.sub(q.y)).mul(step(own(3),.5)).mul(step(.01,drawn))
    const blind=smoothstep(-.01,.01,q.y.sub(size.y.mul(pick.mul(.7).add(.1)))).mul(step(.78,style)).mul(float(is('curtain').not()))
    const slats=sin(q.y.mul(Math.PI*2/.05)).mul(.2).mul(left(soft.y,.05)).add(.85)
    const hung=max(aside,valance,blind).toVar(),cloth=mix(folds,slats,blind).toVar()
    // A plant on the sill.
    const leaf=q.sub(vec2(wide1.mul(own(4).mul(.4).add(.3)),.2)),plant=smoothstep(.02,-.01,length(leaf.mul(vec2(1,.75))).sub(texture(relief,leaf.mul(1.1).add(shift)).level(float(1)).r.mul(.22).add(.03))).mul(step(.6,own(5))).mul(step(.7,wide1)).toVar()
    // The room is a box behind the pane, with a lamp under its ceiling and furniture along its far wall.
    const sill=mix(.9,.05,step(1.75,size.y)),deep=3.4,half=max(size.x.mul(.5).add(.5),1.9),x=p.x.sub(size.x.mul(.5))
    const side=into.x.sign().mul(half).sub(x).div(into.x.abs().max(1e-3).mul(into.x.sign().add(.001).sign())),level=into.y.greaterThan(0).select(float(2.6).sub(sill).max(size.y).sub(p.y),sill.negate().sub(p.y)).div(into.y.abs().max(1e-3).mul(into.y.sign().add(.001).sign()))
    const far=min(side,level,deep).max(0).toVar(),hit=vec3(x.add(into.x.mul(far)),p.y.add(into.y.mul(far)).add(sill),far).toVar()
    const back=far.greaterThan(deep-.01),flat=level.lessThan(min(side,deep)),lamp=length(hit.sub(vec3(0,2.1,1.7)))
    const thing=floor(hit.x.div(.75)).toVar(),stands=back.and(hit.y.lessThan(dice(thing,seed).mul(1.5).add(.2))),hangs=back.and(hit.y.sub(1.65).abs().lessThan(.26)).and(fract(hit.x.div(.75)).sub(.5).abs().lessThan(.3)).and(dice(thing,seed.add(9)).greaterThan(.6))
    const room=flat.select(into.y.greaterThan(0).select(vec3(1.05),vec3(.42,.3,.2)),mix(vec3(.95,.86,.7),vec3(.72,.82,.8),step(.7,dice(seed,4)))).mul(mix(1,.3,float(stands)).mul(mix(1,.45,float(hangs)))).mul(float(1.7).div(lamp.mul(lamp).mul(.5).add(.75))).toVar()
    // By day one sees little but the curtains, dimly, and the sky in the glass. A pale colour is the cloth's, a dark one the glass's.
    const pale=is('glass').select(vec3(.62,.6,.55),is('lit').select(base.max(vec3(.42,.38,.31)),base)),dark=is('glass').select(base.mul(.35),vec3(.012,.015,.018)).add(room.mul(.012))
    const edge=min(min(p.x,size.x.sub(p.x)),min(p.y,size.y.sub(p.y))),frame=smoothstep(0,.05,edge).mul(.5).add(.5)
    color.assign(mix(dark,vec3(.02,.045,.015),plant))
    const sky=vec3(.085,.115,.145).mul(smoothstep(-.12,.4,into.y.add(wide.sub(.5).mul(.2)))).toVar()
    color.assign(mix(color,pale.mul(cloth).mul(.4),hung).mul(frame).add(sky))
    // Every pane sits a little askew, so each mirrors its own piece of the sky. Smooth glass alone would mirror too little of it.
    finish.assign(vec2(.06,0))
    slope.assign(vec2(own(6),own(7)).sub(.5).mul(.03).add(vec2(wide,wide.oneMinus()).sub(.5).mul(.02)))
    shine.assign(glow.rgb.mul(is('lit').select(mix(room.mul(plant.mul(.85).oneMinus()),vec3(cloth.mul(.8)),hung),vec3(mix(.7,cloth.mul(1.3),hung)))).mul(frame))
    turned.assign(n.sub(across.normalize().mul(slope.x).add(up.normalize().mul(slope.y))).normalize())
  })
  return color
})
