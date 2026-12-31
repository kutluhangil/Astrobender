import * as THREE from 'three'
import type { DeepSpaceProbe } from './probes'

const SPACECRAFT_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPosW = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`

const SPACECRAFT_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;
uniform vec3 uBaseColor;
uniform float uSpecStrength;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vNormalW);
  float lit = max(dot(n, uSunDir), 0.0);
  vec3 viewDir = normalize(cameraPosition - vPosW);
  vec3 halfDir = normalize(uSunDir + viewDir);
  float spec = pow(max(dot(n, halfDir), 0.0), 28.0) * uSpecStrength * step(0.01, lit);
  vec3 col = uBaseColor * (0.24 + 0.86 * lit) + vec3(1.0, 0.99, 0.98) * spec;
  gl_FragColor = vec4(min(col, vec3(0.92)), 1.0);
}
`

function makePartMaterial(
  colorHex: number,
  specStrength: number,
  materials: THREE.ShaderMaterial[],
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0, 0, 1) },
      uBaseColor: { value: new THREE.Color(colorHex) },
      uSpecStrength: { value: specStrength },
    },
    vertexShader: SPACECRAFT_VERT,
    fragmentShader: SPACECRAFT_FRAG,
    side: THREE.DoubleSide,
  })
  materials.push(mat)
  return mat
}

function makeDishGeometry(radius: number, depth: number, segments = 20): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 5; i++) {
    const t = i / 5
    const r = t * radius
    const y = t * t * depth
    pts.push(new THREE.Vector2(r, y))
  }
  const geo = new THREE.LatheGeometry(pts, segments)
  geo.rotateX(Math.PI / 2)
  return geo
}

