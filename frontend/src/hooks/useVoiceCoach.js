import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_COACH_VOICE,
  JARVIS_VOICES,
  PREFERRED_AUDIO_MIME_TYPES,
  cleanTextForSpeech,
  decodeBase64Audio,
  pickPreferredVoice,
} from './voiceHelpers'

const VOICE_STORAGE_KEY = 'be_coach_voice'

function loadSavedVoice() {
  if (typeof window === 'undefined') return DEFAULT_COACH_VOICE
  const saved = window.localStorage?.getItem(VOICE_STORAGE_KEY)
  return JARVIS_VOICES.some((v) => v.id === saved) ? saved : DEFAULT_COACH_VOICE
}

/**
 * Manages microphone capture (MediaRecorder + live audio level),
 * neural WAV playback, and SpeechSynthesis browser fallback.
 */
export function useVoiceCoach() {
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [audioLevel, setAudioLevel] = useState(0)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true)
  const [voiceName, setVoiceName] = useState(loadSavedVoice)
  const [micError, setMicError] = useState('')

  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const audioContextRef = useRef(null)
  const rafRef = useRef(null)
  const timerRef = useRef(null)
  const chunksRef = useRef([])
  const discardRef = useRef(false)
  const resolveStopRef = useRef(null)
  const audioElementRef = useRef(null)
  const audioUrlRef = useRef(null)
  const mountedRef = useRef(true)

  const isVoiceSupported = typeof window !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof MediaRecorder !== 'undefined'

  const cleanupAudioPlayback = useCallback(() => {
    if (audioElementRef.current) {
      audioElementRef.current.onplay = null
      audioElementRef.current.onended = null
      audioElementRef.current.onerror = null
      try { audioElementRef.current.pause() } catch { /* ignore pause failure */ }
      audioElementRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
  }, [])

  const cleanupMedia = useCallback(() => {
    clearInterval(timerRef.current)
    timerRef.current = null

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {})
      audioContextRef.current = null
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    mediaRecorderRef.current = null
    if (mountedRef.current) {
      setIsRecording(false)
      setRecordingSeconds(0)
      setAudioLevel(0)
    }
  }, [])

  const stopSpeaking = useCallback(() => {
    cleanupAudioPlayback()
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    if (mountedRef.current) setIsSpeaking(false)
  }, [cleanupAudioPlayback])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      discardRef.current = true
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop() } catch { /* ignore unmount stop */ }
      }
      cleanupMedia()
      cleanupAudioPlayback()
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
    }
  }, [cleanupAudioPlayback, cleanupMedia])

  const startRecording = useCallback(async () => {
    if (!isVoiceSupported || isRecording) return
    setMicError('')
    stopSpeaking()

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream

      const supportedMime = PREFERRED_AUDIO_MIME_TYPES.find(
        (type) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type),
      )
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream)

      chunksRef.current = []
      discardRef.current = false
      mediaRecorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
      }

      recorder.onstop = () => {
        const shouldDiscard = discardRef.current
        const mimeType = recorder.mimeType || supportedMime || 'audio/webm'
        const chunks = chunksRef.current
        const resolveStop = resolveStopRef.current
        resolveStopRef.current = null
        chunksRef.current = []
        cleanupMedia()

        if (shouldDiscard || chunks.length === 0) {
          resolveStop?.(null)
          return
        }
        resolveStop?.(new Blob(chunks, { type: mimeType }))
      }

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (AudioCtx) {
          const audioCtx = new AudioCtx()
          audioContextRef.current = audioCtx
          const source = audioCtx.createMediaStreamSource(stream)
          const analyser = audioCtx.createAnalyser()
          analyser.fftSize = 256
          source.connect(analyser)
          const samples = new Uint8Array(analyser.frequencyBinCount)

          const sampleLevel = () => {
            if (!mountedRef.current || !audioContextRef.current) return
            analyser.getByteTimeDomainData(samples)
            let sum = 0
            for (let i = 0; i < samples.length; i += 1) {
              const normalized = (samples[i] - 128) / 128
              sum += normalized * normalized
            }
            const rms = Math.sqrt(sum / samples.length)
            setAudioLevel((prev) => prev * 0.6 + Math.min(1, rms * 4.5) * 0.4)
            rafRef.current = requestAnimationFrame(sampleLevel)
          }
          rafRef.current = requestAnimationFrame(sampleLevel)
        }
      } catch {
        // Level metering is purely visual; continue recording without it.
      }

      recorder.start()
      setIsRecording(true)
      setRecordingSeconds(0)
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1)
      }, 1000)
    } catch (err) {
      cleanupMedia()
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setMicError('Microphone permission denied. Enable mic access in browser settings.')
      } else {
        setMicError('Could not access microphone. Check your audio input device.')
      }
    }
  }, [cleanupMedia, isRecording, isVoiceSupported, stopSpeaking])

  const stopRecording = useCallback(() => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current
      if (!recorder || recorder.state === 'inactive') {
        cleanupMedia()
        resolve(null)
        return
      }
      discardRef.current = false
      resolveStopRef.current = resolve
      recorder.stop()
    })
  }, [cleanupMedia])

  const cancelRecording = useCallback(() => {
    discardRef.current = true
    const recorder = mediaRecorderRef.current
    if (!recorder || recorder.state === 'inactive') {
      cleanupMedia()
      return
    }
    recorder.stop()
  }, [cleanupMedia])

  const speakWithBrowserTTS = useCallback((text) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return
    const clean = cleanTextForSpeech(text)
    if (!clean) return

    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(clean)
    const preferredVoice = pickPreferredVoice(window.speechSynthesis.getVoices())
    if (preferredVoice) utterance.voice = preferredVoice
    utterance.rate = 1.02
    utterance.pitch = 0.96

    utterance.onstart = () => {
      if (mountedRef.current) setIsSpeaking(true)
    }
    utterance.onend = () => {
      if (mountedRef.current) setIsSpeaking(false)
    }
    utterance.onerror = () => {
      if (mountedRef.current) setIsSpeaking(false)
    }

    window.speechSynthesis.speak(utterance)
  }, [])

  const speakReply = useCallback((text, audioData = null) => {
    if (!voiceReplyEnabled) return
    stopSpeaking()

    if (audioData?.base64 && typeof Audio !== 'undefined') {
      try {
        const bytes = decodeBase64Audio(audioData.base64)
        if (bytes && bytes.length > 0) {
          const blob = new Blob([bytes], { type: audioData.mimeType || 'audio/wav' })
          const url = URL.createObjectURL(blob)
          const audio = new Audio(url)
          audioUrlRef.current = url
          audioElementRef.current = audio

          audio.onplay = () => {
            if (mountedRef.current) setIsSpeaking(true)
          }
          audio.onended = () => {
            cleanupAudioPlayback()
            if (mountedRef.current) setIsSpeaking(false)
          }
          audio.onerror = () => {
            cleanupAudioPlayback()
            if (mountedRef.current) setIsSpeaking(false)
            speakWithBrowserTTS(text)
          }

          audio.play().catch(() => {
            cleanupAudioPlayback()
            if (mountedRef.current) setIsSpeaking(false)
            speakWithBrowserTTS(text)
          })
          return
        }
      } catch {
        cleanupAudioPlayback()
      }
    }

    speakWithBrowserTTS(text)
  }, [cleanupAudioPlayback, speakWithBrowserTTS, stopSpeaking, voiceReplyEnabled])

  const toggleVoiceReply = useCallback(() => {
    setVoiceReplyEnabled((prev) => {
      const next = !prev
      if (!next) stopSpeaking()
      return next
    })
  }, [stopSpeaking])

  const selectVoice = useCallback((nextVoice) => {
    const valid = JARVIS_VOICES.some((v) => v.id === nextVoice) ? nextVoice : DEFAULT_COACH_VOICE
    setVoiceName(valid)
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem(VOICE_STORAGE_KEY, valid)
    }
  }, [])

  return {
    isVoiceSupported,
    isRecording,
    recordingSeconds,
    audioLevel,
    isSpeaking,
    voiceReplyEnabled,
    voiceName,
    micError,
    setMicError,
    startRecording,
    stopRecording,
    cancelRecording,
    speakReply,
    stopSpeaking,
    toggleVoiceReply,
    selectVoice,
  }
}
