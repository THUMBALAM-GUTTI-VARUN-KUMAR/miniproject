import React, { useState } from 'react'
import { CheckCircle2, Save, UserCircle2 } from 'lucide-react'
import { getRoleLabel, useAuth } from '../context/AuthContext'
import { apiRequest } from '../lib/api'

export function ProfilePage() {
  const { user, refreshUser } = useAuth()
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [organization, setOrganization] = useState(user?.organization || '')
  const [department, setDepartment] = useState(user?.department || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [licenseNumber, setLicenseNumber] = useState(user?.license_number || '')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!user) return null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      await apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName,
          organization,
          department,
          phone,
          license_number: licenseNumber,
        }),
      })
      await refreshUser()
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Account Profile</h1>
        <p className="text-sm text-slate-600 mt-1">Manage your profile details and organizational credentials.</p>
      </div>

      <div className="civic-card p-6">
        <div className="flex items-center gap-4 pb-5 mb-5 border-b border-slate-200">
          <div className="h-12 w-12 rounded-full bg-navy-900 text-white flex items-center justify-center">
            <UserCircle2 className="h-7 w-7" />
          </div>
          <div>
            <div className="font-semibold text-slate-900">{user.full_name}</div>
            <div className="text-xs text-slate-500">
              {user.email} · {getRoleLabel(user.role)}
            </div>
          </div>
        </div>

        {saved && (
          <div className="mb-4 p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> Profile updated successfully.
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} required className="civic-input" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="civic-input" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Organization</label>
              <input value={organization} onChange={(e) => setOrganization(e.target.value)} className="civic-input" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <input value={department} onChange={(e) => setDepartment(e.target.value)} className="civic-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">License / Officer ID</label>
              <input value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} className="civic-input" />
            </div>
          </div>

          <button type="submit" disabled={saving} className="civic-btn-primary">
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  )
}
