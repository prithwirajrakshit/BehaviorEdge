import { createContext, useContext } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://dummy-supabase-project.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy_key'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export const AuthContext = createContext({
  user: null,
  loading: true,
  isPasswordRecovery: false,
  loginWithPassword: async () => {},
  setSupabaseSession: async () => {},
  signUp: async () => {},
  loginWithGoogle: async () => {},
  requestPasswordReset: async () => {},
  updatePassword: async () => {},
  changeAccountPassword: async () => {},
  clearPasswordRecovery: () => {},
  logout: async () => {},
})

export const useAuth = () => useContext(AuthContext)
