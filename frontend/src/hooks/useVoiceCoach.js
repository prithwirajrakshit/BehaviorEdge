import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PREFERRED_AUDIO_MIME_TYPES,
  cleanTextForSpeech,
  pickPreferredVoice,
} from './voiceHelpers'

/**
 * Manages microphone capture (MediaRecorder + live audio level) and
 * SpeechSynthesis voice playback for the AI Behavioral Coach.
 */
export function useVoiceCoach() {
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [audioLevel, setAudioLevel] = useState(0)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true)
  const [micError, setMicError] = useState('')

  const mediaRecorderRef = useRef(null)
  const streamRef = useRef(null)
  const audioContextRef = useRef(null)
  const rafRef = useRef(null)
  const timerRef = useRef(null)
  const chunksRef = useRef([])
  const discardRef = useRef(false)
  const resolveStopRef = useRef(null)
  const mountedRef = useRef(true)

  const isVoiceSupported = typeof window !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof MediaRecorder !== 'undefined'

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
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    if (mountedRef.current) setIsSpeaking(false)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      discardRef.current = true
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop() } catch { /* ignore unmount stop */ }
      }
      cleanupMedia()
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
    }
  }, [cleanupMedia])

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

      // Live RMS audio metering for Jarvis orb animation (non-fatal if blocked)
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

  const speakReply = useCallback((text) => {
    if (!voiceReplyEnabled || typeof window === 'undefined' || !window.speechSynthesis) return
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
  }, [voiceReplyEnabled])

  const toggleVoiceReply = useCallback(() => {
    setVoiceReplyEnabled((prev) => {
      const next = !prev
      if (!next) stopSpeaking()
      return next
    })
  }, [stopSpeaking])

  return {
    isVoiceSupported,
    isRecording,
    recordingSeconds,
    audioLevel,
    isSpeaking,
    voiceReplyEnabled,
    micError,
    setMicError,
    startRecording,
    stopRecording,
    cancelRecording,
    speakReply,
    stopSpeaking,
    toggleVoiceReply,
  }
}
