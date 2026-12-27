import { useState, useEffect, useRef } from 'react'
import { sendMessage, sendVoiceMessage, getChatHistory, clearChatHistory } from '../api/client'
import { Send, Trash2, Brain, Mic, Square, Volume2, VolumeX, X, Play } from 'lucide-react'
import { Skeleton } from '../components/ui/Skeleton'
import { useVoiceCoach } from '../hooks/useVoiceCoach'
import { JARVIS_VOICES, formatRecordingTime, getAudioFileExtension, parseMessageSegments } from '../hooks/voiceHelpers'

const QUICK_PROMPTS = [
  "What patterns do you see in my trades?",
  "Am I showing signs of revenge trading?",
  "How is my emotional volatility trending?",
  "What should I focus on improving?",
]

export default function AICoach() {
  const [messages, setMessages] = useState([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [voiceProcessing, setVoiceProcessing] = useState(false)
  const bottomRef = useRef(null)

  const {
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
  } = useVoiceCoach()

  useEffect(() => {
    let cancelled = false
    getChatHistory()
      .then((r) => {
        if (!cancelled) setMessages(r.data || [])
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHistoryLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, loading])

  const send = async (text) => {
    const msg = text || input.trim()
    if (!msg || loading) return
    setInput(''); setLoading(true)
    setMessages(prev => [...prev, { role: 'user', content: msg, id: Date.now() }])
    try {
      const res = await sendMessage({ role: 'user', content: msg })
      setMessages(prev => [...prev, res.data])
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: 'AI Coach unavailable. Check your API key configuration.', id: Date.now() }])
    }
    setLoading(false)
  }

  const sendVoiceTurn = async () => {
    if (loading) return
    unlockAudio()
    const audioBlob = await stopRecording()
    if (!audioBlob || audioBlob.size < 100) {
      setMicError('Recording was too short. Hold a brief pause before tapping send.')
      return
    }

    setMicError('')
    setVoiceProcessing(true)
    setLoading(true)
    const tempId = Date.now()
    setMessages((prev) => [...prev, { role: 'user', content: 'Listening to voice note…', id: tempId }])

    try {
      const ext = getAudioFileExtension(audioBlob.type)
      const formData = new FormData()
      formData.append('audio', audioBlob, `voice.${ext}`)
      formData.append('voice_name', voiceName)
      formData.append('voice_enabled', String(voiceReplyEnabled))
      const res = await sendVoiceMessage(formData)
      const {
        user_message: userMsg,
        assistant_message: assistantMsg,
        audio_base64: audioBase64,
        audio_mime_type: audioMimeType,
        audio_source: audioSource,
      } = res.data
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        userMsg,
        assistantMsg,
      ])
      speakReply({
        base64: audioBase64,
        mimeType: audioMimeType,
        source: audioSource,
      })
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      const detail = err?.response?.data?.detail || 'Voice coaching request failed. Check your connection or API key.'
      setMicError(detail)
    } finally {
      setLoading(false)
      setVoiceProcessing(false)
    }
  }

  const clear = async () => {
    stopSpeaking()
    await clearChatHistory()
    setMessages([])
  }

  return (
    <div style={{ maxWidth: '100%', display: 'flex', flexDirection: 'column', height: 'calc(100vh - 80px)' }}>

      {/* Header */}
      <div className="animate-fade-up" style={{ marginBottom: 20, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div>
          <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 500, fontSize: '2.2rem', color: 'var(--text-primary)', letterSpacing: '0.02em', margin: 0 }}>
            AI Behavioral Coach
          </h2>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {voiceReplyEnabled && (
            <select
              aria-label="Coach voice persona"
              value={voiceName}
              onChange={(e) => selectVoice(e.target.value)}
              style={{
                padding: '7px 10px', borderRadius: 8,
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                fontFamily: 'JetBrains Mono', fontSize: '0.7rem',
                cursor: 'pointer', outline: 'none',
              }}
            >
              {JARVIS_VOICES.map((v) => (
                <option key={v.id} value={v.id} style={{ background: '#0e0b18', color: '#f0ecff' }}>
                  {v.label}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={toggleVoiceReply}
            title={voiceReplyEnabled ? 'Mute spoken replies' : 'Enable spoken replies'}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 8,
              background: voiceReplyEnabled ? 'var(--accent-dim)' : 'transparent',
              border: `1px solid ${voiceReplyEnabled ? 'rgba(124,58,237,0.35)' : 'var(--border)'}`,
              cursor: 'pointer',
              fontFamily: 'JetBrains Mono', fontSize: '0.7rem',
              color: voiceReplyEnabled ? 'var(--accent-light)' : 'var(--text-secondary)',
              transition: 'all 0.15s',
            }}
          >
            {voiceReplyEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
            {voiceReplyEnabled ? 'Voice On' : 'Voice Off'}
          </button>

          <button onClick={clear} style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8,
            background: 'transparent', border: '1px solid var(--border)', cursor: 'pointer',
            fontFamily: 'JetBrains Mono', fontSize: '0.7rem', color: 'var(--text-secondary)',
            transition: 'all 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(244,63,94,0.3)'; e.currentTarget.style.color = 'var(--red)'; e.currentTarget.style.background = 'var(--red-glow)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.background = 'transparent' }}
          >
            <Trash2 size={12} /> Clear History
          </button>
        </div>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', paddingRight: 4, marginBottom: 12 }}>
        {historyLoading && messages.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '8px 0' }} aria-label="Loading conversation">
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <Skeleton style={{ width: 28, height: 28, borderRadius: 7, flexShrink: 0 }} />
              <Skeleton style={{ width: '58%', height: 64, borderRadius: '4px 14px 14px 14px' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Skeleton style={{ width: '36%', height: 42, borderRadius: '14px 4px 14px 14px' }} />
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <Skeleton style={{ width: 28, height: 28, borderRadius: 7, flexShrink: 0 }} />
              <Skeleton style={{ width: '68%', height: 84, borderRadius: '4px 14px 14px 14px' }} />
            </div>
          </div>
        )}
        {!historyLoading && messages.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12 }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--accent-dim)', border: '1px solid rgba(124,58,237,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Brain size={24} color="var(--accent)" />
            </div>
            <div style={{ fontFamily: 'Inter', fontSize: '1rem', color: 'var(--text-primary)', fontWeight: 500 }}>Your behavioral coach is ready</div>
            <div className="label">Ask about your trading psychology, patterns, or biases</div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={msg.id || i} className="animate-fade-up" style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
            {msg.role === 'assistant' && (
              <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--accent-dim)', border: '1px solid rgba(124,58,237,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 8, flexShrink: 0, marginTop: 4 }}>
                <Brain size={13} color="var(--accent)" />
              </div>
            )}
            <div style={{
              maxWidth: '78%', padding: '12px 16px', borderRadius: 14,
              fontFamily: 'Inter', fontSize: '0.875rem', lineHeight: 1.6,
              ...(msg.role === 'user' ? {
                background: 'linear-gradient(135deg, #6d28d9, #7c3aed)',
                color: 'white', borderBottomRightRadius: 4,
                boxShadow: '0 4px 16px rgba(124,58,237,0.2)',
              } : {
                background: 'var(--bg-elevated)', border: '1px solid var(--border)',
                color: 'var(--text-primary)', borderBottomLeftRadius: 4,
                borderLeft: '2px solid var(--accent)',
              })
            }}>
              {msg.role === 'assistant' && (
                <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.6rem', color: 'var(--accent)', marginBottom: 6, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                  BehaviorEdge AI
                </div>
              )}
              {parseMessageSegments(msg.content).map((seg, idx) => (
                seg.bold
                  ? <strong key={idx} style={{ fontWeight: 600, color: '#ffffff' }}>{seg.text}</strong>
                  : <span key={idx}>{seg.text}</span>
              ))}
            </div>
          </div>
        ))}

        {loading && (
          <div style={{ display: 'flex', marginBottom: 12 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--accent-dim)', border: '1px solid rgba(124,58,237,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 8, flexShrink: 0 }}>
              <Brain size={13} color="var(--accent)" />
            </div>
            <div style={{ padding: '14px 18px', background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 14, borderBottomLeftRadius: 4, borderLeft: '2px solid var(--accent)' }}>
              <div style={{ display: 'flex', gap: 4 }}>
                {[0, 1, 2].map(i => (
                  <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)', animation: `bounce 1.2s ${i * 0.2}s ease-in-out infinite` }} />
                ))}
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick Prompts */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {QUICK_PROMPTS.map((qp, i) => (
          <button key={i} onClick={() => send(qp)} style={{
            padding: '6px 12px', borderRadius: 20, cursor: 'pointer',
            fontFamily: 'JetBrains Mono', fontSize: '0.65rem', letterSpacing: '0.02em',
            background: 'var(--bg-card)', border: '1px solid var(--border)',
            color: 'var(--text-secondary)', transition: 'all 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(124,58,237,0.3)'; e.currentTarget.style.color = 'var(--accent)'; e.currentTarget.style.background = 'var(--accent-dim)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.background = 'var(--bg-card)' }}
          >
            {qp}
          </button>
        ))}
      </div>

      {/* Voice Status / Error Strip */}
      {isSpeaking && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 14px', borderRadius: 10, marginBottom: 10,
          background: 'var(--accent-dim)', border: '1px solid rgba(124,58,237,0.3)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 14 }}>
              {[0, 1, 2, 3].map((bar) => (
                <div key={bar} style={{
                  width: 3, borderRadius: 2, background: 'var(--accent-light)',
                  animation: `jarvisBar 0.8s ${bar * 0.15}s ease-in-out infinite`,
                }} />
              ))}
            </div>
            <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.7rem', color: 'var(--accent-light)' }}>
              {speakingLabel || 'BehaviorEdge AI speaking…'}
            </span>
          </div>
          <button onClick={stopSpeaking} style={{
            display: 'flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 6,
            background: 'rgba(124,58,237,0.18)', border: '1px solid rgba(124,58,237,0.35)',
            color: 'var(--text-primary)', cursor: 'pointer', fontFamily: 'JetBrains Mono', fontSize: '0.65rem',
          }}>
            <Square size={10} fill="currentColor" /> Stop
          </button>
        </div>
      )}

      {pendingAudio && !isSpeaking && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 14px', borderRadius: 10, marginBottom: 10,
          background: 'var(--accent-dim)', border: '1px solid rgba(124,58,237,0.35)',
        }}>
          <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.7rem', color: 'var(--text-primary)' }}>
            Neural voice reply ready
          </span>
          <button onClick={playPendingAudio} style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 6,
            background: 'linear-gradient(135deg, #6d28d9, #7c3aed)', border: 'none',
            color: '#fff', cursor: 'pointer', fontFamily: 'JetBrains Mono', fontSize: '0.68rem',
          }}>
            <Play size={11} fill="currentColor" /> Play Reply
          </button>
        </div>
      )}

      {micError && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 14px', borderRadius: 10, marginBottom: 10,
          background: 'var(--red-glow)', border: '1px solid rgba(244,63,94,0.28)',
          fontFamily: 'JetBrains Mono', fontSize: '0.7rem', color: 'var(--red)',
        }}>
          <span>{micError}</span>
          <button onClick={() => setMicError('')} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', padding: 2, display: 'flex' }}>
            <X size={13} />
          </button>
        </div>
      )}

      {/* Input / Live Voice HUD */}
      {isRecording ? (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14,
          padding: '10px 14px', borderRadius: 14,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-bright)',
          boxShadow: `0 0 ${16 + Math.round(audioLevel * 22)}px rgba(124,58,237,${(0.18 + audioLevel * 0.25).toFixed(2)})`,
          transition: 'box-shadow 0.08s ease-out',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Jarvis Orb */}
            <div style={{
              width: 34, height: 34, borderRadius: '50%',
              background: 'linear-gradient(135deg, #6d28d9, #a855f7)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transform: `scale(${(1 + audioLevel * 0.35).toFixed(2)})`,
              transition: 'transform 0.07s ease-out',
              boxShadow: `0 0 ${10 + Math.round(audioLevel * 18)}px rgba(167,139,250,0.65)`,
            }}>
              <Mic size={15} color="#fff" />
            </div>
            <div>
              <div style={{ fontFamily: 'Inter', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Listening…
              </div>
              <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.66rem', color: 'var(--accent-light)' }}>
                {formatRecordingTime(recordingSeconds)} · Tap send when finished
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={cancelRecording} title="Cancel recording" style={{
              display: 'flex', alignItems: 'center', gap: 5, padding: '10px 12px', borderRadius: 10,
              background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-secondary)',
              cursor: 'pointer', fontFamily: 'JetBrains Mono', fontSize: '0.7rem',
            }}>
              <X size={14} /> Cancel
            </button>
            <button onClick={sendVoiceTurn} className="btn-primary" style={{
              padding: '10px 18px', display: 'flex', alignItems: 'center', gap: 8, borderRadius: 10,
            }}>
              <Send size={14} /> Send
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 10 }}>
          <input value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
            placeholder={voiceProcessing ? 'Analyzing your voice message…' : 'Ask your behavioral coach or tap the mic…'}
            disabled={loading}
            className="input-field" style={{ flex: 1 }} />
          <button
            onClick={startRecording}
            disabled={loading || !isVoiceSupported}
            title={isVoiceSupported ? 'Talk to BehaviorEdge AI' : 'Voice recording is not supported in this browser'}
            style={{
              padding: '12px 15px', borderRadius: 12,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-bright)',
              color: loading || !isVoiceSupported ? 'var(--text-muted)' : 'var(--accent-light)',
              cursor: loading || !isVoiceSupported ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all 0.15s',
            }}
            onMouseEnter={e => {
              if (!loading && isVoiceSupported) {
                e.currentTarget.style.background = 'var(--accent-dim)'
                e.currentTarget.style.borderColor = 'var(--accent)'
              }
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'var(--bg-elevated)'
              e.currentTarget.style.borderColor = 'var(--border-bright)'
            }}
          >
            <Mic size={16} />
          </button>
          <button onClick={() => send()} disabled={loading || !input.trim()}
            className="btn-primary" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Send size={14} />
          </button>
        </div>
      )}

      <style>{`
        @keyframes bounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-4px)} }
        @keyframes jarvisBar {
          0%, 100% { height: 4px; opacity: 0.6; }
          50% { height: 14px; opacity: 1; }
        }
      `}</style>
    </div>
  )
}
