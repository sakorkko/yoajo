import * as T from 'three'

// The same sky supplies the distant background and the car's reflection probe.
export async function atmosphere(scene, renderer) {
  const offset = new T.Vector3(-82, 29, 50)
  const horizon = new T.Color(0x314969)
  scene.fog = new T.FogExp2(horizon, .0045)

  const noise = new T.DataTexture(Uint8Array.from({ length: 256 ** 2 }, () => Math.random() * 256), 256, 256, T.RedFormat)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = T.LinearFilter
  noise.minFilter = T.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  const sky = new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: {
      moon: { value: offset.clone().normalize() },
      horizon: { value: horizon }, noiseMap: { value: noise }, drift: { value: 0 }
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }
    `,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 moon, horizon;
      uniform sampler2D noiseMap;
      uniform float drift;

      float noiseAt(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        return texture2D(noiseMap, (i + f*f*(3.-2.*f) + .5)/256.).r;
      }

      void main() {
        vec3 d = normalize(ray);
        float h = max(0., d.y);
        float clear = smoothstep(.015,.22,h);
        vec3 sky = mix(vec3(.001,.002,.013), vec3(.009,.027,.093), exp(-4.*h));
        sky = mix(sky, horizon, exp(-16.*h));

        vec3 cell = d * 104.;
        vec3 seed = fract(floor(cell) * vec3(.1031,.1030,.0973));
        seed += dot(seed, seed.yzx + 33.33);
        float star = fract((seed.x + seed.y) * seed.z);
        vec3 r = fract(cell) - .5;
        float pin = exp(-dot(r,r)*125.);
        sky += clear * pin * smoothstep(.964,1.,star) * vec3(.59,.77,1.);

        float dist = length(d - moon);
        vec3 shine = vec3(.48,.70,1.);
        sky += shine * (.36*exp(-dist*52.) + .085*exp(-dist*7.));
        float limb = fwidth(dist);
        float disc = 1.-smoothstep(.017-limb,.017+limb,dist);
        sky += disc * vec3(1.,1.09,1.2) * (.72 + .68*noiseAt(d.xz*360.));

        vec2 p = d.xz / (h + .09) * vec2(1.7,4.1);
        p.x += drift;
        p.y += noiseAt(p*.56)*1.6;
        float mist = .48*noiseAt(p) + .28*noiseAt(p*2.15) +
                     .16*noiseAt(p*4.6) + .08*noiseAt(p*10.2);
        float veil = smoothstep(.45,.84,mist)*smoothstep(.01,.14,h);
        vec3 cloud = vec3(.032,.054,.107) + shine*.21*exp(-dist*4.);
        sky = mix(sky, cloud, veil*.78);
        gl_FragColor = vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }))
  sky.frustumCulled = false
  sky.renderOrder = 10000
  const probe = new T.Scene()
  probe.add(sky)
  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(probe, 0, .1, 10, { size: 128 }).texture
  pmrem.dispose()
  scene.add(sky)

  renderer.shadowMap.enabled = true
  const sun = new T.DirectionalLight(0xabcaff, 1.06)
  sun.position.copy(offset)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 185 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = .035
  sun.shadow.bias = -.00022
  scene.add(sun, sun.target, new T.HemisphereLight(0x92b7ff, 0x554966, .64))

  function update(camera, dt) {
    sky.material.uniforms.drift.value += dt * .009
  }
  return { sun, offset, update }
}
