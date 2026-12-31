import * as THREE from 'three'
import { GeoMoon } from 'astronomy-engine'
import {
  heliocentricPositionAu,
  type CartesianPosition,
  type PlanetaryBodyId,
} from './orbital-mechanics.ts'
import { getProbeHeliocentricAu } from './probe-ephemeris.ts'

export const SPEED_OF_LIGHT_KM_S = 299_792.458
export const AU_KM = 149_597_870.7

export type LightPulseEndpointId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto'
  | 'voyager1'

export interface LightPulsePreset {
  id: string
  from: LightPulseEndpointId
  to: LightPulseEndpointId
  labelTr: string
  labelEn: string
  /** Recommended playback multiplier so the pulse is satisfying to watch. */
  defaultTimeScale: 1 | 60 | 600
}

export const LIGHT_PULSE_PRESETS: readonly LightPulsePreset[] = [
  {
    id: 'earth-moon',
    from: 'earth',
    to: 'moon',
    labelTr: 'Dünya → Ay (1.28 sn · 1×)',
    labelEn: 'Earth → Moon (1.28 s · 1×)',
    defaultTimeScale: 1,
  },
  {
    id: 'sun-earth',
    from: 'sun',
    to: 'earth',
    labelTr: 'Güneş → Dünya (8.3 dk)',
    labelEn: 'Sun → Earth (8.3 min)',
    defaultTimeScale: 60,
  },
  {
    id: 'earth-mars',
    from: 'earth',
    to: 'mars',
    labelTr: 'Dünya → Mars',
    labelEn: 'Earth → Mars',
    defaultTimeScale: 60,
  },
  {
    id: 'earth-jupiter',
    from: 'earth',
    to: 'jupiter',
    labelTr: 'Dünya → Jüpiter',
    labelEn: 'Earth → Jupiter',
    defaultTimeScale: 600,
  },
  {
    id: 'earth-voyager1',
    from: 'earth',
    to: 'voyager1',
    labelTr: 'Dünya → Voyager 1 (~23 sa)',
    labelEn: 'Earth → Voyager 1 (~23 h)',
    defaultTimeScale: 600,
  },
]

function endpointHeliocentricAu(id: LightPulseEndpointId, timeMs: number): CartesianPosition {
  if (id === 'sun') return { x: 0, y: 0, z: 0 }
  if (id === 'moon') {
    const earth = heliocentricPositionAu('earth', timeMs)
    const moon = GeoMoon(new Date(timeMs))
    return {
      x: earth.x + moon.x,
      y: earth.y + moon.y,
      z: earth.z + moon.z,
    }
  }
  if (id === 'voyager1') {
    const v1 = getProbeHeliocentricAu('voyager1', timeMs)
    if (v1) return v1
    // Outside 2024–2032 probe ephemeris window, fall back to Voyager 1's ~165 AU radial distance.
    return { x: -45, y: -152, z: 48 }
  }
  return heliocentricPositionAu(id as PlanetaryBodyId, timeMs)
}

export interface LightTravelMetrics {
  from: LightPulseEndpointId
  to: LightPulseEndpointId
  distanceAu: number
  distanceKm: number
  lightSeconds: number
}

/**
 * Computes exact physical light-travel distance and one-way photon duration
 * between any two supported endpoints at the given UTC timestamp.
 */
export function computeLightTravelMetrics(
  from: LightPulseEndpointId,
  to: LightPulseEndpointId,
  timeMs: number,
): LightTravelMetrics {
  const a = endpointHeliocentricAu(from, timeMs)
  const b = endpointHeliocentricAu(to, timeMs)
  const distanceAu = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  const distanceKm = distanceAu * AU_KM
  const lightSeconds = distanceKm / SPEED_OF_LIGHT_KM_S
  return {
    from,
    to,
    distanceAu,
    distanceKm,
    lightSeconds,
  }
}

export interface LightPulseState {
  active: boolean
  from: LightPulseEndpointId
  to: LightPulseEndpointId
  totalLightSeconds: number
  elapsedLightSeconds: number
  distanceKm: number
  traveledKm: number
  progress: number
  timeScale: number
  arrived: boolean
}

export interface LightPulseRuntime {
  group: THREE.Group
  start: (
    from: LightPulseEndpointId,
    to: LightPulseEndpointId,
    simMs: number,
    timeScale?: number,
  ) => LightPulseState
  setTimeScale: (timeScale: number) => void
  stop: () => void
  getState: () => LightPulseState | null
  update: (
    dtS: number,
    resolveScenePos: (id: LightPulseEndpointId, out: THREE.Vector3) => boolean,
  ) => LightPulseState | null
}

const LOCAL_PLUS_Z = new THREE.Vector3(0, 0, 1)

/**
 * 3D real-time speed-of-light photon pulse runtime: draws a crisp emission
 * track, a glowing wavefront sphere, and expanding Fresnel pulse rings moving
 * from origin to destination at exact physical c (or selectable time scale).
 */
