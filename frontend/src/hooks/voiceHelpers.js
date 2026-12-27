export const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

export const DEFAULT_COACH_VOICE = 'jarvis'

export const JARVIS_VOICES = [
  { id: 'jarvis', label: 'Jarvis · British (Ryan)' },
  { id: 'us_andrew', label: 'Andrew · Natural US' },
  { id: 'in_prabhat', label: 'Prabhat · Indian Male' },
  { id: 'in_neerja', label: 'Neerja · Indian Female' },
  { id: 'us_ava', label: 'Ava · Natural US' },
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

/** Decode base64 audio payload into bytes for Blob URL playback. */
export function decodeBase64Audio(base64) {
  if (!base64 || typeof base64 !== 'string') return null
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

/** Strip markdown tokens so speech synthesis reads responses naturally. */
export function cleanTextForSpeech(text) {
  if (!text) return ''
  return String(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~#>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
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

/** Prefer a calm natural English voice when available in the browser. */
export function pickPreferredVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null
  const naturalEnglish = voices.find(
    (v) => /^en[-_](GB|US|AU)/i.test(v?.lang || '')
      && /(Natural|Google|Daniel|Ryan|Libby|Aria|Guy|Online)/i.test(v?.name || ''),
  )
  if (naturalEnglish) return naturalEnglish
  return voices.find((v) => /^en/i.test(v?.lang || '')) || voices[0] || null
}
