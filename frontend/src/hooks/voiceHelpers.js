export const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

export const DEFAULT_COACH_VOICE = 'male'

export const JARVIS_VOICES = [
  { id: 'male', label: 'Voice · Male' },
  { id: 'female', label: 'Voice · Female' },
]

export function normalizeSavedVoice(saved) {
  const legacyMap = {
    jarvis: 'male',
    us_andrew: 'male',
    in_prabhat: 'male',
    Charon: 'male',
    Fenrir: 'male',
    in_neerja: 'female',
    us_ava: 'female',
    Kore: 'female',
    Puck: 'female',
  }
  const mapped = legacyMap[saved] || saved
  return JARVIS_VOICES.some((v) => v.id === mapped) ? mapped : DEFAULT_COACH_VOICE
}

/** Decode base64 audio payload into bytes for Web Audio / Blob URL playback. */
export function decodeBase64Audio(base64) {
  if (!base64 || typeof base64 !== 'string') return null
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/** Format recording elapsed seconds as M:SS. */
export function formatRecordingTime(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

/** Derive a matching filename extension from a MediaRecorder MIME type. */
export function getAudioFileExtension(mimeType) {
  const normalized = (mimeType || '').split(';')[0].trim().toLowerCase()
  if (normalized === 'audio/mp4') return 'mp4'
  if (normalized === 'audio/ogg') return 'ogg'
  if (normalized === 'audio/wav' || normalized === 'audio/x-wav') return 'wav'
  if (normalized === 'audio/mpeg' || normalized === 'audio/mp3') return 'mp3'
  if (normalized === 'audio/aac') return 'aac'
  return 'webm'
}

/** Split text on **bold** spans so chat bubbles render bold styling instead of raw asterisks. */
export function parseMessageSegments(text) {
  const input = String(text || '')
  const segments = []
  const pattern = /\*\*([^*]+)\*\*/g
  let lastIndex = 0
  let match = pattern.exec(input)

  while (match) {
    if (match.index > lastIndex) {
      segments.push({ text: input.slice(lastIndex, match.index), bold: false })
    }
    segments.push({ text: match[1], bold: true })
    lastIndex = pattern.lastIndex
    match = pattern.exec(input)
  }

  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex), bold: false })
  }
  return segments.length > 0 ? segments : [{ text: input, bold: false }]
}
