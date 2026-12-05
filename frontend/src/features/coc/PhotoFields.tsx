/**
 * Photo-upload UI pieces shared by the two COC editors (project workspace
 * tab and the standalone /certificates/coc/:id/edit form): the Before/After
 * cell for a scope row and an Annex A section with add/remove.
 *
 * Upload state lives in `photo-upload.ts` (usePhotoUpload) so this file only
 * exports components (fast-refresh).
 */
import { useRef, type ReactNode } from 'react'
import { Button } from '../../shared/ui/form-controls'
import { MediaThumb } from './MediaThumb'
import type { AnnexDraft } from './photo-upload'

function FilePicker({
  onPick,
  disabled,
  children,
}: {
  onPick: (file: File) => void
  disabled?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onPick(file)
        }}
      />
      <Button variant="secondary" disabled={disabled} onClick={() => ref.current?.click()}>
        {children}
      </Button>
    </>
  )
}

/** Before/After cell: dashed empty box → thumbnail with replace/remove. */
export function PhotoCell({
  label,
  mediaId,
  url,
  pending,
  onPick,
  onClear,
}: {
  label: string
  mediaId: string | null
  url?: string
  pending: boolean
  onPick: (file: File) => void
  onClear: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div>
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-steel">
        {label} photo
      </span>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onPick(file)
        }}
      />
      {mediaId ? (
        <div className="relative inline-block">
          <button
            type="button"
            title="Replace photo"
            onClick={() => ref.current?.click()}
            className="block"
          >
            <MediaThumb
              mediaId={mediaId}
              url={url}
              alt={`${label} photo`}
              className="h-16 w-24 rounded border border-line object-cover"
              fallback={
                <div className="flex h-16 w-24 items-center justify-center rounded border border-dashed border-line bg-label text-[10px] text-steel">
                  {pending ? 'Uploading…' : '…'}
                </div>
              }
            />
          </button>
          <button
            type="button"
            title={`Remove ${label.toLowerCase()} photo`}
            onClick={onClear}
            className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-xs text-brand shadow hover:bg-brand-light"
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          disabled={pending}
          className="flex h-16 w-24 flex-col items-center justify-center gap-0.5 rounded border border-dashed border-line bg-label text-[10px] text-steel transition hover:border-brand hover:text-brand disabled:opacity-50"
        >
          <span className="text-sm leading-none">＋</span>
          {pending ? 'Uploading…' : label}
        </button>
      )}
    </div>
  )
}

/** One Annex A section (facility or installation) with add/remove. */
export function AnnexSectionEditor({
  title,
  photos,
  uploadedUrls,
  pending,
  onPick,
  onRemove,
}: {
  title: string
  photos: AnnexDraft[]
  uploadedUrls: Record<string, string>
  pending: boolean
  onPick: (file: File) => void
  onRemove: (key: string) => void
}) {
  return (
    <div className="rounded border border-line p-3">
      <div className="mb-2 flex items-center justify-between">
        <h5 className="text-xs font-semibold uppercase tracking-wide text-steel">{title}</h5>
        <FilePicker onPick={onPick} disabled={pending}>
          {pending ? 'Uploading…' : '+ Add photo'}
        </FilePicker>
      </div>
      {photos.length === 0 ? (
        <p className="text-xs text-steel">No photos yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <div key={p.key} className="relative inline-block">
              <MediaThumb
                mediaId={p.media_id}
                url={uploadedUrls[p.media_id]}
                alt={title}
                className="h-20 w-28 rounded border border-line object-cover"
                fallback={
                  <div className="flex h-20 w-28 items-center justify-center rounded border border-dashed border-line bg-label text-[10px] text-steel">
                    …
                  </div>
                }
              />
              <button
                type="button"
                title="Remove photo"
                onClick={() => onRemove(p.key)}
                className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-xs text-brand shadow hover:bg-brand-light"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
