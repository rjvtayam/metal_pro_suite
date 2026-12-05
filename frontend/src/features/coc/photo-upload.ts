/**
 * Upload state + helpers shared by the COC photo editors (workspace tab and
 * the standalone /certificates/coc/:id/edit form).
 *
 * Photos upload immediately (multipart POST /media, 20 MB cap, image/* only);
 * the returned media_id is stored on the draft and only attached to the
 * certificate when it is saved — MediaThumb resolves ids to signed URLs.
 */
import { useState } from 'react'
import { useUploadMediaApiV1MediaPost } from '../../shared/api/generated/endpoints'
import type { MediaOut } from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

export type AnnexSection = 'facility' | 'installation'

export interface AnnexDraft {
  key: string
  section: AnnexSection
  media_id: string
}

let uid = 0
/** Stable React key for a newly added row/photo (never reused). */
export const nextKey = () => `k${++uid}`

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

/**
 * Upload state shared by every photo cell on a form: which cell is pending,
 * mediaId → freshly signed URL (skips a MediaThumb refetch), and the last
 * upload error.
 */
export function usePhotoUpload() {
  const upload = useUploadMediaApiV1MediaPost()
  const [uploadedUrls, setUploadedUrls] = useState<Record<string, string>>({})
  const [pendingCell, setPendingCell] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const doUpload = async (cell: string, file: File, apply: (m: MediaOut) => void) => {
    setError(null)
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Image exceeds the 20 MB limit.')
      return
    }
    setPendingCell(cell)
    try {
      const r = await upload.mutateAsync({ data: { file } })
      if (r.status === 201) {
        setUploadedUrls((u) => (r.data.url ? { ...u, [r.data.id]: r.data.url } : u))
        apply(r.data)
      }
    } catch (e) {
      setError(msg(e) ?? 'Upload failed.')
    } finally {
      setPendingCell(null)
    }
  }

  return { doUpload, uploadedUrls, pendingCell, error }
}
