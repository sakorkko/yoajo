import {defineConfig} from 'vitest/config'
import {playwright} from '@vitest/browser-playwright'

export default defineConfig({
  // Three.js addons import 'three'. Resolve it to the WebGPU build so the game and the addons share
  // one copy of the classes; mixing the two builds breaks instanceof checks inside the renderer.
  resolve:{alias:[{find:/^three$/,replacement:'three/webgpu'}]},
  // Keep Three.js cacheable and models.ts in its own chunk so it starts downloads before surfaces/elevation run.
  build:{rolldownOptions:{output:{codeSplitting:{groups:[{name:'three',test:/node_modules[\\/]three[\\/]/},{name:'models',test:/[\\/]models\.ts$/}]}}}},
  // Driving reads a canvas raster of the town, so tests run in headless Chromium.
  test:{browser:{enabled:true,headless:true,provider:playwright(),instances:[{browser:'chromium'}]}},
})
