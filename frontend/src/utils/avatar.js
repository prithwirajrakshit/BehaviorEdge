const RENDERABLE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif|avif|bmp)(?:;base64)?,/i
const MAX_AVATAR_DIMENSION = 320

/**
 * Resolve an avatar_url into a browser-renderable src.
 * Ignores retired `/avatars/...` paths and unrenderable data MIME types (e.g. HEIC)
 * so the UI displays initials cleanly instead of a broken image icon.
 */
export function resolveAvatarSrc(avatarUrl, apiBase = '') {
  if (!avatarUrl || typeof avatarUrl !== 'string') return null
  const trimmed = avatarUrl.trim()
  if (!trimmed) return null

  if (trimmed.startsWith('data:')) {
    return RENDERABLE_DATA_IMAGE_RE.test(trimmed) ? trimmed : null
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }

  if (trimmed.startsWith('/avatars/')) {
    return null
  }

  return apiBase ? `${apiBase}${trimmed}` : trimmed
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Unsupported image format. Please choose a JPG, PNG, or WebP photo.'))
    }
    img.src = objectUrl
  })
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality)
  })
}

/**
 * Resize and convert user-selected photos client-side (max 320px WebP/JPEG)
 * so large mobile camera uploads save reliably and load fast.
 */
export async function prepareAvatarFile(file) {
  if (!file) throw new Error('No file selected.')

  if (file.type === 'image/gif' && file.size <= 512 * 1024) {
    return file
  }

  const img = await loadImageFromFile(file)
  const width = img.naturalWidth || img.width
  const height = img.naturalHeight || img.height
  if (!width || !height) {
    throw new Error('Could not read image dimensions.')
  }

  const scale = Math.min(1, MAX_AVATAR_DIMENSION / Math.max(width, height))
  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Unable to process image in this browser.')
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight)

  for (const [mimeType, ext, quality] of [
    ['image/webp', 'webp', 0.85],
    ['image/jpeg', 'jpg', 0.86],
  ]) {
    const blob = await canvasToBlob(canvas, mimeType, quality)
    if (blob && blob.size > 0) {
      const actualType = blob.type || mimeType
      const actualExt = actualType.includes('png') ? 'png' : actualType.includes('jpeg') ? 'jpg' : ext
      return new File([blob], `avatar.${actualExt}`, { type: actualType })
    }
  }

  throw new Error('Unable to encode image for upload.')
}
