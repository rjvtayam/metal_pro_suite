/**
 * Shared rules for the project display picture (cover photo).
 *
 * The picture is picked in the Create Project form (or replaced from the
 * Overview tab), uploaded immediately through POST /api/v1/media, and the
 * returned media_id is stored on the project — MediaThumb resolves it to a
 * signed URL wherever it is displayed.
 */
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024
export const PHOTO_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'

/** Returns an error message when the picked file cannot be a cover photo. */
export function photoFileError(file: File): string | null {
  if (!file.type.startsWith('image/')) {
    return 'Choose an image file (JPG, PNG, WEBP, or GIF).'
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return 'Image exceeds the 20 MB limit.'
  }
  return null
}
