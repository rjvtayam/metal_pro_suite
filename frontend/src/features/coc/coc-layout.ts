import type { CocAnnexPhoto, CocOrientation, CocScopeRow } from './types'

export interface PortraitScopeChunk {
  rows: CocScopeRow[]
  showSigs: boolean
  isContinuation: boolean
}

export interface PortraitAnnexPage {
  facilityPhotos: CocAnnexPhoto[]
  facilityOffset: number
  installationPhotos: CocAnnexPhoto[]
  installationOffset: number
  usePlaceholders: boolean
  isContinuation: boolean
}

/**
 * Mirrors backend `chunk_portrait_scope_rows` so browser preview and PDF output
 * keep at most 3 before/after scope rows together with the signature block.
 */
export function chunkPortraitScopeRows(
  rows: readonly CocScopeRow[],
  maxWithSigs = 3,
  maxMid = 4,
): PortraitScopeChunk[] {
  if (rows.length <= maxWithSigs) {
    return [{ rows: [...rows], showSigs: true, isContinuation: false }]
  }

  const chunks: PortraitScopeChunk[] = []
  let idx = 0
  const total = rows.length
  while (total - idx > maxWithSigs) {
    const remaining = total - idx
    if (remaining <= maxWithSigs * 2) {
      const take = Math.floor(remaining / 2)
      chunks.push({
        rows: rows.slice(idx, idx + take),
        showSigs: false,
        isContinuation: idx > 0,
      })
      idx += take
      break
    }
    chunks.push({
      rows: rows.slice(idx, idx + maxMid),
      showSigs: false,
      isContinuation: idx > 0,
    })
    idx += maxMid
  }
  chunks.push({
    rows: rows.slice(idx),
    showSigs: true,
    isContinuation: chunks.length > 0,
  })
  return chunks
}

export function chunkPortraitAnnexPages(
  facilityPhotos: readonly CocAnnexPhoto[],
  installationPhotos: readonly CocAnnexPhoto[],
): PortraitAnnexPage[] {
  const pages: PortraitAnnexPage[] = [
    {
      facilityPhotos: facilityPhotos.slice(0, 4),
      facilityOffset: 0,
      installationPhotos: installationPhotos.slice(0, 8),
      installationOffset: 0,
      usePlaceholders: true,
      isContinuation: false,
    },
  ]

  let fIdx = 4
  let iIdx = 8
  while (fIdx < facilityPhotos.length || iIdx < installationPhotos.length) {
    const facBatch = facilityPhotos.slice(fIdx, fIdx + 4)
    const facOffset = fIdx
    fIdx += 4
    const instLimit = facBatch.length > 0 ? 8 : 12
    const instBatch = installationPhotos.slice(iIdx, iIdx + instLimit)
    const instOffset = iIdx
    iIdx += instLimit
    pages.push({
      facilityPhotos: facBatch,
      facilityOffset: facOffset,
      installationPhotos: instBatch,
      installationOffset: instOffset,
      usePlaceholders: false,
      isContinuation: true,
    })
  }
  return pages
}

/** Build the `/pdf` query path and download filename for the chosen COC layout. */
export function cocPdfDownloadArgs(
  cocId: string,
  cocNo: string,
  orientation: CocOrientation,
): [path: string, filename: string] {
  const suffix = orientation === 'landscape' ? '-landscape' : ''
  return [`/certificates/coc/${cocId}/pdf?orientation=${orientation}`, `${cocNo}${suffix}.pdf`]
}

/** Exact CSS pixel equivalents of 210mm and 297mm at 96 DPI. */
export const COC_NATURAL_WIDTH: Record<CocOrientation, number> = {
  portrait: 794,
  landscape: 1123,
}

/**
 * Computes screen preview scale factor so fixed A4 print sheets fit cleanly
 * inside tablets (640px-1024px) and compact laptops (1280px-1366px) without
 * horizontal scrollbar clipping. Phone (<640px) uses mobile-flow CSS instead.
 */
export function computeCocPreviewScale(
  containerWidth: number,
  viewportWidth: number,
  orientation: CocOrientation,
): number {
  if (viewportWidth < 640 || containerWidth <= 0) return 1
  const natural = COC_NATURAL_WIDTH[orientation]
  if (containerWidth >= natural) return 1
  return Math.max(0.45, (containerWidth - 4) / natural)
}
