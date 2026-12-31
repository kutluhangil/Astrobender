import * as THREE from 'three'
import type { CelestialBodyId } from './planets.ts'
import { CELESTIAL_SPHERE_RADIUS } from './star-catalog.ts'

export type LocalSkyPhase = 'day' | 'twilight' | 'night'

export interface SurfaceAtmosphereProfile {
  bodyId: CelestialBodyId
  /** Overhead zenith sky color during local daytime. */
  zenithDay: [number, number, number]
  /** Horizon scatter color during local daytime. */
  horizonDay: [number, number, number]
  /** Horizon glow during local sunrise/sunset. */
  sunsetHorizon: [number, number, number]
  /** Upper sky color during twilight. */
  sunsetZenith: [number, number, number]
  /** Forward Mie scattering halo around the Sun (blue for dusty Mars, warm white for Earth). */
  mieColor: [number, number, number]
  /** Mie scattering anisotropy sharpness exponent. */
  miePower: number
  /** Optical density multiplier (0 = vacuum, 1 = Earth/Venus thick atmosphere). */
  density: number
  /** True for worlds whose turbulent atmosphere causes night-time stellar scintillation. */
  hasScintillation: boolean
}

/**
 * Physical atmospheric scattering profiles for ground-level observer skies.
 * Airless worlds (Moon, Mercury, icy moons) intentionally return null so the
 * surface camera shows crisp vacuum space with zero twinkling.
 */
export const SURFACE_ATMOSPHERE_PROFILES: Partial<Record<CelestialBodyId, SurfaceAtmosphereProfile>> = {
  earth: {
    bodyId: 'earth',
    zenithDay: [0.09, 0.34, 0.86],
    horizonDay: [0.56, 0.77, 0.96],
    sunsetHorizon: [1.0, 0.42, 0.14],
    sunsetZenith: [0.11, 0.21, 0.48],
    mieColor: [1.0, 0.96, 0.86],
    miePower: 14.0,
    density: 1.0,
    hasScintillation: true,
  },
  mars: {
    bodyId: 'mars',
    // Micron-sized iron-oxide dust scatters red-ochre across the daytime sky
    // while forward Mie diffraction creates Mars's signature cool-blue sunset.
    zenithDay: [0.46, 0.25, 0.14],
    horizonDay: [0.78, 0.50, 0.30],
    sunsetHorizon: [0.64, 0.42, 0.32],
    sunsetZenith: [0.18, 0.16, 0.22],
    mieColor: [0.48, 0.76, 1.0],
    miePower: 9.0,
    density: 0.74,
    hasScintillation: true,
  },
  titan: {
    bodyId: 'titan',
    zenithDay: [0.48, 0.25, 0.07],
    horizonDay: [0.80, 0.48, 0.15],
    sunsetHorizon: [0.88, 0.36, 0.08],
    sunsetZenith: [0.24, 0.12, 0.03],
    mieColor: [1.0, 0.72, 0.32],
    miePower: 6.0,
    density: 0.96,
    hasScintillation: false,
  },
  venus: {
    bodyId: 'venus',
    zenithDay: [0.74, 0.56, 0.24],
    horizonDay: [0.92, 0.72, 0.34],
    sunsetHorizon: [0.96, 0.52, 0.16],
    sunsetZenith: [0.42, 0.26, 0.09],
    mieColor: [1.0, 0.84, 0.52],
    miePower: 5.0,
    density: 0.98,
    hasScintillation: false,
  },
  pluto: {
    bodyId: 'pluto',
    zenithDay: [0.02, 0.05, 0.14],
    horizonDay: [0.16, 0.36, 0.66],
    sunsetHorizon: [0.24, 0.46, 0.80],
    sunsetZenith: [0.02, 0.04, 0.10],
    mieColor: [0.64, 0.84, 1.0],
    miePower: 12.0,
    density: 0.26,
    hasScintillation: false,
  },
}

export function getSurfaceAtmosphereProfile(bodyId: CelestialBodyId): SurfaceAtmosphereProfile | null {
  return SURFACE_ATMOSPHERE_PROFILES[bodyId] ?? null
}

/** Classifies local sky phase from solar elevation above the observer's horizon. */
export function classifyLocalSkyPhase(sunElevationDeg: number): LocalSkyPhase {
  if (sunElevationDeg >= 4) return 'day'
  if (sunElevationDeg >= -12) return 'twilight'
  return 'night'
}

/**
 * Returns how clearly stars & the Milky Way shine through the local atmosphere
 * (1 = crystal clear night or vacuum, ~0 = bright daytime blue/dusty sky).
 */
export function computeSkyStarVisibility(sunElevationDeg: number, atmosphereDensity: number): number {
  const d = Math.max(0, Math.min(1, atmosphereDensity))
  if (d <= 0.01) return 1
  // Smooth transition from full night (-14 deg) to full daytime (+10 deg)
  const dayFraction = Math.max(0, Math.min(1, (sunElevationDeg + 14) / 24))
  return Math.max(0.02, 1 - dayFraction * d * 0.98)
}

/**
 * Sits strictly inside the star shells (12,000) and strictly outside the Solar
 * System planets so daytime atmospheric scatter naturally masks faint stars
 * while keeping the Sun, Moon, and foreground terrain crisp in front.
 */
export const SURFACE_SKY_DOME_RADIUS = CELESTIAL_SPHERE_RADIUS * 0.92

const SURFACE_SKY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vRayDir;

