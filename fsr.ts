import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import FSR1Node from 'three/addons/tsl/display/FSR1Node.js'

// AMD's FSR 1: a small picture is enlarged along its edges, then sharpened. three.js has both steps, but draws the second one off
// the screen and copies it. Here it is part of the pass that uses it, and what lies between takes 4 bytes a pixel, not 8.

// How much less than the most to sharpen, in halvings. More of it makes wires, railings and grass glitter.
const SOFTER=.9,softer=uniform(SOFTER)
/** Tells how large the small picture is, as a part of the whole. One that is whole already stays as it is. */
export const sharpen=(part:number)=>{softer.value=SOFTER+30*Math.max(0,part-.8)}
/** Enlarges a small picture to whatever it is drawn into. */
export class Upscale extends FSR1Node{
  declare _easuRT:T.RenderTarget
  declare _easuMaterial:T.NodeMaterial
  declare _rcasMaterial:T.NodeMaterial
  private quad=new T.QuadMesh(new T.NodeMaterial())
  private size=new T.Vector2()
  constructor(from:T.TextureNode){
    super(from,softer)
    this._easuRT.texture.type=T.UnsignedByteType
  }
  setup(builder:T.NodeBuilder){
    super.setup(builder)
    return this._rcasMaterial.fragmentNode
  }
  updateBefore({renderer}:T.NodeFrame){
    if(!renderer)return false
    renderer.getDrawingBufferSize(this.size)
    this._easuRT.setSize(this.size.x,this.size.y)
    this.quad.material=this._easuMaterial
    renderer.setRenderTarget(this._easuRT);this.quad.render(renderer);renderer.setRenderTarget(null)
    return true
  }
}