function makeBeaconTexture(colorHex: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const c = new THREE.Color(colorHex)
  const r = Math.round(c.r * 255)
  const g = Math.round(c.g * 255)
  const b = Math.round(c.b * 255)
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, `rgba(255, 255, 255, 0.95)`)
  grad.addColorStop(0.25, `rgba(${r}, ${g}, ${b}, 0.7)`)
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.0)`)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function createSpacecraftModel(probe: DeepSpaceProbe, accentHex: number): THREE.Group {
  const group = new THREE.Group()
  group.name = probe.name
  const materials: THREE.ShaderMaterial[] = []

  const goldFoil = makePartMaterial(0xd4a63f, 0.45, materials)
  const whiteDish = makePartMaterial(0xe8ecf2, 0.25, materials)
  const solarBlue = makePartMaterial(0x1f4b8e, 0.55, materials)
  const darkMetal = makePartMaterial(0x3b4252, 0.35, materials)
  const shieldSilver = makePartMaterial(0x9ea9bf, 0.48, materials)

  if (probe.id === 'voyager1' || probe.id === 'voyager2') {
    const dish = new THREE.Mesh(makeDishGeometry(0.16, 0.045), whiteDish)
    dish.position.z = 0.03
    group.add(dish)

    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.055, 10), goldFoil)
    bus.rotation.x = Math.PI / 2
    bus.position.z = -0.025
    group.add(bus)

    const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 6), darkMetal)
    magBoom.rotation.z = Math.PI / 2
    magBoom.position.set(0.17, 0, -0.02)
    group.add(magBoom)

    const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.17, 8), darkMetal)
    rtgBoom.rotation.z = Math.PI / 2
    rtgBoom.position.set(-0.12, -0.04, -0.03)
    group.add(rtgBoom)
  } else if (probe.id === 'jwst') {
    // 5-layer diamond sunshield
    for (let layer = 0; layer < 5; layer++) {
      const s = 1 - layer * 0.045
      const shieldGeo = new THREE.BoxGeometry(0.24 * s, 0.004, 0.36 * s)
      const shield = new THREE.Mesh(shieldGeo, shieldSilver)
      shield.position.y = -0.03 + layer * 0.011
      group.add(shield)
    }
    // Primary hexagonal gold mirror cluster
    const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.015, 6), goldFoil)
    mirror.rotation.x = Math.PI / 2
    mirror.position.set(0, 0.075, 0.02)
    group.add(mirror)

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.14, 6), darkMetal)
    tower.rotation.x = Math.PI / 2
    tower.position.set(0, 0.075, 0.09)
    group.add(tower)
  } else if (probe.id === 'newhorizons') {
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.045, 3), goldFoil)
    bus.rotation.x = Math.PI / 2
    group.add(bus)

    const dish = new THREE.Mesh(makeDishGeometry(0.13, 0.035), whiteDish)
    dish.position.z = 0.035
    group.add(dish)

    const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.14, 8), darkMetal)
    rtg.rotation.z = Math.PI / 2
    rtg.position.set(0.11, -0.02, -0.01)
    group.add(rtg)
  } else if (probe.id === 'juno') {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.055, 6), goldFoil)
    core.rotation.x = Math.PI / 2
    group.add(core)

    for (let arm = 0; arm < 3; arm++) {
      const wingPivot = new THREE.Group()
      wingPivot.rotation.z = (arm * Math.PI * 2) / 3
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.007), solarBlue)
      wing.position.x = 0.19
      wingPivot.add(wing)
      group.add(wingPivot)
    }
  } else if (probe.id === 'parker-solar-probe') {
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.018, 6), darkMetal)
    shield.rotation.x = Math.PI / 2
    shield.position.z = 0.06
    group.add(shield)

    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 6), goldFoil)
    bus.rotation.x = Math.PI / 2
    bus.position.z = -0.01
    group.add(bus)

    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.006), solarBlue)
      panel.position.set(side * 0.085, 0, -0.03)
      panel.rotation.y = side * 0.35
      group.add(panel)
    }
  } else if (probe.id === 'bepicolombo') {
    // ESA Mercury Planetary Orbiter: ceramic white thermal radiator + single canted solar wing
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.12), shieldSilver)
    group.add(bus)

    const dish = new THREE.Mesh(makeDishGeometry(0.08, 0.025), whiteDish)
    dish.position.set(0, 0.055, 0.02)
    dish.rotation.x = -Math.PI / 3
    group.add(dish)

    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.007), solarBlue)
    wing.position.set(0.195, 0, 0)
    wing.rotation.x = 0.35
    group.add(wing)

    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.18, 6), darkMetal)
    boom.rotation.z = Math.PI / 2
    boom.position.set(-0.14, 0, -0.01)
    group.add(boom)
  } else if (probe.id === 'psyche') {
    // NASA Psyche: twin 5-panel cross-shaped Hall-thruster solar arrays
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.11), shieldSilver)
    group.add(bus)

    const dish = new THREE.Mesh(makeDishGeometry(0.085, 0.025), whiteDish)
    dish.position.set(0, 0, 0.065)
    group.add(dish)

    for (const side of [-1, 1]) {
      const mainWing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.007), solarBlue)
      mainWing.position.set(side * 0.19, 0, 0)
      group.add(mainWing)
      const crossWing = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.19, 0.007), solarBlue)
      crossWing.position.set(side * 0.19, 0, 0)
      group.add(crossWing)
    }
  } else if (probe.id === 'juice') {
    // ESA JUICE: signature giant 85 m² cruciform solar wings + 16 m RIME radar antenna
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.12), goldFoil)
    group.add(bus)

    const dish = new THREE.Mesh(makeDishGeometry(0.11, 0.03), whiteDish)
    dish.position.z = 0.07
    group.add(dish)

    for (const side of [-1, 1]) {
      const mainWing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.007), solarBlue)
      mainWing.position.set(side * 0.22, 0, 0)
      group.add(mainWing)
      const crossWing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.007), solarBlue)
      crossWing.position.set(side * 0.20, 0, 0)
      group.add(crossWing)
    }

    const rimeRadar = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.34, 6), darkMetal)
    rimeRadar.position.set(0, 0, -0.04)
    group.add(rimeRadar)
  } else if (probe.id === 'lucy') {
    // NASA Lucy: unmistakable twin 7.3 m circular UltraFlex fan-folded solar arrays
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.09, 8), goldFoil)
    bus.rotation.x = Math.PI / 2
    group.add(bus)

    const dish = new THREE.Mesh(makeDishGeometry(0.08, 0.025), whiteDish)
    dish.position.z = 0.055
    group.add(dish)

    for (const side of [-1, 1]) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.007, 10), solarBlue)
      disc.rotation.x = Math.PI / 2
      disc.position.set(side * 0.205, 0, 0)
      group.add(disc)
    }
  } else {
    // Europa Clipper & general deep-space orbiter
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.11, 8), goldFoil)
    bus.rotation.x = Math.PI / 2
    group.add(bus)

    const dish = new THREE.Mesh(makeDishGeometry(0.085, 0.025), whiteDish)
    dish.position.z = 0.06
    group.add(dish)

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.085, 0.007), solarBlue)
      wing.position.set(side * 0.21, 0, 0)
      group.add(wing)
    }
  }

  // Distance-friendly beacon sprite so probes stay easy to spot and pick
  const beaconTex = makeBeaconTexture(accentHex)
  if (beaconTex) {
    const beacon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: beaconTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    beacon.scale.setScalar(0.45)
    group.add(beacon)
  }

  group.userData.probe = probe
  group.userData.spacecraftMaterials = materials
  return group
}
