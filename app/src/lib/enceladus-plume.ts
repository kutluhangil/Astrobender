import * as THREE from 'three'

export const ENCELADUS_PLUME_PARTICLE_COUNT = 220

export interface EnceladusPlumeRuntime {
  group: THREE.Group
  update: (timeS: number, sunDir: THREE.Vector3, reducedMotion: boolean) => void
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PLUME_CONE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

const PLUME_CONE_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  #include <logdepthbuf_fragment>
  // vUv.y = 0 at Enceladus's south-polar Tiger Stripes, 1 at outer plume dispersion.
  float h = vUv.y;
  float rise = smoothstep(0.0, 0.14, h);
  float fade = pow(max(0.0, 1.0 - h), 2.15);

  // 4 distinct cryovolcanic jets erupting from Baghdad, Damascus, Cairo, Alexandria sulci.
  float jets = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(vUv.x * 25.1327 + 0.7), 2.4);
  float wisps = 0.80 + 0.20 * sin(h * 18.0 - uTime * 1.4 + vUv.x * 12.566);

  vec3 viewDir = normalize(cameraPosition - vPosW);
  float edge = pow(abs(dot(normalize(vNormalW), viewDir)), 1.05);

  // Cassini-style backlit forward scattering through microscopic water-ice grains.
  float backLight = pow(max(dot(viewDir, -uSunDir), 0.0), 3.2);
  float lit = 0.34 + 0.52 * max(dot(normalize(vNormalW), uSunDir) * 0.5 + 0.5, 0.0) + backLight * 1.15;

  float alpha = rise * fade * jets * wisps * edge * 0.36;
  if (alpha < 0.003) discard;
  vec3 iceCol = mix(vec3(0.68, 0.88, 1.0), vec3(0.95, 0.98, 1.0), clamp(backLight * 0.85, 0.0, 1.0));
  gl_FragColor = vec4(iceCol * lit, alpha);
}
`

const PLUME_GRAIN_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
// aJet = (radialAngle, spreadSlope, speed, phase01)
attribute vec4 aJet;
attribute float aSize;
uniform float uTime;
uniform float uPlumeLength;
uniform float uRadius;
uniform float uPixelRatio;
varying float vAge;
varying vec3 vPosW;

void main() {
  float age = fract(aJet.w + uTime * aJet.z);
  vAge = age;
  float z = -uRadius * 0.96 - age * uPlumeLength;
  float spread = uRadius * 0.14 + age * uPlumeLength * aJet.y;
  vec3 localPos = vec3(
    cos(aJet.x) * spread,
    sin(aJet.x) * spread,
    z
  );
  vec4 wp = modelMatrix * vec4(localPos, 1.0);
  vPosW = wp.xyz;
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.02);
  float px = aSize * uPixelRatio * (uRadius * 14.0 / dist);
  gl_PointSize = clamp(px, 0.8, 9.0);
  #include <logdepthbuf_vertex>
}
`

const PLUME_GRAIN_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;
varying float vAge;
varying vec3 vPosW;

void main() {
  #include <logdepthbuf_fragment>
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  float soft = exp(-r2 * 18.0);
  float life = smoothstep(0.0, 0.12, vAge) * pow(max(0.0, 1.0 - vAge), 1.6);
  vec3 viewDir = normalize(cameraPosition - vPosW);
  float backLight = pow(max(dot(viewDir, -uSunDir), 0.0), 2.8);
  float alpha = soft * life * (0.42 + backLight * 0.55);
  if (alpha < 0.004) discard;
  vec3 col = mix(vec3(0.72, 0.90, 1.0), vec3(1.0), clamp(backLight * 0.8, 0.0, 1.0));
  gl_FragColor = vec4(col * (0.85 + backLight * 0.7), alpha);
}
`

/**
 * Builds Enceladus's south-polar cryovolcanic water-ice plume erupting along
 * local -Z (matching Astrobender's +Z-north sphere convention). Attached as a
 * child of Enceladus's mesh so it rides with the moon's polar axis and spin.
 */
export function createEnceladusPlume(
  enceladusRadius: number,
  pixelRatio = 1,
): EnceladusPlumeRuntime {
  const group = new THREE.Group()
  group.name = 'enceladus-south-pole-plume'

  const plumeLength = enceladusRadius * 2.25
  const sharedSunDir = { value: new THREE.Vector3(1, 0, 0) }
  const sharedTime = { value: 0 }

  // Volumetric multi-jet geyser cone emerging from the south pole along -Z.
  const coneGeo = new THREE.CylinderGeometry(
    enceladusRadius * 0.72,
    enceladusRadius * 0.16,
    plumeLength,
    24,
    1,
    true,
  )
  // Rotate so the narrow base (bottom) sits at z = -0.96*R and wide top extends to -(0.96*R + L).
  coneGeo.rotateX(-Math.PI / 2)
  coneGeo.translate(0, 0, -(enceladusRadius * 0.96 + plumeLength * 0.5))

  const coneMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: sharedSunDir,
      uTime: sharedTime,
    },
    vertexShader: PLUME_CONE_VERT,
    fragmentShader: PLUME_CONE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const coneMesh = new THREE.Mesh(coneGeo, coneMat)
  coneMesh.name = 'enceladus-plume-cone'
  group.add(coneMesh)

  // GPU-advected microscopic ice-crystal spray particles feeding Saturn's E ring.
  const rand = createMulberry32(314159)
  const positions = new Float32Array(ENCELADUS_PLUME_PARTICLE_COUNT * 3)
  const jets = new Float32Array(ENCELADUS_PLUME_PARTICLE_COUNT * 4)
  const sizes = new Float32Array(ENCELADUS_PLUME_PARTICLE_COUNT)

  for (let i = 0; i < ENCELADUS_PLUME_PARTICLE_COUNT; i++) {
    // Cluster azimuthal angles around 4 south-polar Tiger Stripe vents
    const stripe = (i % 4) * (Math.PI / 2)
    const angle = stripe + (rand() - 0.5) * 0.65
    const spreadSlope = 0.08 + rand() * 0.34
    const speed = 0.10 + rand() * 0.14
    const phase = rand()

    positions[i * 3 + 2] = -enceladusRadius
    jets.set([angle, spreadSlope, speed, phase], i * 4)
    sizes[i] = 1.2 + rand() * 2.2
  }

  const grainGeo = new THREE.BufferGeometry()
  grainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  grainGeo.setAttribute('aJet', new THREE.BufferAttribute(jets, 4))
  grainGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))

  const grainMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: sharedSunDir,
      uTime: sharedTime,
      uPlumeLength: { value: plumeLength },
      uRadius: { value: enceladusRadius },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: PLUME_GRAIN_VERT,
    fragmentShader: PLUME_GRAIN_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const grains = new THREE.Points(grainGeo, grainMat)
  grains.name = 'enceladus-plume-grains'
  grains.frustumCulled = false
  group.add(grains)

  return {
    group,
    update(timeS: number, sunDir: THREE.Vector3, reducedMotion: boolean) {
      sharedSunDir.value.copy(sunDir)
      sharedTime.value = reducedMotion ? 0 : timeS
    },
  }
}
