import { useEffect, useRef, useState, type ReactNode } from 'react'
import { COC_NATURAL_WIDTH, computeCocPreviewScale } from './coc-layout'
import type { CocOrientation } from './types'

const PREVIEW_PRINT_RESET_CSS = `
@media print {
  .coc-preview-outer { height: auto !important; overflow: visible !important; }
  .coc-preview-stage { width: auto !important; transform: none !important; }
}
`

/**
 * Wraps CocDocument to proportionally scale oversized Portrait/Landscape sheets
 * onto narrower tablet/laptop screens while leaving phone (<640px) and @media print 1:1.
 */
export function CocPreviewFrame({
  orientation,
  className = '',
  children,
}: {
  orientation: CocOrientation
  className?: string
  children: ReactNode
}) {
  const outerRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(1)
  const [stageHeight, setStageHeight] = useState<number | null>(null)
  const naturalWidth = COC_NATURAL_WIDTH[orientation]

  useEffect(() => {
    const outer = outerRef.current
    const stage = stageRef.current
    if (!outer || !stage) return

    const update = () => {
      const nextScale = computeCocPreviewScale(
        outer.clientWidth,
        window.innerWidth,
        orientation,
      )
      setScale(nextScale)
      setStageHeight(nextScale < 1 ? Math.ceil(stage.scrollHeight * nextScale) : null)
    }

    update()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }

    const observer = new ResizeObserver(update)
    observer.observe(outer)
    observer.observe(stage)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [orientation])

  return (
    <div
      ref={outerRef}
      className={`coc-preview-outer overflow-x-auto ${className}`}
      style={scale < 1 && stageHeight ? { height: `${stageHeight}px`, overflow: 'hidden' } : undefined}
    >
      <style>{PREVIEW_PRINT_RESET_CSS}</style>
      <div
        ref={stageRef}
        className="coc-preview-stage mx-auto"
        style={
          scale < 1
            ? {
                width: `${naturalWidth}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  )
}
