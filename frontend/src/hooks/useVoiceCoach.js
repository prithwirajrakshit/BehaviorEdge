import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PREFERRED_AUDIO_MIME_TYPES,
  decodeBase64Audio,
  normalizeSavedVoice,
} from './voiceHelpers'

const VOICE_STORAGE_KEY = 'be_coach_voice'

function loadSavedVoice() {
  if (typeof window === 'undefined') return normalizeSavedVoice('')
  return normalizeSavedVoice(window.localStorage?.getItem(VOICE_STORAGE_KEY))
}

/**
 * Manages microphone capture (MediaRecorder + live audio level) and
 * autoplay-safe Web Audio neural voice playback without robotic OS speech fallbacks.
 */
export function useVoiceCoach() {
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [audioLevel, setAudioLevel] = useState(0)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [speakingLabel, setSpeakingLabel] = useState('')
  const [pendingAudio, setPendingAudio] = useState(null)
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

  const playbackCtxRef = useRef(null)
  const sourceNodeRef = useRef(null)
  const audioElementRef = useRef(null)
  const audioUrlRef = useRef(null)
  const playbackGenRef = useRef(0)
  const mountedRef = useRef(true)

  const isVoiceSupported = typeof window !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof MediaRecorder !== 'undefined'

  const cleanupAudioPlayback = useCallback(() => {
    if (sourceNodeRef.current) {
      sourceNodeRef.current.onended = null
      try { sourceNodeRef.current.stop() } catch { /* ignore already stopped node */ }
      try { sourceNodeRef.current.disconnect() } catch { /* ignore disconnect */ }
      sourceNodeRef.current = null
    }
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

  /** Call synchronously inside click handlers so audio stays unlocked across async API calls. */
  const unlockAudio = useCallback(() => {
    if (typeof window === 'undefined') return null
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return null
    try {
      if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
        playbackCtxRef.current = new AudioCtx()
      }
      const ctx = playbackCtxRef.current
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {})
      }
      const silent = ctx.createBuffer(1, 1, 22050)
      const node = ctx.createBufferSource()
      node.buffer = silent
      node.connect(ctx.destination)
      node.start(0)
      return ctx
    } catch {
      return null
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
    playbackGenRef.current += 1
    cleanupAudioPlayback()
    if (mountedRef.current) {
      setIsSpeaking(false)
      setSpeakingLabel('')
      setPendingAudio(null)
    }
  }, [cleanupAudioPlayback])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      playbackGenRef.current += 1
      discardRef.current = true
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop() } catch { /* ignore unmount stop */ }
      }
      cleanupMedia()
      cleanupAudioPlayback()
      if (playbackCtxRef.current) {
        playbackCtxRef.current.close().catch(() => {})
        playbackCtxRef.current = null
      }
    }
  }, [cleanupAudioPlayback, cleanupMedia])

  const startRecording = useCallback(async () => {
    if (!isVoiceSupported || isRecording) return
    setMicError('')
    unlockAudio()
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
  }, [cleanupMedia, isRecording, isVoiceSupported, stopSpeaking, unlockAudio])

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

  const playNeuralAudio = useCallback(async (bytes, mimeType, label, playGen) => {
    const ctx = playbackCtxRef.current || unlockAudio()
    if (ctx) {
      try {
        if (ctx.state === 'suspended') await ctx.resume()
        const rawBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
        const decoded = await ctx.decodeAudioData(rawBuffer)
        if (!mountedRef.current || playbackGenRef.current !== playGen) return true

        const source = ctx.createBufferSource()
        source.buffer = decoded
        source.connect(ctx.destination)
        sourceNodeRef.current = source
        source.onended = () => {
          if (sourceNodeRef.current === source) sourceNodeRef.current = null
          if (mountedRef.current && playbackGenRef.current === playGen) {
            setIsSpeaking(false)
            setSpeakingLabel('')
          }
        }
        setIsSpeaking(true)
        setSpeakingLabel(label)
        source.start(0)
        return true
      } catch {
        cleanupAudioPlayback()
      }
    }

    if (typeof Audio !== 'undefined') {
      try {
        const blob = new Blob([bytes], { type: mimeType || 'audio/wav' })
        const url = URL.createObjectURL(blob)
        const audio = new Audio(url)
        audioUrlRef.current = url
        audioElementRef.current = audio

        audio.onplay = () => {
          if (mountedRef.current && playbackGenRef.current === playGen) {
            setIsSpeaking(true)
            setSpeakingLabel(label)
          }
        }
        audio.onended = () => {
          cleanupAudioPlayback()
          if (mountedRef.current && playbackGenRef.current === playGen) {
            setIsSpeaking(false)
            setSpeakingLabel('')
          }
        }
        audio.onerror = () => {
          cleanupAudioPlayback()
          if (mountedRef.current && playbackGenRef.current === playGen) {
            setIsSpeaking(false)
            setSpeakingLabel('')
            setPendingAudio({ bytes, mimeType, label })
          }
        }

        await audio.play()
        return true
      } catch {
        cleanupAudioPlayback()
      }
    }

    return false
  }, [cleanupAudioPlayback, unlockAudio])

  const speakReply = useCallback(async (audioData = null) => {
    if (!voiceReplyEnabled) return
    stopSpeaking()
    const playGen = playbackGenRef.current

    if (!audioData?.base64) {
      if (mountedRef.current) {
        setMicError('Voice audio is temporarily busy — text response saved above.')
      }
      return
    }

    const bytes = decodeBase64Audio(audioData.base64)
    if (!bytes || bytes.length === 0) return

    const label = 'BehaviorEdge Neural Voice speaking…'
    const played = await playNeuralAudio(bytes, audioData.mimeType || 'audio/wav', label, playGen)
    if (!played && mountedRef.current && playbackGenRef.current === playGen) {
      setPendingAudio({ bytes, mimeType: audioData.mimeType || 'audio/wav', label })
    }
  }, [playNeuralAudio, stopSpeaking, voiceReplyEnabled])

  const playPendingAudio = useCallback(async () => {
    if (!pendingAudio) return
    const { bytes, mimeType, label } = pendingAudio
    unlockAudio()
    stopSpeaking()
    const playGen = playbackGenRef.current
    const played = await playNeuralAudio(bytes, mimeType, label, playGen)
    if (!played && mountedRef.current) {
      setMicError('Browser blocked audio playback. Check your device audio settings.')
    }
  }, [pendingAudio, playNeuralAudio, stopSpeaking, unlockAudio])

  const toggleVoiceReply = useCallback(() => {
    setVoiceReplyEnabled((prev) => {
      const next = !prev
      if (!next) stopSpeaking()
      return next
    })
  }, [stopSpeaking])

  const selectVoice = useCallback((nextVoice) => {
    const valid = normalizeSavedVoice(nextVoice)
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
    speakingLabel,
    pendingAudio,
    voiceReplyEnabled,
    voiceName,
    micError,
    setMicError,
    unlockAudio,
    startRecording,
    stopRecording,
    cancelRecording,
    speakReply,
    playPendingAudio,
    stopSpeaking,
    toggleVoiceReply,
    selectVoice,
  }
}
