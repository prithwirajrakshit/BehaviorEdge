export const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

export const DEFAULT_COACH_VOICE = 'jarvis'

export const JARVIS_VOICES = [
  { id: 'jarvis', label: 'Jarvis · British' },
  { id: 'in_prabhat', label: 'Charon · Indian Male' },
  { id: 'in_neerja', label: 'Kore · Indian Female' },
  { id: 'us_andrew', label: 'Fenrir · Natural US' },
  { id: 'us_ava', label: 'Puck · Sharp US' },
]

export function normalizeSavedVoice(saved) {
  const legacyMap = {
    Charon: 'jarvis',
    Fenrir: 'us_andrew',
    Kore: 'in_neerja',
    Puck: 'us_ava',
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
