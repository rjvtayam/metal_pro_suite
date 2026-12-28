import { useState } from 'react'
import { apiUrl } from '../lib/api'

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-16 w-16 text-lg',
}

function initialsFromName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase()
  return `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 1)}`.toUpperCase()
}

/**
 * Reusable circular staff avatar displaying the signed profile image when set,
 * falling back cleanly to crisp monogram initials.
 */
export function UserAvatar({
  name,
  avatarUrl,
  size = 'sm',
  ended = false,
  className = '',
}: {
  name: string | null | undefined
  avatarUrl?: string | null
  size?: AvatarSize
  ended?: boolean
  className?: string
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const resolvedUrl = avatarUrl ? apiUrl(avatarUrl) : null
  const showImage = Boolean(resolvedUrl) && failedUrl !== resolvedUrl

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold select-none ${
        SIZE_CLASSES[size]
      } ${
        ended
          ? 'bg-slate-200 text-slate-600 ring-2 ring-rose-300/70'
          : 'bg-[#141519] text-white ring-1 ring-black/10'
      } ${className}`}
    >
      {showImage && resolvedUrl ? (
        <img
          src={resolvedUrl}
          alt={name ? `${name} profile picture` : 'Profile picture'}
          onError={() => setFailedUrl(resolvedUrl)}
          className={`h-full w-full object-cover ${ended ? 'grayscale opacity-75' : ''}`}
        />
      ) : (
        initialsFromName(name)
      )}
    </span>
  )
}