void main() {
  vRayDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`

const SURFACE_SKY_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uLocalUp;
uniform vec3 uSunDir;
uniform vec3 uZenithDay;
uniform vec3 uHorizonDay;
uniform vec3 uSunsetHorizon;
uniform vec3 uSunsetZenith;
uniform vec3 uMieColor;
uniform float uMiePower;
uniform float uDensity;

varying vec3 vRayDir;

void main() {
  #include <logdepthbuf_fragment>
  if (uDensity < 0.01) discard;

  vec3 dir = normalize(vRayDir);
  float elev = dot(dir, uLocalUp);
  float sunElev = dot(uSunDir, uLocalUp);

  // Fade cleanly below local horizon (foreground terrain sphere covers nadir)
  float aboveHorizon = smoothstep(-0.08, 0.04, elev);
  if (aboveHorizon < 0.005) discard;

  float dayFactor = smoothstep(-0.14, 0.24, sunElev);
  float twilightFactor = exp(-pow((sunElev + 0.02) / 0.14, 2.0));
  float horizonBand = pow(1.0 - clamp(max(elev, 0.0), 0.0, 1.0), 2.8);

  vec3 daySky = mix(uZenithDay, uHorizonDay, horizonBand);
  vec3 twilightSky = mix(uSunsetZenith, uSunsetHorizon, pow(horizonBand, 0.72));

  float sunCos = max(dot(dir, uSunDir), 0.0);
  float mieGlow = pow(sunCos, uMiePower) * (0.35 + 0.85 * twilightFactor + 0.25 * horizonBand);

  // Combine daytime Rayleigh/dust sky + sunrise/sunset horizon glow + forward Mie aureole
  vec3 skyCol =
    daySky * dayFactor +
    twilightSky * twilightFactor * (0.65 + 0.55 * pow(sunCos, 2.0)) +
    uMieColor * mieGlow * (0.28 * dayFactor + 0.82 * twilightFactor);

  // Optical opacity: opaque blue/amber daytime dome, translucent twilight veil, transparent at night
  float baseAlpha = clamp(dayFactor * 0.94 + twilightFactor * (0.34 + 0.52 * horizonBand), 0.0, 0.97);
  float alpha = baseAlpha * uDensity * aboveHorizon;
  if (alpha < 0.004) discard;

  // Keep surface sky below the 1.15 HDR bloom threshold so daytime skies never wash out
  gl_FragColor = vec4(min(skyCol, vec3(1.02)), alpha);
}
`

export interface SurfaceSkyDomeRuntime {
  mesh: THREE.Mesh
  update: (options: {
    bodyId: CelestialBodyId | null
    localUp: THREE.Vector3
    sunDir: THREE.Vector3
  }) => {
    hasAtmosphere: boolean
    starVisibility: number
    twinkle: number
    sunElevationDeg: number
    skyPhase: LocalSkyPhase
  }
}

export function createSurfaceSkyDome(radius = SURFACE_SKY_DOME_RADIUS): SurfaceSkyDomeRuntime {
  const uniforms = {
    uLocalUp: { value: new THREE.Vector3(0, 0, 1) },
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uZenithDay: { value: new THREE.Vector3(0.09, 0.34, 0.86) },
    uHorizonDay: { value: new THREE.Vector3(0.56, 0.77, 0.96) },
    uSunsetHorizon: { value: new THREE.Vector3(1.0, 0.42, 0.14) },
    uSunsetZenith: { value: new THREE.Vector3(0.11, 0.21, 0.48) },
    uMieColor: { value: new THREE.Vector3(1.0, 0.96, 0.86) },
    uMiePower: { value: 14.0 },
    uDensity: { value: 0.0 },
  }

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SURFACE_SKY_VERT,
    fragmentShader: SURFACE_SKY_FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  })

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), material)
  mesh.name = 'surface-atmosphere-sky-dome'
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = -2

  return {
    mesh,
    update({ bodyId, localUp, sunDir }) {
      const sunDot = Math.max(-1, Math.min(1, sunDir.dot(localUp)))
      const sunElevationDeg = (Math.asin(sunDot) * 180) / Math.PI
      const skyPhase = classifyLocalSkyPhase(sunElevationDeg)

      if (!bodyId) {
        mesh.visible = false
        uniforms.uDensity.value = 0
        return {
          hasAtmosphere: false,
          starVisibility: 1,
          twinkle: 0,
          sunElevationDeg,
          skyPhase,
        }
      }

      const profile = getSurfaceAtmosphereProfile(bodyId)
      if (!profile) {
        mesh.visible = false
        uniforms.uDensity.value = 0
        return {
          hasAtmosphere: false,
          starVisibility: 1,
          twinkle: 0,
          sunElevationDeg,
          skyPhase,
        }
      }

      uniforms.uLocalUp.value.copy(localUp)
      uniforms.uSunDir.value.copy(sunDir)
      uniforms.uZenithDay.value.set(...profile.zenithDay)
      uniforms.uHorizonDay.value.set(...profile.horizonDay)
      uniforms.uSunsetHorizon.value.set(...profile.sunsetHorizon)
      uniforms.uSunsetZenith.value.set(...profile.sunsetZenith)
      uniforms.uMieColor.value.set(...profile.mieColor)
      uniforms.uMiePower.value = profile.miePower
      uniforms.uDensity.value = profile.density
      mesh.visible = sunElevationDeg > -18

      const starVisibility = computeSkyStarVisibility(sunElevationDeg, profile.density)
      const twinkle = profile.hasScintillation && starVisibility > 0.12 ? 1.0 : 0.0
      return {
        hasAtmosphere: true,
        starVisibility,
        twinkle,
        sunElevationDeg,
        skyPhase,
      }
    },
  }
}
