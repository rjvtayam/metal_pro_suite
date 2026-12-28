/**
 * Resolves a stored media UUID to its signed URL and renders it.
 *
 * Fresh uploads pass `url` straight from the upload response (skips the
 * lookup); photos loaded from the server resolve via GET /media/{id}, cached
 * for 10 minutes — signed URLs live 15, so a remount refetches in time.
 */
import type { ReactNode } from 'react'
import { useGetMediaApiV1MediaMediaIdGet } from '../../shared/api/generated/endpoints'
import { apiUrl } from '../../shared/lib/api'

export function MediaThumb({
  mediaId,
  url: knownUrl,
  alt,
  className,
  fallback,
}: {
  mediaId: string
  url?: string | null
  alt: string
  className?: string
  fallback?: ReactNode
}) {
  const { data: res } = useGetMediaApiV1MediaMediaIdGet(mediaId, {
    query: {
      queryKey: ['media', mediaId],
      staleTime: 10 * 60_000,
      enabled: Boolean(mediaId) && !knownUrl,
    },
  })
  const rawUrl = knownUrl || (res?.status === 200 ? res.data.url : undefined)
  const url = rawUrl ? apiUrl(rawUrl) : undefined
  if (!url) {
    return <>{fallback ?? <span className="text-[8pt] text-[#6D6E71]">…</span>}</>
  }
  return <img src={url} alt={alt} className={className} loading="lazy" />
}
