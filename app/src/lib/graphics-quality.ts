export type GraphicsQuality = 'auto' | 'high' | 'ultra'

export interface GraphicsQualityProfile {
  id: GraphicsQuality
  labelTr: string
  labelEn: string
  /** Maximum devicePixelRatio cap before pixel-budget clamping. */
  dprCap: number
  /** Maximum total renderbuffer pixels (width * height * dpr^2). */
  maxPixels: number
  /** Frame time threshold (ms) above which adaptive protection steps DPR down. */
  degradeFrameMs: number
  /** Bloom intensity multiplier for this tier. */
  bloomScale: number
}

export const GRAPHICS_QUALITY_STORAGE_KEY = 'astrobender:graphics-quality'

export const GRAPHICS_QUALITY_PROFILES: Record<GraphicsQuality, GraphicsQualityProfile> = {
  auto: {
    id: 'auto',
    labelTr: 'Oto',
    labelEn: 'Auto',
    dprCap: 1.5,
    maxPixels: 25_000_000,
    degradeFrameMs: 38,
    bloomScale: 1.0,
  },
  high: {
    id: 'high',
    labelTr: 'Yüksek',
    labelEn: 'High',
    dprCap: 1.75,
    maxPixels: 32_000_000,
    degradeFrameMs: 46,
    bloomScale: 1.05,
  },
  ultra: {
    id: 'ultra',
    labelTr: 'Ultra 2×',
    labelEn: 'Ultra 2×',
    dprCap: 2.0,
    maxPixels: 42_000_000,
    degradeFrameMs: 56,
    bloomScale: 1.1,
  },
}

export const GRAPHICS_QUALITY_ORDER: readonly GraphicsQuality[] = ['auto', 'high', 'ultra']

export function isGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === 'auto' || value === 'high' || value === 'ultra'
}

/**
 * Computes the clamped pixel ratio for a viewport and quality preset.
 * Keeps total renderbuffer allocation inside the tier's pixel budget and steps
 * down cleanly when adaptive performance protection has tripped.
 */
export function computeEffectiveDpr(
  width: number,
  height: number,
  devicePixelRatio: number,
  preset: GraphicsQuality,
  degraded = false,
): number {
  const safeW = Math.max(1, Number.isFinite(width) ? width : 1)
  const safeH = Math.max(1, Number.isFinite(height) ? height : 1)
  const safeDeviceDpr = Math.max(0.5, Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1)
  const profile = GRAPHICS_QUALITY_PROFILES[preset]
  const cap = degraded ? Math.min(profile.dprCap, 1.0) : profile.dprCap
  const pixelBudgetDpr = Math.sqrt(profile.maxPixels / (safeW * safeH))
  return Math.max(0.5, Math.min(safeDeviceDpr, cap, pixelBudgetDpr))
}

export function loadGraphicsQuality(): GraphicsQuality {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'auto'
    const stored = window.localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY)
    return isGraphicsQuality(stored) ? stored : 'auto'
  } catch {
    return 'auto'
  }
}

export function saveGraphicsQuality(preset: GraphicsQuality): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, preset)
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
