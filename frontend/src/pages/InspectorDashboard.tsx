import React, { useEffect, useState } from 'react'
import { AlertTriangle, Camera, CheckCircle2, ClipboardCheck, MapPin, Wrench } from 'lucide-react'
import { apiRequest, uploadFile } from '../lib/api'
import { ExcavationApplication, InspectionAssignment, InspectionReport } from '../types'
import { StatusBadge } from '../components/StatusBadge'

const DEFAULT_CHECKLIST = {
  barricading_and_signage: true,
  utility_safety_maintained: true,
  traffic_management_ok: true,
  surface_compaction_verified: false,
  debris_cleared: false,
}

export function InspectorDashboard() {
  const [tab, setTab] = useState<'assignments' | 'restorations' | 'history'>('assignments')
  const [assignments, setAssignments] = useState<InspectionAssignment[]>([])
  const [reports, setReports] = useState<InspectionReport[]>([])
  const [restorationApps, setRestorationApps] = useState<ExcavationApplication[]>([])
  const [selected, setSelected] = useState<InspectionAssignment | null>(null)
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Inspection report form
  const [measuredLength, setMeasuredLength] = useState('')
  const [measuredWidth, setMeasuredWidth] = useState('')
  const [measuredDepth, setMeasuredDepth] = useState('')
  const [checklist, setChecklist] = useState<Record<string, boolean>>(DEFAULT_CHECKLIST)
  const [complianceStatus, setComplianceStatus] = useState<
    'compliant' | 'minor_deviation' | 'major_deviation' | 'restoration_passed' | 'restoration_failed'
  >('major_deviation')
  const [restorationVerified, setRestorationVerified] = useState(false)
  const [findings, setFindings] = useState('')
  const [remarks, setRemarks] = useState('')
  const [photoUrls, setPhotoUrls] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Quick restoration verify notes
  const [rstComments, setRstComments] = useState('')

  const loadData = async () => {
    setLoading(true)
    try {
      const [asgRes, repRes, appRes] = await Promise.all([
        apiRequest<{ assignments: InspectionAssignment[] }>('/inspections/assignments'),
        apiRequest<{ inspections: InspectionReport[] }>('/inspections/reports'),
        apiRequest<{ applications: ExcavationApplication[] }>('/applications?status=restoration_submitted'),
      ])
      setAssignments(asgRes.assignments)
      setReports(repRes.inspections)
      setRestorationApps(appRes.applications)
      const openAsg = asgRes.assignments.find((a) => a.status !== 'completed')
      setSelected(openAsg || asgRes.assignments[0] || null)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load inspections' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    if (selected) {
      setMeasuredLength(selected.reported_value ? String(selected.reported_value) : String(selected.excavation_length_m || ''))
      setMeasuredWidth(String(selected.excavation_width_m || ''))
      setMeasuredDepth(String(selected.excavation_depth_m || ''))
      if (selected.inspection_type === 'restoration_verification') {
        setComplianceStatus('restoration_passed')
        setRestorationVerified(true)
      } else if (selected.inspection_type === 'discrepancy_verification') {
        setComplianceStatus('major_deviation')
        setRestorationVerified(false)
      } else {
        setComplianceStatus('compliant')
        setRestorationVerified(false)
      }
    }
  }, [selected?.id])

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadFile(file)
      setPhotoUrls((prev) => [...prev, res.file_url])
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Upload failed' })
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest('/inspections/reports', {
        method: 'POST',
        body: JSON.stringify({
          assignment_id: selected.id,
          measured_length_m: measuredLength ? Number(measuredLength) : null,
          measured_width_m: measuredWidth ? Number(measuredWidth) : null,
          measured_depth_m: measuredDepth ? Number(measuredDepth) : null,
          checklist,
          findings,
          remarks: remarks || undefined,
          restoration_verified: restorationVerified,
          compliance_status: complianceStatus,
          photo_urls: photoUrls.length ? photoUrls : ['https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800'],
          gps_latitude: selected.app_latitude || 12.9768,
          gps_longitude: selected.app_longitude || 77.6409,
        }),
      })
      setFeedback({ type: 'success', text: 'Field inspection report submitted successfully.' })
      setFindings('')
      setRemarks('')
      setPhotoUrls([])
      await loadData()
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Submission failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleVerifyRestoration = async (appId: string, verified: boolean) => {
    if (!rstComments.trim()) {
      setFeedback({ type: 'error', text: 'Please enter verification comments before submitting.' })
      return
    }
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest(`/restoration/applications/${appId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          inspector_verified: verified,
          inspector_comments: rstComments,
          inspector_photo_urls: ['https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800'],
        }),
      })
      setFeedback({
        type: 'success',
        text: verified
          ? 'Restoration verified! Municipal Corporation can now close the permit.'
          : 'Restoration marked for contractor rework.',
      })
      setRstComments('')
      await loadData()
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Verification failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const pendingAssignments = assignments.filter((a) => a.status !== 'completed')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Field Inspector Workbench</h1>
        <p className="text-sm text-slate-600">
          Conduct on-site dimension checks, discrepancy verifications, citizen complaint inspections, and road restoration sign-offs.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="civic-card p-4">
          <div className="text-xs text-slate-500">Pending Assignments</div>
          <div className="text-2xl font-bold text-blue-700 mt-1">{pendingAssignments.length}</div>
        </div>
        <div className="civic-card p-4">
          <div className="text-xs text-slate-500">Pending Restoration Verifications</div>
          <div className="text-2xl font-bold text-teal-700 mt-1">{restorationApps.length}</div>
        </div>
        <div className="civic-card p-4">
          <div className="text-xs text-slate-500">Completed Reports</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{reports.length}</div>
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

      <div className="flex border-b border-slate-200 gap-1">
        {[
          { id: 'assignments', label: `Assigned Inspections (${assignments.length})` },
          { id: 'restorations', label: `Restoration Verification Queue (${restorationApps.length})` },
          { id: 'history', label: `Submitted Reports (${reports.length})` },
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

      {/* TAB 1: ASSIGNMENTS */}
      {tab === 'assignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 civic-card overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
              My Inspection Queue
            </div>
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading...</div>
            ) : assignments.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">No inspections assigned.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {assignments.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelected(a)}
                    className={`w-full text-left p-4 hover:bg-slate-50 transition ${
                      selected?.id === a.id ? 'bg-blue-50/60 border-l-4 border-l-blue-700' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-blue-800">
                        {a.application_number || a.complaint_number}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={a.priority} />
                        <StatusBadge status={a.status} />
                      </div>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">
                      {a.road_name || a.complaint_location}
                    </div>
                    <div className="text-xs text-slate-600 capitalize mt-0.5">
                      {a.inspection_type.replace(/_/g, ' ')}
                    </div>
                    {a.alert_code && (
                      <div className="mt-1 text-[11px] text-red-700 font-medium">
                        Alert {a.alert_code}: Approved {a.approved_value}m vs Reported {a.reported_value}m (+{a.variance_percent}%)
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            {!selected ? (
              <div className="civic-card p-8 text-center text-sm text-slate-500">
                Select an inspection assignment to record site measurements and findings.
              </div>
            ) : (
              <div className="civic-card p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-blue-800">
                        {selected.application_number || selected.complaint_number}
                      </span>
                      <StatusBadge status={selected.status} />
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 mt-1">
                      {selected.road_name || selected.complaint_location}
                    </h2>
                    <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3.5 w-3.5" />
                      {selected.location_description || selected.complaint_description}
                    </p>
                  </div>
                </div>

                {selected.instructions && (
                  <div className="p-3 rounded bg-blue-50/70 border border-blue-200 text-xs text-blue-900">
                    <strong>Municipal Instructions:</strong> {selected.instructions}
                  </div>
                )}

                {selected.status === 'completed' ? (
                  <div className="p-4 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    This inspection assignment has been completed. View details in the Submitted Reports tab.
                  </div>
                ) : (
                  <form onSubmit={handleSubmitReport} className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Measured Length (m)</label>
                        <input type="number" step="0.1" value={measuredLength} onChange={(e) => setMeasuredLength(e.target.value)} className="civic-input" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Measured Width (m)</label>
                        <input type="number" step="0.1" value={measuredWidth} onChange={(e) => setMeasuredWidth(e.target.value)} className="civic-input" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Measured Depth (m)</label>
                        <input type="number" step="0.1" value={measuredDepth} onChange={(e) => setMeasuredDepth(e.target.value)} className="civic-input" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-2">Site Inspection Checklist</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Object.entries(checklist).map(([key, val]) => (
                          <label key={key} className="flex items-center gap-2 p-2 rounded border border-slate-200 text-xs cursor-pointer hover:bg-slate-50">
                            <input
                              type="checkbox"
                              checked={val}
                              onChange={(e) => setChecklist((prev) => ({ ...prev, [key]: e.target.checked }))}
                            />
                            <span className="capitalize">{key.replace(/_/g, ' ')}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Compliance Assessment *</label>
                        <select
                          value={complianceStatus}
                          onChange={(e) => setComplianceStatus(e.target.value as typeof complianceStatus)}
                          className="civic-input"
                        >
                          <option value="compliant">Compliant</option>
                          <option value="minor_deviation">Minor Deviation</option>
                          <option value="major_deviation">Major Deviation Confirmed</option>
                          <option value="restoration_passed">Restoration Passed</option>
                          <option value="restoration_failed">Restoration Failed (Rework Needed)</option>
                        </select>
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 p-2.5 rounded border border-teal-200 bg-teal-50/50 text-xs w-full cursor-pointer">
                          <input
                            type="checkbox"
                            checked={restorationVerified}
                            onChange={(e) => setRestorationVerified(e.target.checked)}
                          />
                          <span className="font-medium text-teal-900">Verify Road Restoration Complete</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Field Findings *</label>
                      <textarea
                        rows={3}
                        required
                        value={findings}
                        onChange={(e) => setFindings(e.target.value)}
                        className="civic-input"
                        placeholder="Record physical tape measurements, safety compliance, utility exposure, or restoration quality..."
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Additional Remarks</label>
                      <input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="civic-input" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="civic-btn-secondary text-xs cursor-pointer">
                        <Camera className="h-4 w-4" />
                        {uploading ? 'Uploading...' : `Attach Site Photo (${photoUrls.length})`}
                        <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                      </label>
                      <button type="submit" disabled={submitting} className="civic-btn-primary">
                        <ClipboardCheck className="h-4 w-4" />
                        {submitting ? 'Submitting...' : 'Submit Inspection Report'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: RESTORATION VERIFICATION QUEUE */}
      {tab === 'restorations' && (
        <div className="space-y-4">
          <div className="civic-card p-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">Inspector Verification Comments</label>
            <input
              value={rstComments}
              onChange={(e) => setRstComments(e.target.value)}
              className="civic-input"
              placeholder="e.g., Surface compacted and flush with carriageway; debris cleared."
            />
          </div>
          {restorationApps.length === 0 ? (
            <div className="civic-card p-8 text-center text-sm text-slate-500">
              No contractor restoration submissions awaiting field verification.
            </div>
          ) : (
            restorationApps.map((app) => (
              <div key={app.id} className="civic-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-mono font-bold text-blue-800">{app.application_number}</span>
                    <h3 className="text-base font-bold text-slate-900">{app.road_name}</h3>
                    <p className="text-xs text-slate-600">{app.location_description} · Contractor: {app.contractor_name}</p>
                  </div>
                  <StatusBadge status={app.status} />
                </div>
                {app.restoration && (
                  <div className="p-3 rounded bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div><strong>Restored Surface:</strong> {app.restoration.surface_restored_type}</div>
                    {app.restoration.compaction_notes && <div><strong>Compaction:</strong> {app.restoration.compaction_notes}</div>}
                    <div><strong>Contractor Remarks:</strong> {app.restoration.contractor_remarks}</div>
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    disabled={submitting}
                    onClick={() => handleVerifyRestoration(app.id, true)}
                    className="civic-btn-primary bg-teal-700 hover:bg-teal-800 text-xs"
                  >
                    <Wrench className="h-4 w-4" />
                    Approve &amp; Verify Restoration
                  </button>
                  <button
                    disabled={submitting}
                    onClick={() => handleVerifyRestoration(app.id, false)}
                    className="civic-btn-danger text-xs"
                  >
                    Reject (Require Rework)
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: SUBMITTED REPORTS */}
      {tab === 'history' && (
        <div className="space-y-3">
          {reports.map((r) => (
            <div key={r.id} className="civic-card p-5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-blue-800">{r.application_number || 'Site Inspection'}</span>
                  <StatusBadge status={r.compliance_status} />
                  {r.restoration_verified && <StatusBadge status="restoration_passed" label="Restoration Verified" />}
                </div>
                <span className="text-slate-500">{new Date(r.submitted_at).toLocaleString()}</span>
              </div>
              <div className="font-semibold text-slate-900">{r.road_name}</div>
              <p className="text-slate-700">{r.findings}</p>
              <div className="text-slate-500 font-mono">
                Measured: {r.measured_length_m ?? '-'}m L × {r.measured_width_m ?? '-'}m W × {r.measured_depth_m ?? '-'}m D
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
