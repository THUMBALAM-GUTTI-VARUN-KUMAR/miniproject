import React, { createContext, useContext, useEffect, useState } from 'react'
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api'
import { UserProfile, UserRole } from '../types'

interface AuthContextValue {
  user: UserProfile | null
  loading: boolean
  demoMode: boolean
  login: (email: string, password: string) => Promise<UserProfile>
  register: (payload: Record<string, unknown>) => Promise<UserProfile>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function getDefaultRouteForRole(role: UserRole): string {
  switch (role) {
    case 'municipal_officer':
      return '/municipal'
    case 'contractor':
      return '/contractor'
    case 'utility_officer':
    case 'bescom_officer':
      return '/utility'
    case 'field_inspector':
      return '/inspector'
    case 'citizen':
      return '/citizen'
    default:
      return '/citizen'
  }
}

export function getRoleLabel(role: UserRole): string {
  const map: Record<UserRole, string> = {
    municipal_officer: 'Municipal Corporation Officer',
    contractor: 'Contractor',
    utility_officer: 'Utility Department Officer',
    bescom_officer: 'BESCOM Officer',
    field_inspector: 'Field Inspector',
    citizen: 'Citizen',
  }
  return map[role] || role
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [demoMode, setDemoMode] = useState(true)

  const refreshUser = async () => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      const data = await apiRequest<{ user: UserProfile; demo_mode: boolean }>('/auth/me')
      setUser(data.user)
      setDemoMode(data.demo_mode)
    } catch {
      setStoredToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    apiRequest<{ demo_mode: boolean }>('/health')
      .then((h) => setDemoMode(h.demo_mode))
      .catch(() => {})
    refreshUser()
  }, [])

  const login = async (email: string, password: string): Promise<UserProfile> => {
    const data = await apiRequest<{ access_token: string; user: UserProfile; demo_mode: boolean }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }
    )
    setStoredToken(data.access_token)
    setUser(data.user)
    setDemoMode(data.demo_mode)
    return data.user
  }

  const register = async (payload: Record<string, unknown>): Promise<UserProfile> => {
    const data = await apiRequest<{ access_token: string; user: UserProfile; demo_mode: boolean }>(
      '/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    )
    setStoredToken(data.access_token)
    setUser(data.user)
    setDemoMode(data.demo_mode)
    return data.user
  }

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' })
    } catch {
      // ignore
    }
    setStoredToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, demoMode, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
