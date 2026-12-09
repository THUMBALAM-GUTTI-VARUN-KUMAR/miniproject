import React, { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, MapPin, PlusCircle, ShieldAlert, Zap } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../lib/api'
import { UtilityAsset, UtilityClearance } from '../types'
import { StatusBadge } from '../components/StatusBadge'

export function UtilityDashboard() {
  const { user } = useAuth()
  const isBescom = user?.role === 'bescom_officer'

  const [tab, setTab] = useState<'pending' | 'history' | 'assets'>('pending')
  const [clearances, setClearances] = useState<UtilityClearance[]>([])
  const [assets, setAssets] = useState<UtilityAsset[]>([])
  const [selected, setSelected] = useState<UtilityClearance | null>(null)
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Clearance response form
  const [actionStatus, setActionStatus] = useState<
    'cleared' | 'cleared_with_conditions' | 'additional_info_requested' | 'site_inspection_requested' | 'rejected'
  >('cleared_with_conditions')
  const [confidence, setConfidence] = useState<'verified' | 'unverified' | 'unknown'>('unverified')
  const [conditions, setConditions] = useState('')
  const [remarks, setRemarks] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // New Utility Asset form
  const [assetDept, setAssetDept] = useState(isBescom ? 'BESCOM' : user?.department || 'BWSSB')
  const [assetType, setAssetType] = useState(isBescom ? 'high_voltage_cable' : 'water_pipeline')
  const [assetName, setAssetName] = useState('')
  const [assetDesc, setAssetDesc] = useState('')
  const [assetLat, setAssetLat] = useState('12.9765')
  const [assetLng, setAssetLng] = useState('77.6410')
  const [assetDepth, setAssetDepth] = useState('1.5')
  const [assetVerify, setAssetVerify] = useState<'verified' | 'unverified' | 'unknown'>('unverified')
  const [assetHazard, setAssetHazard] = useState<'low' | 'medium' | 'high' | 'critical'>('high')

  const loadData = async () => {
    setLoading(true)
    try {
      const [clrRes, astRes] = await Promise.all([
        apiRequest<{ clearances: UtilityClearance[] }>('/utilities/clearances'),
        apiRequest<{ assets: UtilityAsset[] }>('/utilities/assets'),
      ])
      setClearances(clrRes.clearances)
      setAssets(astRes.assets)
      const pendingList = clrRes.clearances.filter((c) => c.status === 'pending')
      setSelected(pendingList[0] || clrRes.clearances[0] || null)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load utility data' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleRespond = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    setSubmitting(true)
    setFeedback(null)
    try {
      const res = await apiRequest<{ all_utilities_cleared: boolean }>(
        `/utilities/clearances/${selected.id}/respond`,
        {
          method: 'POST',
          body: JSON.stringify({
            status: actionStatus,
            utility_data_confidence: confidence,
            conditions: conditions || undefined,
            remarks,
          }),
        }
      )
      setFeedback({
        type: 'success',
        text:
          `Clearance response submitted (${actionStatus.replace(/_/g, ' ')}). ` +
          (res.all_utilities_cleared
            ? 'All required utility clearances are now complete — application routed to Municipal Corporation for final approval.'
            : 'Municipal Corporation still retains final excavation approval authority.'),
      })
      setConditions('')
      setRemarks('')
      await loadData()
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to submit clearance' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest('/utilities/assets', {
        method: 'POST',
        body: JSON.stringify({
          department: isBescom ? 'BESCOM' : assetDept,
          asset_type: assetType,
          name: assetName,
          description: assetDesc || undefined,
          latitude: Number(assetLat),
          longitude: Number(assetLng),
          depth_estimate_m: assetDepth ? Number(assetDepth) : null,
          verification_status: assetVerify,
          hazard_level: assetHazard,
        }),
      })
      setFeedback({ type: 'success', text: 'Underground utility asset added to GIS registry.' })
      setAssetName('')
      setAssetDesc('')
      await loadData()
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add utility asset' })
    } finally {
      setSubmitting(false)
    }
  }

  const pendingClearances = clearances.filter((c) => c.status === 'pending')
  const historyClearances = clearances.filter((c) => c.status !== 'pending')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          {isBescom ? 'BESCOM Power Utility Clearance Desk' : 'Utility Department Clearance Desk'}
        </h1>
        <p className="text-sm text-slate-600">
          Review excavation proximity to underground cables and pipelines, maintain utility asset records, and issue department clearances.
        </p>
      </div>

      {/* Mandatory Safety Disclaimer */}
      <div className="p-4 rounded-md bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold">Critical Subsurface Safety &amp; Governance Notice</div>
          <p>
            1. <strong>Utility clearance is separate from final road excavation approval</strong> (issued exclusively by the Municipal Corporation).
            <br />
            2. <strong>Never treat an unmapped area as safe to dig.</strong> Absence of an underground utility record only means data is <em>Unknown</em>. Always distinguish <strong>Verified</strong>, <strong>Unverified</strong>, and <strong>Unknown</strong> utility records and mandate physical trial pits where appropriate.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded border text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-1">
        {[
          { id: 'pending', label: `Pending Requests (${pendingClearances.length})` },
          { id: 'history', label: `Clearance History (${historyClearances.length})` },
          { id: 'assets', label: `Underground Utility Assets (${assets.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition ${
              tab === t.id ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: PENDING & HISTORY */}
      {(tab === 'pending' || tab === 'history') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 civic-card overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
              {tab === 'pending' ? 'Pending Clearance Queue' : 'Responded Clearances'}
            </div>
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading clearances...</div>
            ) : (tab === 'pending' ? pendingClearances : historyClearances).length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">No records in this view.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {(tab === 'pending' ? pendingClearances : historyClearances).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelected(c)}
                    className={`w-full text-left p-4 hover:bg-slate-50 transition ${
                      selected?.id === c.id ? 'bg-blue-50/60 border-l-4 border-l-blue-700' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-blue-800">
                        {c.application_number} · {c.department}
                      </span>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{c.road_name}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{c.purpose}</div>
                    <div className="mt-1.5 text-[11px] text-slate-500 flex justify-between">
                      <span>{c.excavation_length_m}m × {c.excavation_width_m}m × {c.excavation_depth_m}m</span>
                      <span>Data: <strong className="uppercase">{c.utility_data_confidence}</strong></span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            {!selected ? (
              <div className="civic-card p-8 text-center text-sm text-slate-500">
                Select a clearance request to inspect location details and submit your department response.
              </div>
            ) : (
              <div className="civic-card p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-blue-800">{selected.application_number}</span>
                      <StatusBadge status={selected.department} label={selected.department} />
                      <StatusBadge status={selected.status} />
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 mt-1">{selected.road_name}</h2>
                    <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3.5 w-3.5" />
                      {selected.location_description} ({selected.latitude?.toFixed(4)}, {selected.longitude?.toFixed(4)})
                    </p>
                  </div>
                  <div className="text-right text-xs text-slate-600">
                    <div>Contractor: <strong>{selected.contractor_name}</strong></div>
                    <div className="mt-0.5">
                      Dimensions: <strong>{selected.excavation_length_m}m L × {selected.excavation_width_m}m W × {selected.excavation_depth_m}m D</strong>
                    </div>
                  </div>
                </div>

                {/* Nearby Assets Summary */}
                <div className="p-3.5 rounded bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Recorded Underground Assets ({assets.filter((a) => a.department.toUpperCase() === selected.department.toUpperCase()).length} in {selected.department} registry)
                  </div>
                  {assets.filter((a) => a.department.toUpperCase() === selected.department.toUpperCase()).length === 0 ? (
                    <div className="text-xs text-amber-800">
                      No assets recorded in this corridor — status is <strong>UNKNOWN</strong> (not safe to dig without verification).
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {assets
                        .filter((a) => a.department.toUpperCase() === selected.department.toUpperCase())
                        .slice(0, 4)
                        .map((a) => (
                          <div key={a.id} className="p-2 rounded bg-white border border-slate-200 text-xs">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-slate-800 truncate">{a.name}</span>
                              <StatusBadge status={a.verification_status} />
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {a.asset_code} · Est. Depth: {a.depth_estimate_m ?? '?'}m · Hazard: {a.hazard_level.toUpperCase()}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                {/* Response Form */}
                <form onSubmit={handleRespond} className="space-y-4 pt-2 border-t border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Clearance Decision *</label>
                      <select
                        value={actionStatus}
                        onChange={(e) => setActionStatus(e.target.value as typeof actionStatus)}
                        className="civic-input"
                      >
                        <option value="cleared">Cleared</option>
                        <option value="cleared_with_conditions">Cleared with Conditions</option>
                        <option value="additional_info_requested">Request Additional Information</option>
                        <option value="site_inspection_requested">Request Physical Site Inspection</option>
                        <option value="rejected">Reject Clearance</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Underground Utility Data Confidence *
                      </label>
                      <select
                        value={confidence}
                        onChange={(e) => setConfidence(e.target.value as typeof confidence)}
                        className="civic-input"
                      >
                        <option value="verified">Verified (Field Surveyed / As-Built)</option>
                        <option value="unverified">Unverified (Legacy Blueprint Only)</option>
                        <option value="unknown">Unknown (No Complete Records — Trial Pit Needed)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Safety Conditions / Digging Constraints</label>
                    <input
                      value={conditions}
                      onChange={(e) => setConditions(e.target.value)}
                      className="civic-input"
                      placeholder="e.g., Manual hand-digging only within 1.5m of 11kV feeder; notify zonal engineer"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Officer Remarks *</label>
                    <textarea
                      rows={2}
                      required
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className="civic-input"
                      placeholder="Document utility record review, clearance rationale, or inspection requirement..."
                    />
                  </div>

                  <button type="submit" disabled={submitting} className="civic-btn-primary">
                    <Zap className="h-4 w-4" />
                    {submitting ? 'Submitting...' : 'Submit Utility Clearance Response'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: UNDERGROUND UTILITY ASSETS */}
      {tab === 'assets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 civic-card p-5">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
              <PlusCircle className="h-4 w-4 text-blue-700" />
              Add Known Underground Utility Asset
            </h2>
            <form onSubmit={handleAddAsset} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <input
                    value={isBescom ? 'BESCOM' : assetDept}
                    disabled={isBescom}
                    onChange={(e) => setAssetDept(e.target.value)}
                    className="civic-input disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Asset Type</label>
                  <select value={assetType} onChange={(e) => setAssetType(e.target.value)} className="civic-input">
                    <option value="high_voltage_cable">High Voltage Cable (11kV+)</option>
                    <option value="low_voltage_cable">Low Voltage Cable</option>
                    <option value="water_pipeline">Water Pipeline</option>
                    <option value="sewer_line">Sewer Line</option>
                    <option value="gas_pipeline">Gas Pipeline</option>
                    <option value="ofc_duct">OFC Telecom Duct</option>
                    <option value="stormwater_drain">Stormwater Drain</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Asset Name *</label>
                <input
                  required
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  className="civic-input"
                  placeholder="e.g., 11kV Feeder Line – Indiranagar 100ft Rd"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
                  <input type="number" step="any" required value={assetLat} onChange={(e) => setAssetLat(e.target.value)} className="civic-input" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
                  <input type="number" step="any" required value={assetLng} onChange={(e) => setAssetLng(e.target.value)} className="civic-input" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Est. Depth (m)</label>
                  <input type="number" step="0.1" value={assetDepth} onChange={(e) => setAssetDepth(e.target.value)} className="civic-input" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Verification Status</label>
                  <select value={assetVerify} onChange={(e) => setAssetVerify(e.target.value as typeof assetVerify)} className="civic-input">
                    <option value="verified">Verified</option>
                    <option value="unverified">Unverified</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Hazard Level</label>
                  <select value={assetHazard} onChange={(e) => setAssetHazard(e.target.value as typeof assetHazard)} className="civic-input">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Technical Description</label>
                <textarea rows={2} value={assetDesc} onChange={(e) => setAssetDesc(e.target.value)} className="civic-input" />
              </div>
              <button type="submit" disabled={submitting} className="civic-btn-primary w-full">
                Save Underground Utility Asset
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 civic-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Asset</th>
                  <th className="px-4 py-3">Dept</th>
                  <th className="px-4 py-3">Depth / GPS</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Hazard</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {assets.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{a.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{a.asset_code} · {a.asset_type.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="px-4 py-3 font-medium">{a.department}</td>
                    <td className="px-4 py-3 text-slate-600 font-mono text-[11px]">
                      {a.depth_estimate_m ? `${a.depth_estimate_m}m` : 'Unknown'}
                      <div className="text-slate-400">{a.latitude.toFixed(4)}, {a.longitude.toFixed(4)}</div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={a.verification_status} /></td>
                    <td className="px-4 py-3"><StatusBadge status={a.hazard_level} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
