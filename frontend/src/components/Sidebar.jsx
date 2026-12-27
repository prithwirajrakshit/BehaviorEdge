import { useState, useEffect } from 'react'
import { LayoutDashboard, TrendingUp, Bot, Calendar, LogOut, User, BookOpen, X, MoreVertical, Pencil, Check } from 'lucide-react'
import { getMe, updateMe, API_BASE } from '../api/client'
import { resolveAvatarSrc } from '../utils/avatar'

const navItems = [
  { id: 'dashboard', label: 'Dashboard',    icon: LayoutDashboard },
  { id: 'trade',     label: 'Trade Logger', icon: TrendingUp },
  { id: 'coach',     label: 'AI Coach',     icon: Bot },
  { id: 'calendar',  label: 'Calendar',     icon: Calendar },
  { id: 'journal',   label: 'Journal',      icon: BookOpen },
  { id: 'profile',   label: 'Profile',      icon: User },
]

export default function Sidebar({ page, setPage, onLogout, isOpen, onClose, isCollapsed, onToggleCollapse }) {
  const isDark = true;
  const [username, setUsername] = useState(() => localStorage.getItem('username') || 'Trader')
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [failedAvatarSrc, setFailedAvatarSrc] = useState(null)
  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [nameError, setNameError] = useState('')

  useEffect(() => {
    getMe().then(res => {
      if (res.data?.username) {
        setUsername(res.data.username)
        localStorage.setItem('username', res.data.username)
      }
      setAvatarUrl(res.data?.avatar_url || null)
    }).catch(() => {})
  }, [page])

  useEffect(() => {
    const onProfileUpdated = (e) => {
      if (e.detail?.username) setUsername(e.detail.username)
      if (e.detail && 'avatar_url' in e.detail) setAvatarUrl(e.detail.avatar_url || null)
    }
    window.addEventListener('profile-updated', onProfileUpdated)
    return () => window.removeEventListener('profile-updated', onProfileUpdated)
  }, [])

  const startEditingName = () => {
    setDraftName(username)
    setNameError('')
    setEditingName(true)
  }

  const saveEditedName = async () => {
    const trimmed = draftName.trim()
    if (!trimmed) {
      setNameError('Name cannot be empty')
      return
    }
    if (trimmed === username) {
      setEditingName(false)
      return
    }
    setSavingName(true)
    setNameError('')
    try {
      const res = await updateMe({ username: trimmed })
      const updated = res.data?.username || trimmed
      setUsername(updated)
      localStorage.setItem('username', updated)
      window.dispatchEvent(new CustomEvent('profile-updated', { detail: res.data }))
      setEditingName(false)
    } catch (err) {
      setNameError(err.response?.data?.detail || 'Failed to update name')
    } finally {
      setSavingName(false)
    }
  }

  const rawAvatarSrc = resolveAvatarSrc(avatarUrl, API_BASE)
  const safeAvatarSrc = rawAvatarSrc && rawAvatarSrc !== failedAvatarSrc ? rawAvatarSrc : null

  return (
    <div className={`sidebar-container ${isOpen ? 'open' : ''} ${isCollapsed ? 'collapsed' : ''}`}>
      {/* Bright glowing line on the right edge — static, always visible */}
      <div style={{
        position: 'absolute', top: 0, right: -1, width: 2, height: '100%',
        background: 'linear-gradient(180deg, transparent 0%, rgba(124,58,237,0.9) 15%, rgba(232,121,249,0.9) 50%, rgba(124,58,237,0.9) 85%, transparent 100%)',
        boxShadow: isDark ? '0 0 20px 3px rgba(124,58,237,0.6)' : 'none',
        opacity: isDark ? 1 : 0.35,
        pointerEvents: 'none',
      }} />

      {/* Soft top glow wash */}
      {isDark && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 200,
          background: 'radial-gradient(ellipse at top left, rgba(124,58,237,0.12) 0%, transparent 70%)',
          pointerEvents: 'none',
        }} />
      )}

      {/* Desktop Sidebar Toggle Button */}
      <button 
        onClick={onToggleCollapse} 
        className="desktop-sidebar-toggle"
        aria-label="Toggle sidebar"
      >
        <MoreVertical size={16} />
      </button>

      {/* Logo and Mobile close button */}
      <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img
              src="/logo-64.png"
              alt="BehaviorEdge"
              style={{
                width: 38, height: 38,
                objectFit: 'contain',
                filter: 'drop-shadow(0 0 8px rgba(192,38,211,0.6))',
              }}
            />
            <div>
              <div style={{ fontFamily: 'Inter', fontWeight: 800, fontSize: '1.05rem', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                Behavior<span style={{ color: 'var(--accent-light)' }}>Edge</span>
              </div>
            </div>
          </div>
          
          {/* Mobile close drawer button */}
          <button onClick={onClose} className="mobile-close-btn" aria-label="Close menu">
            <X size={18} />
          </button>
        </div>
        <div style={{ marginTop: 8, fontFamily: 'JetBrains Mono', fontSize: '0.58rem', color: 'var(--text-muted)', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
          Risk Regulation Platform
        </div>
      </div>

      {/* User Badge */}
      <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.58rem', color: 'var(--text-secondary)', letterSpacing: '0.12em', textTransform: 'uppercase' }}>Session</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {safeAvatarSrc ? (
            <img
              src={safeAvatarSrc}
              alt="Avatar"
              onError={() => setFailedAvatarSrc(rawAvatarSrc)}
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                objectFit: 'cover',
                boxShadow: '0 0 10px rgba(124,58,237,0.3)',
              }}
            />
          ) : (
            <div style={{
              width: 30, height: 30, borderRadius: '50%',
              background: 'linear-gradient(135deg, #7c3aed, #a78bfa)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'Inter', fontWeight: 700, fontSize: '0.75rem', color: 'white',
              boxShadow: '0 0 10px rgba(124,58,237,0.3)',
            }}>
              {username[0].toUpperCase()}
            </div>
          )}
          {editingName ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 }}>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEditedName()
                  if (e.key === 'Escape') { setEditingName(false); setNameError('') }
                }}
                disabled={savingName}
                autoFocus
                maxLength={150}
                style={{
                  width: '100%', minWidth: 0, padding: '4px 8px', borderRadius: 6,
                  background: 'var(--bg-base)', border: '1px solid var(--accent)',
                  color: 'var(--text-primary)', fontFamily: 'Inter', fontSize: '0.8rem', outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={saveEditedName}
                disabled={savingName}
                aria-label="Save name"
                style={{ background: 'none', border: 'none', color: 'var(--green)', cursor: 'pointer', padding: 2, flexShrink: 0 }}
              >
                <Check size={14} />
              </button>
              <button
                type="button"
                onClick={() => { setEditingName(false); setNameError('') }}
                disabled={savingName}
                aria-label="Cancel edit"
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2, flexShrink: 0 }}
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={startEditingName}
                title="Click to edit name"
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, minWidth: 0,
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left',
                  fontFamily: 'Inter', fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 600,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{username}</span>
                <Pencil size={11} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              </button>
              <div style={{ marginLeft: 'auto', width: 7, height: 7, borderRadius: '50%', background: 'var(--green)', flexShrink: 0 }} title="Signed in" />
            </>
          )}
        </div>
        {nameError && (
          <div style={{ marginTop: 6, fontFamily: 'JetBrains Mono', fontSize: '0.62rem', color: 'var(--red)' }}>
            {nameError}
          </div>
        )}
      </div>

      {/* Nav — pill style */}
      <nav style={{ flex: 1, padding: '14px 12px' }}>
        {navItems.map(({ id, label, icon }) => {
          const Icon = icon
          const active = page === id
          return (
            <button key={id} onClick={() => { setPage(id); if (onClose) onClose(); }} style={{
              width: '100%', display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 16px', borderRadius: 999, marginBottom: 4,
              background: active ? 'linear-gradient(135deg, #6d28d9, #7c3aed)' : 'transparent',
              border: active ? 'none' : '1px solid transparent',
              color: active ? 'white' : 'var(--text-secondary)',
              fontFamily: 'Inter', fontWeight: active ? 600 : 400, fontSize: '0.875rem',
              cursor: 'pointer', transition: 'all 0.15s', textAlign: 'left',
              boxShadow: active ? '0 0 20px rgba(124,58,237,0.25)' : 'none',
            }}
              onMouseEnter={e => { if (!active) { e.currentTarget.style.background = 'rgba(124,58,237,0.08)'; e.currentTarget.style.color = 'var(--accent-light)' }}}
              onMouseLeave={e => { if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)' }}}
            >
              <Icon size={15} />
              {label}
              {active && <div style={{ marginLeft: 'auto', width: 5, height: 5, borderRadius: '50%', background: 'rgba(255,255,255,0.8)', boxShadow: '0 0 6px white' }} />}
            </button>
          )
        })}
      </nav>

      {/* Logout */}
      <div style={{ padding: '12px' }}>
        <button onClick={onLogout} style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10,
          padding: '10px 16px', borderRadius: 999,
          background: 'transparent', border: '1px solid transparent',
          color: 'var(--text-muted)', fontFamily: 'Inter', fontSize: '0.875rem',
          cursor: 'pointer', transition: 'all 0.15s',
        }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(244,63,94,0.08)'; e.currentTarget.style.color = 'var(--red)'; e.currentTarget.style.borderColor = 'rgba(244,63,94,0.2)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'transparent' }}
        >
          <LogOut size={15} />
          Sign Out
        </button>
      </div>
    </div>
  )
}
