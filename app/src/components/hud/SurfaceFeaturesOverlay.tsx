import { useEffect, useState, type RefObject } from 'react'
import type { GlobeEngine, ProjectedSurfaceFeature } from '@/lib/globe-engine'
import type { CelestialBodyId } from '@/lib/planets'
import {
  surfaceFeatureKindLabel,
  type SurfaceFeature,
} from '@/lib/surface-features'
import type { UiLanguage } from '@/lib/ui-language'

interface SurfaceFeaturesOverlayProps {
  visible: boolean
  bodyId: CelestialBodyId
  engineRef: RefObject<GlobeEngine | null>
  onSelectFeature: (feature: SurfaceFeature) => void
  language?: UiLanguage
}

/**
 * Lightweight 2D screen-space label overlay for USGS/IAU geological features on
 * the currently focused solid world. Projects only front-hemisphere landmarks
 * at 10 Hz so zero extra 3D draw calls or DOM thrashing occur.
 */
export default function SurfaceFeaturesOverlay({
  visible,
  bodyId,
  engineRef,
  onSelectFeature,
  language = 'tr',
}: SurfaceFeaturesOverlayProps) {
  const [items, setItems] = useState<ProjectedSurfaceFeature[]>([])

  useEffect(() => {
    if (!visible) return
    const tick = () => {
      const engine = engineRef.current
      if (!engine || engine.isSurfaceViewActive() || engine.isCupolaViewActive()) {
        setItems([])
        return
      }
      setItems(engine.getProjectedSurfaceFeatures(bodyId))
    }
    tick()
    const id = window.setInterval(tick, 120)
    return () => window.clearInterval(id)
  }, [bodyId, engineRef, visible])

  if (!visible || items.length === 0) return null

  return (
    <div
      aria-label={language === 'tr' ? 'IAU yüzey şekli etiketleri' : 'IAU surface feature labels'}
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {items.map(({ feature, x, y }) => {
        const label = language === 'tr' ? feature.nameTr : feature.name
        return (
          <button
            key={feature.id}
            type="button"
            onClick={() => onSelectFeature(feature)}
            style={{
              transform: `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -50%)`,
            }}
            className="pointer-events-auto absolute left-0 top-0 flex items-center gap-1 rounded-full border border-amber-300/40 bg-[#080c14]/78 px-2 py-0.5 font-mono text-[9px] text-amber-100/95 shadow-[0_0_12px_rgba(251,191,36,0.16)] backdrop-blur-sm transition-colors hover:border-amber-200 hover:bg-amber-500/25"
            title={`${label} (${surfaceFeatureKindLabel(feature.kind, language)} · ${feature.diameterKm} km)`}
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
            <span className="whitespace-nowrap">{label}</span>
          </button>
        )
      })}
    </div>
  )
}