export function createLightPulseRuntime(): LightPulseRuntime {
  const group = new THREE.Group()
  group.name = 'light-speed-pulse'
  group.visible = false

  // Faint guide chord between endpoints
  const guidePositions = new Float32Array(6)
  const guideGeo = new THREE.BufferGeometry()
  guideGeo.setAttribute('position', new THREE.BufferAttribute(guidePositions, 3))
  const guideLine = new THREE.Line(
    guideGeo,
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  guideLine.frustumCulled = false
  group.add(guideLine)

  // Illuminated photon beam already traversed
  const beamPositions = new Float32Array(6)
  const beamGeo = new THREE.BufferGeometry()
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPositions, 3))
  const beamLine = new THREE.Line(
    beamGeo,
    new THREE.LineBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  beamLine.frustumCulled = false
  group.add(beamLine)

  // Leading photon wavefront head
  const photonHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 16, 16),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  photonHead.name = 'photon-head'
  group.add(photonHead)

  // Concentric expanding electromagnetic wavefront rings
  const rings: THREE.Mesh[] = []
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 36),
      new THREE.MeshBasicMaterial({
        color: i === 0 ? 0x67e8f9 : 0xfde68a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    ring.frustumCulled = false
    group.add(ring)
    rings.push(ring)
  }

  let state: LightPulseState | null = null
  const fromPos = new THREE.Vector3()
  const toPos = new THREE.Vector3()
  const currentPos = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const ringQuat = new THREE.Quaternion()

  return {
    group,
    start(from, to, simMs, timeScale = 1) {
      const metrics = computeLightTravelMetrics(from, to, simMs)
      const safeTotal = Math.max(0.01, metrics.lightSeconds)
      state = {
        active: true,
        from,
        to,
        totalLightSeconds: safeTotal,
        elapsedLightSeconds: 0,
        distanceKm: metrics.distanceKm,
        traveledKm: 0,
        progress: 0,
        timeScale: Math.max(1, timeScale),
        arrived: false,
      }
      group.visible = true
      return { ...state }
    },
    setTimeScale(timeScale) {
      if (!state) return
      state.timeScale = Math.max(1, timeScale)
    },
    stop() {
      state = null
      group.visible = false
    },
    getState() {
      return state ? { ...state } : null
    },
    update(dtS, resolveScenePos) {
      if (!state || !state.active) {
        group.visible = false
        return null
      }
      const okFrom = resolveScenePos(state.from, fromPos)
      const okTo = resolveScenePos(state.to, toPos)
      if (!okFrom || !okTo) {
        group.visible = false
        return { ...state }
      }
      group.visible = true

      if (!state.arrived) {
        state.elapsedLightSeconds = Math.min(
          state.totalLightSeconds,
          state.elapsedLightSeconds + Math.max(0, dtS) * state.timeScale,
        )
        state.progress = Math.min(1, state.elapsedLightSeconds / state.totalLightSeconds)
        state.traveledKm = state.distanceKm * state.progress
        if (state.progress >= 1) state.arrived = true
      }

      currentPos.lerpVectors(fromPos, toPos, state.progress)
      const span = fromPos.distanceTo(toPos)
      const headScale = Math.max(0.35, Math.min(3.8, span * 0.012))

      const guideAttr = guideGeo.getAttribute('position') as THREE.BufferAttribute
      guideAttr.setXYZ(0, fromPos.x, fromPos.y, fromPos.z)
      guideAttr.setXYZ(1, toPos.x, toPos.y, toPos.z)
      guideAttr.needsUpdate = true

      const beamAttr = beamGeo.getAttribute('position') as THREE.BufferAttribute
      beamAttr.setXYZ(0, fromPos.x, fromPos.y, fromPos.z)
      beamAttr.setXYZ(1, currentPos.x, currentPos.y, currentPos.z)
      beamAttr.needsUpdate = true

      photonHead.position.copy(currentPos)
      photonHead.scale.setScalar(headScale)

      dir.copy(toPos).sub(fromPos)
      if (dir.lengthSq() > 1e-8) {
        dir.normalize()
        ringQuat.setFromUnitVectors(LOCAL_PLUS_Z, dir)
      }

      rings.forEach((ring, idx) => {
        ring.position.copy(currentPos)
        ring.quaternion.copy(ringQuat)
        const pulse = ((state!.elapsedLightSeconds * 1.4 + idx * 0.5) % 1)
        const s = headScale * (1.2 + pulse * 3.4)
        ring.scale.setScalar(s)
        ;(ring.material as THREE.MeshBasicMaterial).opacity = state!.arrived
          ? 0.45 * (1 - pulse)
          : 0.85 * (1 - pulse * 0.85)
      })

      return { ...state }
    },
  }
}
