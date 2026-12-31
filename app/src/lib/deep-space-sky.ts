import * as THREE from 'three'
import { CELESTIAL_SPHERE_RADIUS } from './star-catalog.ts'

/** IAU J2000 North Galactic Pole (12h 51m 26.28s, +27° 07' 41.7"). */
export const NORTH_GALACTIC_POLE_J2000 = {
  raDeg: 192.85948,
  decDeg: 27.12825,
} as const

/** IAU J2000 Galactic Center origin (l = 0°, b = 0°, Sagittarius). */
export const GALACTIC_CENTER_J2000 = {
  raDeg: 266.40499,
  decDeg: -28.93617,
} as const

/** J2000 mean obliquity of the ecliptic (degrees). */
export const OBLIQUITY_J2000_DEG = 23.4392911

/**
 * Radius of the procedural Milky Way & Zodiacal Light sky dome in scene units.
 * Sits strictly behind both the catalogued star sphere (12,000) and the deep
 * background star shell (12,048), while remaining comfortably inside the
 * 25,000-unit camera far clip plane.
 */
export const MILKY_WAY_DOME_RADIUS = CELESTIAL_SPHERE_RADIUS * 1.03

export type Vec3Tuple = [number, number, number]

export interface GalacticBasisEqj {
  /** Unit vector in +Z-north EQJ pointing toward Galactic Center (l = 0°, b = 0°). */
  xAxis: Vec3Tuple
  /** Unit vector in +Z-north EQJ pointing toward Galactic longitude l = +90°, b = 0° (Cygnus). */
  yAxis: Vec3Tuple
  /** Unit vector in +Z-north EQJ pointing toward North Galactic Pole (b = +90°). */
  zAxis: Vec3Tuple
}

const DEG = Math.PI / 180

function eqjUnit(raDeg: number, decDeg: number): Vec3Tuple {
  const ra = raDeg * DEG
  const dec = decDeg * DEG
  const cosDec = Math.cos(dec)
  return [cosDec * Math.cos(ra), cosDec * Math.sin(ra), Math.sin(dec)]
}

