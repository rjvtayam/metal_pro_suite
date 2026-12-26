import { describe, expect, it } from 'vitest'
import { COC_NATURAL_WIDTH, computeCocPreviewScale } from './coc-layout'

describe('computeCocPreviewScale', () => {
  it('leaves phone (<640px) unscaled so CSS responsive flow applies', () => {
    expect(computeCocPreviewScale(340, 360, 'portrait')).toBe(1)
    expect(computeCocPreviewScale(370, 390, 'landscape')).toBe(1)
  })

  it('scales portrait A4 on narrow tablets when container is narrower than 794px', () => {
    const s768 = computeCocPreviewScale(736, 768, 'portrait')
    expect(s768).toBeGreaterThan(0.9)
    expect(s768).toBeLessThan(1)
    expect(computeCocPreviewScale(794, 1280, 'portrait')).toBe(1)
  })

  it('scales landscape A4 on tablets and compact laptops (<1123px)', () => {
    const s1024 = computeCocPreviewScale(784, 1024, 'landscape')
    const s1280 = computeCocPreviewScale(1008, 1280, 'landscape')
    expect(s1024).toBeCloseTo((784 - 4) / COC_NATURAL_WIDTH.landscape, 4)
    expect(s1280).toBeCloseTo((1008 - 4) / COC_NATURAL_WIDTH.landscape, 4)
    expect(computeCocPreviewScale(1168, 1440, 'landscape')).toBe(1)
  })
})
