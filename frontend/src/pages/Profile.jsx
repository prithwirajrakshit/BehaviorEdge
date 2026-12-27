import { useState, useEffect, useRef } from 'react'
import {
  getProfile, saveProfile,
  getMe, updateMe, changePassword, uploadAvatar, deleteAvatar,
  API_BASE
} from '../api/client'
import {
  Save, DollarSign, Percent, TrendingUp, CheckCircle,
  Camera, User, Mail, MapPin, Globe, Twitter,
  Lock, Eye, EyeOff, AlertCircle, BarChart2
} from 'lucide-react'
import { GlowCard } from '../components/GlowCard'
import { ProfileSkeleton } from '../components/ui/Skeleton'
import { resolveAvatarSrc, prepareAvatarFile } from '../utils/avatar'
import { useAuth } from '../context/useAuth'

const STYLES = ['Scalping', 'Day Trading', 'Swing Trading', 'Position Trading']
const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Professional']
const TABS = ['Identity', 'Risk Settings', 'Security']

export default function Profile() {
  const { user, changeAccountPassword } = useAuth()
  const [activeTab, setActiveTab] = useState('Identity')
  const [loading, setLoading] = useState(true)

  // Identity state
  const [me, setMe] = useState(null)
  const [identity, setIdentity] = useState({ username: '', full_name: '', bio: '', location: '', website: '', twitter: '', experience_level: 'Intermediate', email: '' })
  const [identitySaving, setIdentitySaving] = useState(false)
  const [identitySaved, setIdentitySaved] = useState(false)
  const [identityError, setIdentityError] = useState('')
  const [avatarError, setAvatarError] = useState('')
  const [failedAvatarSrc, setFailedAvatarSrc] = useState(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const avatarRef = useRef(null)

  // Risk state
  const [form, setForm] = useState({ capital: 10000, risk_percent: 1.0, daily_max_loss: 300, trading_style: 'Day Trading' })
  const [riskSaving, setRiskSaving] = useState(false)
  const [riskSaved, setRiskSaved] = useState(false)
  const [riskError, setRiskError] = useState('')



  // Password state
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' })
  const [showPw, setShowPw] = useState({ current: false, new: false, confirm: false })
  const [pwSaving, setPwSaving] = useState(false)
  const [pwResult, setPwResult] = useState(null)

  const username = me?.username || localStorage.getItem('username') || 'Trader'
  const plannedRisk = (form.capital * form.risk_percent / 100).toFixed(2)

  useEffect(() => {
    Promise.all([getProfile(), getMe()]).then(([p, m]) => {
      setForm(p.data)
      if (p.data && p.data.capital) {
        localStorage.setItem('profile_capital', p.data.capital.toString())
        if (p.data.risk_percent) {
          localStorage.setItem('profile_planned_risk', (p.data.capital * p.data.risk_percent / 100).toString())
        }
      }
      setMe(m.data)
      if (m.data?.username) {
        localStorage.setItem('username', m.data.username)
      }
      setIdentity({
        username: m.data.username || '',
        full_name: m.data.full_name || '',
        bio: m.data.bio || '',
        location: m.data.location || '',
        website: m.data.website || '',
        twitter: m.data.twitter || '',
        experience_level: m.data.experience_level || 'Intermediate',
        email: m.data.email || '',
      })
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  // ── Identity ──
  const saveIdentity = async () => {
    setIdentityError(''); setIdentitySaving(true); setIdentitySaved(false)
    try {
      const res = await updateMe(identity)
      setMe(res.data)
      if (res.data?.username) {
        localStorage.setItem('username', res.data.username)
      }
      window.dispatchEvent(new CustomEvent('profile-updated', { detail: res.data }))
      setIdentitySaved(true)
      setTimeout(() => setIdentitySaved(false), 3000)
    } catch (e) { setIdentityError(e.response?.data?.detail || 'Failed to save') }
    setIdentitySaving(false)
  }

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarError('')
    setAvatarUploading(true)
    try {
      const processedFile = await prepareAvatarFile(file)
      const fd = new FormData()
      fd.append('file', processedFile)
      const res = await uploadAvatar(fd)
      setFailedAvatarSrc(null)
      setMe(res.data)
      window.dispatchEvent(new CustomEvent('profile-updated', { detail: res.data }))
    } catch (err) {
      setAvatarError(err.response?.data?.detail || err.message || 'Avatar upload failed')
    } finally {
      e.target.value = ''
      setAvatarUploading(false)
    }
  }

  const handleDeleteAvatar = async () => {
    setAvatarError('')
    try {
      const res = await deleteAvatar()
      setFailedAvatarSrc(null)
      setMe(res.data)
      window.dispatchEvent(new CustomEvent('profile-updated', { detail: res.data }))
    } catch (err) {
      setAvatarError(err.response?.data?.detail || 'Failed to remove photo')
    }
  }

  // ── Risk ──
  const handleRisk = (e) => setForm({ ...form, [e.target.name]: e.target.type === 'number' ? parseFloat(e.target.value) : e.target.value })

  const saveRisk = async () => {
    setRiskError(''); setRiskSaving(true); setRiskSaved(false)
    try {
      await saveProfile(form)
      if (form && form.capital) {
        localStorage.setItem('profile_capital', form.capital.toString())
        if (form.risk_percent) {
          localStorage.setItem('profile_planned_risk', (form.capital * form.risk_percent / 100).toString())
        }
      }
      setRiskSaved(true)
      setTimeout(() => setRiskSaved(false), 3000)
    } catch (e) { setRiskError(e.response?.data?.detail || 'Failed to save') }
    setRiskSaving(false)
  }

  const providers = user?.app_metadata?.providers || []
  const requiresCurrentPassword = !user || providers.length === 0 || providers.includes('email')

  // ── Password ──
  const handlePwChange = async () => {
    if (pw.new_password !== pw.confirm) { setPwResult({ ok: false, msg: 'New passwords do not match' }); return }
    if (pw.new_password.length < 6) { setPwResult({ ok: false, msg: 'Password must be at least 6 characters' }); return }
    setPwSaving(true); setPwResult(null)
    try {
      if (user) {
        await changeAccountPassword(pw.current_password, pw.new_password)
      } else {
        await changePassword({ current_password: pw.current_password, new_password: pw.new_password })
      }
      setPwResult({ ok: true, msg: 'Password changed successfully' })
      setPw({ current_password: '', new_password: '', confirm: '' })
    } catch (e) { setPwResult({ ok: false, msg: e.response?.data?.detail || e.message || 'Failed to change password' }) }
    setPwSaving(false)
  }

  // ── Helpers ──
  const rawAvatarSrc = resolveAvatarSrc(me?.avatar_url, API_BASE)
  const avatarSrc = rawAvatarSrc && rawAvatarSrc !== failedAvatarSrc ? rawAvatarSrc : null
  const hasStoredAvatar = Boolean(avatarSrc || me?.avatar_url)
  const initials = (me?.full_name || username).split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)

  if (loading) return <ProfileSkeleton />

  return (
    <div style={{ maxWidth: '100%' }}>
      {/* Header */}
      <div className="animate-fade-up" style={{ marginBottom: 24 }}>
        <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 500, fontSize: '2.2rem', color: 'var(--text-primary)', letterSpacing: '0.02em', margin: 0 }}>
          Trader Profile
        </h2>
      </div>

      {/* Profile Hero Card */}
      <GlowCard glowColor="purple" className="animate-fade-up stagger-1" style={{ padding: '28px', marginBottom: 20 }}>
        <div className="profile-hero-content">

          {/* Avatar */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div style={{
              width: 88, height: 88, borderRadius: '50%',
              background: avatarSrc ? 'transparent' : 'linear-gradient(135deg, #6d28d9, #c026d3)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '1.8rem', fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 500, color: 'white',
              boxShadow: '0 0 24px rgba(192,38,211,0.35)',
              overflow: 'hidden', border: '2px solid rgba(124,58,237,0.4)',
            }}>
              {avatarSrc
                ? (
                  <img
                    src={avatarSrc}
                    alt="avatar"
                    onError={() => setFailedAvatarSrc(rawAvatarSrc)}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                )
                : initials
              }
            </div>
            {/* Upload button */}
            <button
              onClick={() => avatarRef.current?.click()}
              disabled={avatarUploading}
              style={{
                position: 'absolute', bottom: 0, right: 0,
                width: 28, height: 28, borderRadius: '50%',
                background: 'linear-gradient(135deg, #6d28d9, #c026d3)',
                border: '2px solid var(--bg-card)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', boxShadow: '0 0 8px rgba(192,38,211,0.4)',
              }}>
              <Camera size={13} color="white" />
            </button>
            <input ref={avatarRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
          </div>

          {/* Identity info */}
          <div style={{ flex: 1 }}>
            <div className="profile-hero-name-row" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 500, fontSize: '1.6rem', color: 'var(--text-primary)' }}>
                {me?.full_name || username}
              </div>
            </div>
            <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.7rem', color: 'var(--accent-light)', marginBottom: 8 }}>@{username}</div>
            {me?.bio && <div style={{ fontFamily: 'Inter', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 8, lineHeight: 1.5 }}>{me.bio}</div>}
            <div className="profile-hero-links-row" style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {me?.location && <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.65rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}><MapPin size={10} />{me.location}</span>}
              {me?.experience_level && <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.65rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}><BarChart2 size={10} />{me.experience_level}</span>}
              {me?.website && /^https?:\/\//i.test(me.website) && <a href={me.website} target="_blank" rel="noreferrer" style={{ fontFamily: 'JetBrains Mono', fontSize: '0.65rem', color: 'var(--accent-light)', display: 'flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}><Globe size={10} />{me.website.replace(/^https?:\/\//, '')}</a>}
              {me?.twitter && <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.65rem', color: 'var(--accent-light)', display: 'flex', alignItems: 'center', gap: 4 }}><Twitter size={10} />@{me.twitter}</span>}
            </div>
          </div>

          {/* Stats mini */}
          <div className="profile-hero-stats" style={{ display: 'flex', gap: 20, flexShrink: 0 }}>
            <div style={{ textAlign: 'center' }}>
              <div className="metric-num" style={{ fontSize: '1.4rem', color: 'var(--accent-light)' }}>{me?.created_at ? new Date(me.created_at).getFullYear() : '—'}</div>
              <div className="label" style={{ fontSize: '0.58rem', marginTop: 3 }}>Member since</div>
            </div>
          </div>
        </div>

        {/* Avatar actions */}
        {hasStoredAvatar && (
          <div className="profile-hero-actions" style={{ marginTop: 12, display: 'flex', gap: 8 }}>
            <button onClick={() => avatarRef.current?.click()} style={{ fontFamily: 'JetBrains Mono', fontSize: '0.65rem', color: 'var(--accent-light)', background: 'var(--accent-dim)', border: '1px solid rgba(124,58,237,0.25)', padding: '5px 12px', borderRadius: 999, cursor: 'pointer' }}>
              Change photo
            </button>
            <button onClick={handleDeleteAvatar} style={{ fontFamily: 'JetBrains Mono', fontSize: '0.65rem', color: 'var(--red)', background: 'var(--red-glow)', border: '1px solid rgba(244,63,94,0.2)', padding: '5px 12px', borderRadius: 999, cursor: 'pointer' }}>
              Remove photo
            </button>
          </div>
        )}
        {avatarUploading && <div className="label" style={{ marginTop: 8 }}>Uploading...</div>}
        {avatarError && (
          <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8, background: 'var(--red-glow)', border: '1px solid rgba(244,63,94,0.25)', fontFamily: 'JetBrains Mono', fontSize: '0.72rem', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={13} />
            <span>{avatarError}</span>
          </div>
        )}
      </GlowCard>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: 4 }}>
        {TABS.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{
            flex: 1, padding: '9px', borderRadius: 8, cursor: 'pointer',
            fontFamily: 'JetBrains Mono', fontSize: '0.7rem', letterSpacing: '0.04em',
            transition: 'all 0.15s',
            background: activeTab === tab ? 'linear-gradient(135deg, #6d28d9, #7c3aed)' : 'transparent',
            border: 'none',
            color: activeTab === tab ? 'white' : 'var(--text-secondary)',
            boxShadow: activeTab === tab ? '0 2px 12px rgba(124,58,237,0.3)' : 'none',
          }}>
            {tab}
          </button>
        ))}
      </div>

      {/* ── IDENTITY TAB ── */}
      {activeTab === 'Identity' && (
        <GlowCard glowColor="purple" className="animate-fade-up" style={{ padding: 24 }}>
          <div className="label" style={{ marginBottom: 20 }}>Personal Information</div>
          <div className="profile-form-grid">

            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><User size={10} /> Username</div>
              <input value={identity.username} onChange={e => setIdentity(p => ({ ...p, username: e.target.value }))} className="input-field" placeholder="Your username" />
            </div>

            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><User size={10} /> Full Name</div>
              <input value={identity.full_name} onChange={e => setIdentity(p => ({ ...p, full_name: e.target.value }))} className="input-field" placeholder="Your full name" />
            </div>

            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><Mail size={10} /> Email</div>
              <input value={identity.email} onChange={e => setIdentity(p => ({ ...p, email: e.target.value }))} className="input-field" placeholder="your@email.com" type="email" />
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <div className="label" style={{ marginBottom: 6 }}>Bio</div>
              <textarea
                value={identity.bio}
                onChange={e => setIdentity(p => ({ ...p, bio: e.target.value }))}
                placeholder="Tell others about your trading background..."
                rows={3}
                style={{
                  width: '100%', background: 'var(--bg-base)', border: '1px solid var(--border)',
                  borderRadius: 10, padding: '12px 16px', color: 'var(--text-primary)',
                  fontFamily: 'Inter', fontSize: '0.875rem', outline: 'none', resize: 'vertical',
                  transition: 'border-color 0.2s', boxSizing: 'border-box',
                }}
                onFocus={e => e.target.style.borderColor = 'var(--accent)'}
                onBlur={e => e.target.style.borderColor = 'var(--border)'}
              />
            </div>

            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><MapPin size={10} /> Location</div>
              <input value={identity.location} onChange={e => setIdentity(p => ({ ...p, location: e.target.value }))} className="input-field" placeholder="City, Country" />
            </div>

            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><BarChart2 size={10} /> Experience Level</div>
              <div className="profile-experience-grid">
                {EXPERIENCE_LEVELS.map(lvl => (
                  <button key={lvl} onClick={() => setIdentity(p => ({ ...p, experience_level: lvl }))} style={{
                    padding: '8px 4px', borderRadius: 8, cursor: 'pointer',
                    fontFamily: 'JetBrains Mono', fontSize: '0.6rem', transition: 'all 0.15s',
                    background: identity.experience_level === lvl ? 'var(--accent-dim)' : 'var(--bg-base)',
                    border: `1px solid ${identity.experience_level === lvl ? 'rgba(124,58,237,0.4)' : 'var(--border)'}`,
                    color: identity.experience_level === lvl ? 'var(--accent-light)' : 'var(--text-secondary)',
                  }}>{lvl}</button>
                ))}
              </div>
            </div>

            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><Globe size={10} /> Website</div>
              <input value={identity.website} onChange={e => setIdentity(p => ({ ...p, website: e.target.value }))} className="input-field" placeholder="https://yoursite.com" />
            </div>

            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><Twitter size={10} /> Twitter / X</div>
              <input value={identity.twitter} onChange={e => setIdentity(p => ({ ...p, twitter: e.target.value }))} className="input-field" placeholder="username (no @)" />
            </div>
          </div>

          {identityError && <div style={{ marginTop: 14, padding: '10px 14px', borderRadius: 8, background: 'var(--red-glow)', border: '1px solid rgba(244,63,94,0.25)', fontFamily: 'JetBrains Mono', fontSize: '0.75rem', color: 'var(--red)' }}>{identityError}</div>}

          <button onClick={saveIdentity} disabled={identitySaving} className="btn-primary" style={{ marginTop: 20, padding: '12px 28px', display: 'flex', alignItems: 'center', gap: 8 }}>
            {identitySaved ? <><CheckCircle size={14} /> Saved!</> : identitySaving ? 'Saving...' : <><Save size={14} /> Save Changes</>}
          </button>
        </GlowCard>
      )}

      {/* ── RISK SETTINGS TAB ── */}
      {activeTab === 'Risk Settings' && (
        <GlowCard glowColor="purple" className="animate-fade-up" style={{ padding: 24 }}>

          {/* Live risk preview */}
          <div className="profile-risk-preview" style={{ padding: '14px 18px', marginBottom: 20, background: 'var(--accent-dim)', border: '1px solid rgba(124,58,237,0.15)', borderRadius: 10 }}>
            <div>
              <div className="label" style={{ fontSize: '0.58rem', marginBottom: 3 }}>Planned Risk Per Trade</div>
              <div className="metric-num" style={{ fontSize: '1.4rem', color: 'var(--accent-light)' }}>${plannedRisk}</div>
            </div>
            <div style={{ width: 1, height: 36, background: 'var(--border)' }} />
            <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
              {form.capital.toLocaleString()} × {form.risk_percent}% = <span style={{ color: 'var(--accent-light)' }}>${plannedRisk}</span>
            </div>
          </div>

          <div className="label" style={{ marginBottom: 16 }}>Risk Parameters</div>
          <div className="profile-form-grid">
            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><DollarSign size={10} /> Capital ($)</div>
              <input name="capital" type="number" value={form.capital} onChange={handleRisk} className="input-field" min={0} step={500} />
            </div>
            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><Percent size={10} /> Risk Per Trade (%)</div>
              <input name="risk_percent" type="number" value={form.risk_percent} onChange={handleRisk} className="input-field" min={0.1} max={10} step={0.1} />
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{ height: 3, flex: 1, borderRadius: 2, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 2, transition: 'all 0.3s', width: `${Math.min(form.risk_percent * 10, 100)}%`, background: form.risk_percent <= 1 ? 'var(--green)' : form.risk_percent <= 2 ? 'var(--amber)' : 'var(--red)' }} />
                </div>
                <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.6rem', color: form.risk_percent <= 1 ? 'var(--green)' : form.risk_percent <= 2 ? 'var(--amber)' : 'var(--red)' }}>
                  {form.risk_percent <= 1 ? 'LOW' : form.risk_percent <= 2 ? 'MODERATE' : 'HIGH'}
                </span>
              </div>
            </div>
            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><DollarSign size={10} /> Max Daily Loss ($)</div>
              <input name="daily_max_loss" type="number" value={form.daily_max_loss} onChange={handleRisk} className="input-field" min={0} step={50} />
            </div>
            <div>
              <div className="label" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><TrendingUp size={10} /> Trading Style</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {STYLES.map(s => (
                  <button key={s} type="button" onClick={() => setForm(f => ({ ...f, trading_style: s }))} style={{
                    padding: '9px 6px', borderRadius: 8, cursor: 'pointer',
                    fontFamily: 'JetBrains Mono', fontSize: '0.65rem', transition: 'all 0.15s',
                    background: form.trading_style === s ? 'var(--accent-dim)' : 'var(--bg-base)',
                    border: `1px solid ${form.trading_style === s ? 'rgba(124,58,237,0.4)' : 'var(--border)'}`,
                    color: form.trading_style === s ? 'var(--accent-light)' : 'var(--text-secondary)',
                  }}>{s}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Risk summary */}
          <div style={{ marginTop: 20, padding: '14px 16px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)' }}>
            <div className="label" style={{ marginBottom: 10, fontSize: '0.6rem' }}>Risk Summary</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              {[
                { label: 'Per Trade Risk', value: `$${plannedRisk}`, color: 'var(--accent-light)' },
                { label: 'Daily Loss Limit', value: `$${form.daily_max_loss}`, color: 'var(--amber)' },
                { label: 'Max Daily Trades', value: Math.floor(form.daily_max_loss / parseFloat(plannedRisk)) || '∞', color: 'var(--green)' },
              ].map(({ label, value, color }) => (
                <div key={label} style={{ textAlign: 'center' }}>
                  <div className="metric-num" style={{ fontSize: '1.1rem', color }}>{value}</div>
                  <div className="label" style={{ fontSize: '0.58rem', marginTop: 4 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>

          {riskError && <div style={{ marginTop: 14, padding: '10px 14px', borderRadius: 8, background: 'var(--red-glow)', border: '1px solid rgba(244,63,94,0.25)', fontFamily: 'JetBrains Mono', fontSize: '0.75rem', color: 'var(--red)' }}>{riskError}</div>}

          <button onClick={saveRisk} disabled={riskSaving} className="btn-primary" style={{ marginTop: 20, padding: '12px 28px', display: 'flex', alignItems: 'center', gap: 8 }}>
            {riskSaved ? <><CheckCircle size={14} /> Saved!</> : riskSaving ? 'Saving...' : <><Save size={14} /> Save Risk Settings</>}
          </button>
        </GlowCard>
      )}



      {/* ── SECURITY TAB ── */}
      {activeTab === 'Security' && (
        <GlowCard glowColor="purple" className="animate-fade-up" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, background: 'rgba(124,58,237,0.1)', border: '1px solid rgba(124,58,237,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Lock size={14} color="var(--accent-light)" />
            </div>
            <div>
              <div style={{ fontFamily: 'Inter', fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-primary)' }}>Change Password</div>
              <div className="label" style={{ fontSize: '0.58rem', marginTop: 1 }}>Minimum 6 characters</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 480 }}>
            {[
              ...(requiresCurrentPassword ? [{ label: 'Current Password', key: 'current_password', show: 'current' }] : []),
              { label: 'New Password', key: 'new_password', show: 'new' },
              { label: 'Confirm New Password', key: 'confirm', show: 'confirm' },
            ].map(({ label, key, show }) => (
              <div key={key}>
                <div className="label" style={{ marginBottom: 6 }}>{label}</div>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPw[show] ? 'text' : 'password'}
                    value={pw[key]}
                    onChange={e => setPw(p => ({ ...p, [key]: e.target.value }))}
                    className="input-field"
                    style={{ paddingRight: 44 }}
                    placeholder="••••••••"
                  />
                  <button
                    onClick={() => setShowPw(p => ({ ...p, [show]: !p[show] }))}
                    style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}>
                    {showPw[show] ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                {key === 'confirm' && pw.confirm && pw.new_password !== pw.confirm && (
                  <div style={{ marginTop: 4, fontFamily: 'JetBrains Mono', fontSize: '0.65rem', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <AlertCircle size={10} /> Passwords do not match
                  </div>
                )}
              </div>
            ))}
          </div>

          {pwResult && (
            <div style={{ marginTop: 14, padding: '10px 14px', borderRadius: 8, background: pwResult.ok ? 'var(--green-glow)' : 'var(--red-glow)', border: `1px solid ${pwResult.ok ? 'rgba(16,185,129,0.25)' : 'rgba(244,63,94,0.25)'}`, fontFamily: 'JetBrains Mono', fontSize: '0.75rem', color: pwResult.ok ? 'var(--green)' : 'var(--red)', display: 'flex', alignItems: 'center', gap: 8 }}>
              {pwResult.ok ? <CheckCircle size={13} /> : <AlertCircle size={13} />}
              <span>{pwResult.msg}</span>
            </div>
          )}

          <button
            onClick={handlePwChange}
            disabled={pwSaving || (requiresCurrentPassword && !pw.current_password) || !pw.new_password || pw.new_password !== pw.confirm}
            className="btn-primary"
            style={{ marginTop: 20, padding: '12px 28px', display: 'flex', alignItems: 'center', gap: 8 }}>
            {pwSaving ? 'Changing...' : <><Lock size={14} /> Change Password</>}
          </button>

          {/* Account info */}
          <div style={{ marginTop: 32, padding: '14px 16px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)' }}>
            <div className="label" style={{ marginBottom: 12, fontSize: '0.6rem' }}>Account Information</div>
            <div className="profile-form-grid" style={{ gap: 12 }}>
              {[
                { label: 'Username', value: `@${username}` },
                { label: 'Email', value: me?.email || '—' },
                { label: 'Account Created', value: me?.created_at ? new Date(me.created_at).toLocaleDateString() : '—' },
              ].map(({ label, value }) => (
                <div key={label}>
                  <div className="label" style={{ fontSize: '0.58rem', marginBottom: 3 }}>{label}</div>
                  <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.8rem', color: 'var(--text-primary)' }}>{value}</div>
                </div>
              ))}
            </div>
          </div>
        </GlowCard>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