function dot3(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function cross3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

function normalize3(v: Vec3Tuple): Vec3Tuple {
  const len = Math.hypot(v[0], v[1], v[2])
  if (len <= 0) return [1, 0, 0]
  return [v[0] / len, v[1] / len, v[2] / len]
}

/**
 * Right-handed orthonormal Galactic coordinate basis expressed in Astrobender's
 * +Z-north J2000 equatorial (EQJ) scene frame.
 */
export function getGalacticBasisEqj(): GalacticBasisEqj {
  const zAxis = normalize3(
    eqjUnit(NORTH_GALACTIC_POLE_J2000.raDeg, NORTH_GALACTIC_POLE_J2000.decDeg),
  )
  const rawCenter = eqjUnit(GALACTIC_CENTER_J2000.raDeg, GALACTIC_CENTER_J2000.decDeg)
  const proj = dot3(rawCenter, zAxis)
  const xAxis = normalize3([
    rawCenter[0] - proj * zAxis[0],
    rawCenter[1] - proj * zAxis[1],
    rawCenter[2] - proj * zAxis[2],
  ])
  const yAxis = normalize3(cross3(zAxis, xAxis))
  return { xAxis, yAxis, zAxis }
}

/**
 * Unit vector toward the North Ecliptic Pole in Astrobender's +Z-north EQJ frame.
 * Vernal equinox (+X) lies on both equator and ecliptic; summer solstice lies at
 * (0, cos ε, sin ε), so ecliptic north is (0, -sin ε, cos ε).
 */
export function getEclipticNorthEqj(): Vec3Tuple {
  const eps = OBLIQUITY_J2000_DEG * DEG
  return [0, -Math.sin(eps), Math.cos(eps)]
}

const GALACTIC_BASIS = getGalacticBasisEqj()

/** Transforms a direction vector from +Z-north EQJ into Galactic Cartesian (l=0 -> +X, l=90 -> +Y, b=+90 -> +Z). */
export function eqjToGalactic(x: number, y: number, z: number): Vec3Tuple {
  const v: Vec3Tuple = [x, y, z]
  return [
    dot3(v, GALACTIC_BASIS.xAxis),
    dot3(v, GALACTIC_BASIS.yAxis),
    dot3(v, GALACTIC_BASIS.zAxis),
  ]
}

/** Transforms a Galactic Cartesian vector (gx, gy, gz) into Astrobender's +Z-north EQJ frame. */
export function galacticToEqj(gx: number, gy: number, gz: number): Vec3Tuple {
  const { xAxis, yAxis, zAxis } = GALACTIC_BASIS
  return [
    gx * xAxis[0] + gy * yAxis[0] + gz * zAxis[0],
    gx * xAxis[1] + gy * yAxis[1] + gz * zAxis[1],
    gx * xAxis[2] + gy * yAxis[2] + gz * zAxis[2],
  ]
}

const DEEP_SPACE_SKY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDirEqj;
void main() {
  vDirEqj = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`

/**
 * Procedural deep-space Milky Way, Great Rift interstellar dust lanes,
 * Magellanic Clouds, M31 Andromeda haze, and ecliptic Zodiacal Light rendered
 * directly in J2000 Galactic and Ecliptic coordinates over true #000000 space.
 */
const DEEP_SPACE_SKY_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uGalX;
uniform vec3 uGalY;
uniform vec3 uGalZ;
uniform vec3 uEclipticNorth;
uniform vec3 uSunDir;
uniform float uExposure;

varying vec3 vDirEqj;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbm2(vec3 p) {
  float sum = 0.60 * noise3D(p);
  p = p * 2.11 + vec3(13.1, -7.4, 5.7);
  sum += 0.40 * noise3D(p);
  return sum;
}

float fbm3(vec3 p) {
  float sum = 0.54 * noise3D(p);
  p = p * 2.07 + vec3(13.1, -7.4, 5.7);
  sum += 0.30 * noise3D(p);
  p = p * 2.07 + vec3(-6.3, 11.2, -4.9);
  sum += 0.16 * noise3D(p);
  return sum;
}

void main() {
#include <logdepthbuf_fragment>
  vec3 dir = normalize(vDirEqj);

  // Transform J2000 equatorial direction into exact J2000 Galactic coordinates.
  vec3 gDir = normalize(vec3(
    dot(dir, uGalX),
    dot(dir, uGalY),
    dot(dir, uGalZ)
  ));

  float lat = asin(clamp(gDir.z, -1.0, 1.0));
  float absLat = abs(lat);
  vec3 milkyWay = vec3(0.0);

  // Skip all 3D noise evaluations far from the Galactic plane (~60% of the sky),
  // saving massive fragment bandwidth on Retina/4K and software WebGL alike.
  if (absLat < 0.72) {
    float lon = atan(gDir.y, gDir.x);

    // Galactic disc + central Sagittarius bulge profile.
    float coreAlign = smoothstep(-0.25, 1.0, gDir.x);
    float diskWidth = mix(0.115, 0.195, pow(coreAlign, 1.8));
    float diskEnv = exp(-pow(lat / diskWidth, 2.0));
    float bulgeEnv = exp(-pow(lat / 0.23, 2.0)) * pow(max(0.0, gDir.x), 3.2);
    float outerHalo = exp(-pow(lat / 0.38, 2.0)) * 0.14;

    // Longitudinal richness: brightest across Sagittarius, Scutum, Cygnus (+90 deg)
    // and Carina (-90 deg), quieter toward the Auriga/Orion anticenter (180 deg).
    float cygnusCarina = 0.20 * pow(abs(gDir.y), 2.4) * exp(-pow(lat / 0.14, 2.0));
    float lonDensity = 0.30 + 0.70 * pow(0.5 + 0.5 * gDir.x, 1.55) + cygnusCarina;

    // Lean domain-warped 3D spherical FBM for unresolved star clouds + Great Rift.
    float largeClouds = fbm3(gDir * 4.2 + vec3(2.4, -1.7, 4.1));
    vec3 warp = vec3(largeClouds - 0.5, 0.5 - largeClouds, (largeClouds - 0.5) * 0.7);
    float fineClouds = fbm3(gDir * 11.2 + warp * 0.78);
    float starCloudTex = smoothstep(0.24, 0.86, largeClouds * 0.64 + fineClouds * 0.36);

    // Great Rift / Aquila Rift dark interstellar dust lanes bisecting the plane.
    float riftFilaments = 0.0;
    float riftCore = 0.0;
    if (absLat < 0.28) {
      float riftOffset = 0.022 * sin(lon * 2.0 + 0.35) + (largeClouds - 0.5) * 0.10;
      riftCore = exp(-pow((lat - riftOffset) / 0.056, 2.0));
      riftFilaments = smoothstep(0.30, 0.76, fbm2(gDir * 9.2 + warp * 0.85 + vec3(-4.1, 7.2, 1.8)));
    }
    float innerGalaxyWeight = smoothstep(-0.62, 0.35, gDir.x);

    // Coalsack dark nebula (l ~ 303 deg, b ~ -1 deg).
    vec3 coalsackDir = normalize(vec3(0.545, -0.838, -0.017));
    float coalsack = smoothstep(0.9965, 0.9994, dot(gDir, coalsackDir)) * 0.85;

    float dustOpticalDepth = (riftCore * riftFilaments * (0.45 + 0.95 * innerGalaxyWeight) + coalsack) * 1.35;
    float dustTransmittance = exp(-dustOpticalDepth * 2.15);

    // Photographic natural palette: warm champagne K/M bulge, cool silver-blue spiral arms,
    // dusty umber extinction along rift borders — zero neon purple/cyan washout.
    vec3 armColor = vec3(0.58, 0.68, 0.86);
    vec3 bulgeColor = vec3(0.96, 0.85, 0.68);
    vec3 dustEdgeTint = vec3(0.34, 0.21, 0.14);

    float bulgeWeight = clamp(bulgeEnv * 1.45, 0.0, 1.0);
    vec3 baseStarlight = mix(armColor, bulgeColor, bulgeWeight * 0.78);

    // Very subtle isolated H-II ionized emission patches inside bright spiral clouds.
    float h2Mask = smoothstep(0.68, 0.88, fineClouds) * smoothstep(0.58, 0.82, largeClouds) * diskEnv * (1.0 - bulgeWeight * 0.5);
    baseStarlight = mix(baseStarlight, vec3(0.84, 0.56, 0.58), h2Mask * 0.16);

    float bandEnergy =
      (diskEnv * lonDensity * (0.28 + 0.72 * starCloudTex) +
       bulgeEnv * (0.58 + 0.42 * largeClouds) +
       outerHalo * (0.35 + 0.65 * largeClouds)) * 0.125;

    milkyWay = baseStarlight * bandEnergy * dustTransmittance;
    // Subtle warm-brown reddened dust glow along edges of the Great Rift.
    float riftEdge = clamp(dustOpticalDepth * 0.85, 0.0, 1.0) * (1.0 - dustTransmittance);
    milkyWay += dustEdgeTint * bandEnergy * riftEdge * 0.22;
  }

  // Real extragalactic neighbors placed at their exact J2000 Galactic directions:
  // Large Magellanic Cloud (l ~ 280.5, b ~ -32.9)
  vec3 lmcDir = normalize(vec3(0.153, -0.826, -0.543));
  float lmcDot = dot(gDir, lmcDir);
  float lmcGlow = lmcDot > 0.990
    ? pow(smoothstep(0.991, 0.9992, lmcDot), 1.8) * (0.60 + 0.40 * noise3D(gDir * 14.0))
    : 0.0;
  // Small Magellanic Cloud (l ~ 302.8, b ~ -44.3)
  vec3 smcDir = normalize(vec3(0.388, -0.601, -0.699));
  float smcDot = dot(gDir, smcDir);
  float smcGlow = smcDot > 0.995
    ? pow(smoothstep(0.9955, 0.9995, smcDot), 1.9) * (0.60 + 0.40 * noise3D(gDir * 16.0))
    : 0.0;
  // Andromeda Galaxy M31 (l ~ 121.2, b ~ -21.6)
  vec3 m31Dir = normalize(vec3(-0.481, 0.796, -0.368));
  float m31Glow = pow(smoothstep(0.9978, 0.99985, dot(gDir, m31Dir)), 2.2);

  vec3 neighborGalaxies =
    vec3(0.68, 0.75, 0.88) * (lmcGlow * 0.055 + smcGlow * 0.036) +
    vec3(0.92, 0.87, 0.76) * (m31Glow * 0.048);

  // Faint Zodiacal Light: sunlight scattered by interplanetary dust in the ecliptic plane,
  // plus subtle anti-solar Gegenschein.
  float eclLat = asin(clamp(dot(dir, uEclipticNorth), -1.0, 1.0));
  float sunCos = dot(dir, uSunDir);
  float zodiacalWidth = mix(0.24, 0.145, smoothstep(-0.2, 0.92, sunCos));
  float zodiacalPlane = exp(-pow(eclLat / zodiacalWidth, 2.0));
  float zodiacalCone = smoothstep(-0.18, 0.94, sunCos) * (1.0 - smoothstep(0.96, 0.998, sunCos));
  float gegenschein = pow(max(-sunCos, 0.0), 18.0) * exp(-pow(eclLat / 0.15, 2.0));
  vec3 zodiacalLight = vec3(0.88, 0.84, 0.77) * (zodiacalPlane * zodiacalCone * 0.028 + gegenschein * 0.012);

  vec3 sky = (milkyWay + neighborGalaxies + zodiacalLight) * uExposure;
  gl_FragColor = vec4(sky, 1.0);
}
`

export interface DeepSpaceSkyDome {
  mesh: THREE.Mesh
  material: THREE.ShaderMaterial
  update: (sunDirFromCamera: THREE.Vector3, exposure: number) => void
}

/**
 * Builds the procedural J2000 Galactic Milky Way + Zodiacal Light sky dome.
 * Sits inside `skyGroup` so it tracks the camera at infinity without parallax.
 */
export function createDeepSpaceSkyDome(radius = MILKY_WAY_DOME_RADIUS): DeepSpaceSkyDome {
  const basis = getGalacticBasisEqj()
  const eclipticNorth = getEclipticNorthEqj()

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uGalX: { value: new THREE.Vector3(...basis.xAxis) },
      uGalY: { value: new THREE.Vector3(...basis.yAxis) },
      uGalZ: { value: new THREE.Vector3(...basis.zAxis) },
      uEclipticNorth: { value: new THREE.Vector3(...eclipticNorth) },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uExposure: { value: 1.0 },
    },
    vertexShader: DEEP_SPACE_SKY_VERT,
    fragmentShader: DEEP_SPACE_SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
  })

  const geometry = new THREE.SphereGeometry(radius, 64, 32)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'milky-way-sky-dome'
  mesh.frustumCulled = false
  mesh.renderOrder = -10

  return {
    mesh,
    material,
    update(sunDirFromCamera: THREE.Vector3, exposure: number) {
      material.uniforms.uSunDir.value.copy(sunDirFromCamera)
      material.uniforms.uExposure.value = exposure
    },
  }
}
