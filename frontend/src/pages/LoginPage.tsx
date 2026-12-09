import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, ShieldCheck, Users } from 'lucide-react'
import { getDefaultRouteForRole, getRoleLabel, useAuth } from '../context/AuthContext'
import { apiRequest } from '../lib/api'
import { DemoAccount, UserRole } from '../types'

export function LoginPage() {
  const { login, register, demoMode } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'login' | 'register' | 'forgot'>('login')
  const [email, setEmail] = useState('municipal@roadsync.demo')
  const [password, setPassword] = useState('RoadSync@2026')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState<UserRole>('citizen')
  const [organization, setOrganization] = useState('')
  const [department, setDepartment] = useState('')
  const [phone, setPhone] = useState('')

  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([])
  const [demoPasswordHint, setDemoPasswordHint] = useState('RoadSync@2026')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<{ demo_mode: boolean; demo_password_hint?: string; accounts: DemoAccount[] }>(
      '/auth/demo-accounts'
    )
      .then((res) => {
        setDemoAccounts(res.accounts || [])
        if (res.demo_password_hint) setDemoPasswordHint(res.demo_password_hint)
      })
      .catch(() => {})
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const user = await login(email, password)
      navigate(getDefaultRouteForRole(user.role))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const user = await register({
        email,
        password,
        full_name: fullName,
        role,
        organization: organization || undefined,
        department: department || undefined,
        phone: phone || undefined,
      })
      navigate(getDefaultRouteForRole(user.role))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setSubmitting(false)
    }
  }

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)
    setSubmitting(true)
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      setSuccessMsg(res.message)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setSubmitting(false)
    }
  }

  const quickLogin = async (acc: DemoAccount) => {
    setEmail(acc.email)
    setPassword(demoPasswordHint)
    setError(null)
    setSubmitting(true)
    try {
      const user = await login(acc.email, demoPasswordHint)
      navigate(getDefaultRouteForRole(user.role))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-5/12 bg-navy-900 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded bg-blue-600 flex items-center justify-center font-bold text-lg">
              RS
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">RoadSync</h1>
              <p className="text-xs text-slate-400">Road Excavation Management System</p>
            </div>
          </div>

          <div className="mt-10 space-y-4">
            <h2 className="text-2xl font-semibold leading-snug">
              Coordinated urban road excavation governance, utility clearance, and citizen transparency.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              A civic-tech prototype uniting Municipal Corporations, Contractors, BESCOM &amp; Utility Departments, Field Inspectors, and Citizens on one auditable workflow.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-3 text-xs text-slate-300">
            <div className="p-3 rounded bg-navy-800 border border-slate-700/60">
              <div className="font-semibold text-white">Separated Utility &amp; Municipal Clearances</div>
              <p className="mt-1 text-slate-400">
                Municipal final approval is strictly gated behind required BESCOM &amp; utility clearances.
              </p>
            </div>
            <div className="p-3 rounded bg-navy-800 border border-slate-700/60">
              <div className="font-semibold text-white">Automated Discrepancy Alerts</div>
              <p className="mt-1 text-slate-400">
                Approved vs. reported excavation dimensions are automatically compared and flagged for human review.
              </p>
            </div>
            <div className="p-3 rounded bg-navy-800 border border-slate-700/60">
              <div className="font-semibold text-white">Digital Excavation Passport</div>
              <p className="mt-1 text-slate-400">
                Road-segment historical ledger of excavations, restorations, and citizen complaints.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <Link to="/citizen" className="inline-flex items-center gap-1.5 text-blue-300 hover:text-white font-medium">
            <Users className="h-4 w-4" />
            Open Public Citizen Portal
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <span className="text-slate-500">Academic Prototype · Not an Official Portal</span>
        </div>
      </div>

      {/* Right Auth & Demo Accounts Panel */}
      <div className="flex-1 p-6 lg:p-12 flex items-center justify-center">
        <div className="w-full max-w-lg space-y-6">
          <div className="civic-card p-6 sm:p-8">
            <div className="flex border-b border-slate-200 mb-6">
              {(['login', 'register', 'forgot'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t)
                    setError(null)
                    setSuccessMsg(null)
                  }}
                  className={`pb-2.5 px-4 text-sm font-medium border-b-2 transition ${
                    tab === t
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t === 'login' ? 'Sign In' : t === 'register' ? 'Register' : 'Forgot Password'}
                </button>
              ))}
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="mb-4 p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {tab === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="civic-input"
                    placeholder="officer@roadsync.demo"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="civic-input"
                    placeholder="••••••••"
                  />
                </div>
                <button type="submit" disabled={submitting} className="civic-btn-primary w-full py-2.5">
                  <ShieldCheck className="h-4 w-4" />
                  {submitting ? 'Signing in...' : 'Sign In to RoadSync'}
                </button>
              </form>
            )}

            {tab === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="civic-input"
                      placeholder="Aarav Sharma"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="civic-input"
                    >
                      <option value="citizen">Citizen</option>
                      <option value="contractor">Contractor</option>
                      <option value="municipal_officer">Municipal Corporation Officer</option>
                      <option value="utility_officer">Utility Department Officer</option>
                      <option value="bescom_officer">BESCOM Officer</option>
                      <option value="field_inspector">Field Inspector</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="civic-input"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 6 chars)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="civic-input"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="civic-input"
                      placeholder="+91-98450-00000"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Organization</label>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      className="civic-input"
                      placeholder="Organization / Firm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Department (if officer)</label>
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="civic-input"
                      placeholder="e.g., BWSSB, BESCOM"
                    />
                  </div>
                </div>
                <button type="submit" disabled={submitting} className="civic-btn-primary w-full py-2.5">
                  {submitting ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>
            )}

            {tab === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <p className="text-xs text-slate-600">
                  Enter your registered email address to request a password reset link.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="civic-input"
                  />
                </div>
                <button type="submit" disabled={submitting} className="civic-btn-primary w-full py-2.5">
                  <KeyRound className="h-4 w-4" />
                  {submitting ? 'Sending...' : 'Send Reset Instructions'}
                </button>
              </form>
            )}
          </div>

          {/* Local Demo Accounts Quick-Switch */}
          {demoMode && demoAccounts.length > 0 && (
            <div className="civic-card p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Local Testing Demo Accounts
                </h3>
                <span className="text-[11px] text-slate-500 font-mono">
                  Password: {demoPasswordHint}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => quickLogin(acc)}
                    className="text-left p-2.5 rounded-md border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 transition"
                  >
                    <div className="text-xs font-semibold text-slate-800">{getRoleLabel(acc.role)}</div>
                    <div className="text-[11px] text-slate-500 truncate">{acc.email}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
