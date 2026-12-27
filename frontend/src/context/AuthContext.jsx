import { useCallback, useEffect, useState } from 'react'
import { AuthContext, supabase } from './useAuth'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => (
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery')
  ))

  useEffect(() => {
    // Retrieve current session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.access_token) {
        localStorage.setItem('token', session.access_token)
        localStorage.setItem('username', session.user.email.split('@')[0])
      }
      setLoading(false)
    })

    // Listen for auth state changes reactive stream
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true)
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false)
      }
      setUser(session?.user ?? null)
      if (session?.access_token) {
        localStorage.setItem('token', session.access_token)
        localStorage.setItem('username', session.user.email.split('@')[0])
      } else {
        localStorage.removeItem('token')
        localStorage.removeItem('username')
      }
      setLoading(false)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  const loginWithPassword = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    })
    if (error) throw error
    return data
  }

  const setSupabaseSession = async (access_token, refresh_token) => {
    const { data, error } = await supabase.auth.setSession({
      access_token,
      refresh_token,
    })
    if (error) throw error
    return data
  }

  const signUp = async (email, password, username) => {
    const cleanUsername = (username || '').trim()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          username: cleanUsername || email.split('@')[0]
        }
      }
    })
    if (error) throw error
    return data
  }

  const loginWithGoogle = async () => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin
      }
    })
    if (error) throw error
    return data
  }

  const requestPasswordReset = async (email) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    if (error) throw error
  }

  const updatePassword = async (newPassword) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error
  }

  const changeAccountPassword = async (currentPassword, newPassword) => {
    if (!user?.email) {
      throw new Error('No email associated with this account.')
    }
    const providers = user.app_metadata?.providers || []
    const requiresCurrent = providers.length === 0 || providers.includes('email')
    if (requiresCurrent) {
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      })
      if (verifyErr) {
        throw new Error('Current password is incorrect')
      }
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error
  }

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false)
    if (typeof window !== 'undefined' && (window.location.hash || window.location.search.includes('code='))) {
      window.history.replaceState({}, document.title, window.location.pathname)
    }
  }, [])

  const logout = async () => {
    setIsPasswordRecovery(false)
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      isPasswordRecovery,
      loginWithPassword,
      setSupabaseSession,
      signUp,
      loginWithGoogle,
      requestPasswordReset,
      updatePassword,
      changeAccountPassword,
      clearPasswordRecovery,
      logout,
    }}>
      {!loading && children}
    </AuthContext.Provider>
  )
}
