import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiEnabled, clearAuth, login as apiLogin, me as apiMe, readUser, register as apiRegister, saveAuth, type AuthUser } from './client'

interface AuthValue {
  user: AuthUser | null
  ready: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<void>
  signOut: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => apiEnabled() ? readUser() : null)
  const [ready, setReady] = useState(() => !apiEnabled())

  useEffect(() => {
    if (!apiEnabled()) return
    let mounted = true
    void apiMe().then(
      result => { if (mounted) setUser(result.user) },
      () => { if (mounted) { clearAuth(); setUser(null) } },
    ).finally(() => { if (mounted) setReady(true) })
    return () => { mounted = false }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await apiLogin(email, password)
    saveAuth(result)
    setUser(result.user)
  }, [])

  const signUp = useCallback(async (email: string, password: string) => {
    const result = await apiRegister(email, password)
    saveAuth(result)
    setUser(result.user)
  }, [])

  const signOut = useCallback(() => {
    clearAuth()
    setUser(null)
  }, [])

  const value = useMemo<AuthValue>(
    () => ({ user, ready, signIn, signUp, signOut }),
    [user, ready, signIn, signUp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}

/** Same as useAuth, but returns null outside AuthProvider (used by layout pieces rendered in isolation). */
export function useOptionalAuth(): AuthValue | null {
  return useContext(AuthContext)
}
