import { useCallback, useEffect, useState } from 'react'
import { Menu } from 'lucide-react'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import TradeLogger from './pages/TradeLogger'
import AICoach from './pages/AICoach'
import Calendar from './pages/Calendar'
import Profile from './pages/Profile'
import JournalWorkspace from './pages/JournalWorkspace'
import Sidebar from './components/Sidebar'
import { useAuth } from './context/useAuth'

export default function App() {
  const { user, logout, isPasswordRecovery } = useAuth()
  const [loggedIn, setLoggedIn] = useState(() => Boolean(localStorage.getItem('token')))
  const [page, setPage] = useState(() => localStorage.getItem('currentPage') || 'dashboard')
  const [journalInitialPage, setJournalInitialPage] = useState(null)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)

  useEffect(() => {
    document.documentElement.classList.add('dark');
    localStorage.setItem('theme', 'dark');
  }, []);

  // Persist current page to localStorage
  useEffect(() => {
    localStorage.setItem('currentPage', page)
  }, [page])

  const handleSelectPage = (nextPage) => {
    if (nextPage !== 'journal') {
      setJournalInitialPage(null)
    }
    setPage(nextPage)
    setIsSidebarOpen(false)
  }

  const handleOpenJournal = (subPage) => {
    setJournalInitialPage(subPage)
    setPage('journal')
    setIsSidebarOpen(false)
  }

  const handleLogin = useCallback(() => setLoggedIn(true), [])

  const handleLogout = async () => {
    try {
      await logout()
    } catch (err) {
      console.error('Logout error:', err)
    }
    localStorage.removeItem('token')
    localStorage.removeItem('username')
    localStorage.removeItem('currentPage')
    setPage('dashboard')
    setLoggedIn(false)
  }

  if ((!loggedIn && !user) || isPasswordRecovery) return <Login onLogin={handleLogin} />

  const pages = {
    dashboard: <Dashboard onOpenJournal={handleOpenJournal} />,
    trade: <TradeLogger />,
    coach: <AICoach />,
    calendar: <Calendar />,
    journal: <JournalWorkspace key={journalInitialPage || 'default'} initialPage={journalInitialPage} />,
    profile: <Profile />,
  }

  return (
    <div className="app-container dark">
      {/* Mobile Sticky Header */}
      <header className="mobile-header">
        <button onClick={() => setIsSidebarOpen(true)} className="mobile-menu-btn" aria-label="Open menu">
          <Menu size={20} />
        </button>
        <div className="mobile-logo">
          <img
            src="/logo-64.png"
            alt="BehaviorEdge"
            style={{ width: 24, height: 24, objectFit: 'contain', filter: 'drop-shadow(0 0 4px rgba(192,38,211,0.6))' }}
          />
          <span>Behavior<span style={{ color: 'var(--accent-light)' }}>Edge</span></span>
        </div>
        <div style={{ width: 36 }} /> {/* Visual balance spacer */}
      </header>

      {/* Blurred mobile background overlay */}
      {isSidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setIsSidebarOpen(false)} />
      )}

      <Sidebar 
        page={page} 
        setPage={handleSelectPage} 
        onLogout={handleLogout} 
        isOpen={isSidebarOpen} 
        onClose={() => setIsSidebarOpen(false)} 
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
      />
      
      <main className={`main-content ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <div key={page} className="animate-fade-in">
          {pages[page]}
        </div>
      </main>
    </div>
  )
}
