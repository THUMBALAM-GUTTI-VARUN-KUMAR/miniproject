import React, { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  History,
  MessageSquareWarning,
  ShieldAlert,
  UserCheck,
} from 'lucide-react'
import { apiRequest } from '../lib/api'
import { Complaint, DiscrepancyAlert, ExcavationApplication } from '../types'
import { StatusBadge } from '../components/StatusBadge'

interface MunicipalKpis {
  total_applications: number
  pending_applications: number
  approved_applications: number
  rejected_applications: number
  active_excavations: number
  completed_excavations: number
  pending_utility_clearances: number
  discrepancy_alerts: number
  pending_inspections: number
  open_complaints: number
}

interface InspectorOption {
  id: string
  full_name: string
  department?: string
}

interface AuditLogEntry {
  id: string
  actor_name?: string
  actor_role: string
  action: string
  entity_type: string
  entity_id: string
  details: Record<string, unknown>
  created_at: string
}

export function MunicipalDashboard() {
  const [tab, setTab] = useState<'applications' | 'discrepancies' | 'complaints' | 'audit'>('applications')
  const [kpis, setKpis] = useState<MunicipalKpis | null>(null)
  const [applications, setApplications] = useState<ExcavationApplication[]>([])
  const [selectedApp, setSelectedApp] = useState<ExcavationApplication | null>(null)
  const [discrepancies, setDiscrepancies] = useState<DiscrepancyAlert[]>([])
  const [complaints, setComplaints] = useState<Complaint[]>([])
  const [inspectors, setInspectors] = useState<InspectorOption[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Action states
  const [decisionRemarks, setDecisionRemarks] = useState('')
  const [selectedInspectorId, setSelectedInspectorId] = useState('')
  const [inspectType, setInspectType] = useState<'routine' | 'discrepancy_verification' | 'restoration_verification'>('restoration_verification')
  const [inspectInstructions, setInspectInstructions] = useState('')
  const [reviewNotes, setReviewNotes] = useState('')
  const [complaintNotes, setComplaintNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadAll = async (keepAppId?: string) => {
    setLoading(true)
    try {
      const [dash, appsRes, discRes, cmpRes, inspRes, auditRes] = await Promise.all([
        apiRequest<{ kpis: MunicipalKpis }>('/municipal/dashboard'),
        apiRequest<{ applications: ExcavationApplication[] }>('/applications'),
        apiRequest<{ discrepancies: DiscrepancyAlert[] }>('/monitoring/discrepancies'),
        apiRequest<{ complaints: Complaint[] }>('/complaints'),
        apiRequest<{ inspectors: InspectorOption[] }>('/auth/inspectors'),
        apiRequest<{ audit_logs: AuditLogEntry[] }>('/municipal/audit-logs?limit=40'),
      ])
      setKpis(dash.kpis)
      setApplications(appsRes.applications)
      setDiscrepancies(discRes.discrepancies)
      setComplaints(cmpRes.complaints)
      setInspectors(inspRes.inspectors)
      setAuditLogs(auditRes.audit_logs)
      if (inspRes.inspectors.length > 0 && !selectedInspectorId) {
        setSelectedInspectorId(inspRes.inspectors[0].id)
      }
      if (keepAppId) {
        setSelectedApp(appsRes.applications.find((a) => a.id === keepAppId) || appsRes.applications[0] || null)
      } else if (!selectedApp && appsRes.applications.length > 0) {
        setSelectedApp(appsRes.applications[0])
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load dashboard data' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleDecision = async (decision: 'approve' | 'reject' | 'request_corrections') => {
    if (!selectedApp) return
    if (!decisionRemarks.trim()) {
      setFeedback({ type: 'error', text: 'Please enter municipal review remarks before submitting a decision.' })
      return
    }
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest(`/municipal/applications/${selectedApp.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks: decisionRemarks }),
      })
      setFeedback({ type: 'success', text: `Application ${selectedApp.application_number} updated (${decision}).` })
      setDecisionRemarks('')
      await loadAll(selectedApp.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Decision failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleCloseApp = async () => {
    if (!selectedApp) return
    const remarks = decisionRemarks.trim() || 'Final restoration verified by field inspector. Permit closed.'
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest(`/municipal/applications/${selectedApp.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ remarks }),
      })
      setFeedback({ type: 'success', text: `Application ${selectedApp.application_number} closed successfully.` })
      setDecisionRemarks('')
      await loadAll(selectedApp.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Close failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleAssignInspector = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedApp || !selectedInspectorId) return
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest('/inspections/assignments', {
        method: 'POST',
        body: JSON.stringify({
          application_id: selectedApp.id,
          inspector_id: selectedInspectorId,
          inspection_type: inspectType,
          priority: inspectType === 'discrepancy_verification' ? 'high' : 'normal',
          instructions: inspectInstructions || `Conduct ${inspectType.replace('_', ' ')} for ${selectedApp.application_number}.`,
        }),
      })
      setFeedback({ type: 'success', text: 'Field inspector assigned successfully.' })
      setInspectInstructions('')
      await loadAll(selectedApp.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Assignment failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleReviewDiscrepancy = async (discId: string, statusVal: string) => {
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest(`/monitoring/discrepancies/${discId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          status: statusVal,
          officer_review_notes: reviewNotes || `Officer action: ${statusVal.replace('_', ' ')}`,
          inspector_id: statusVal === 'inspector_assigned' ? selectedInspectorId : undefined,
        }),
      })
      setFeedback({ type: 'success', text: `Discrepancy alert updated to ${statusVal.replace('_', ' ')}.` })
      setReviewNotes('')
      await loadAll(selectedApp?.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Discrepancy review failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleComplaintAction = async (cmpId: string, statusVal: string, assignInspector?: boolean) => {
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest(`/complaints/${cmpId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: statusVal,
          assigned_inspector_id: assignInspector ? selectedInspectorId : undefined,
          resolution_notes: complaintNotes || undefined,
        }),
      })
      setFeedback({ type: 'success', text: `Complaint updated (${statusVal.replace('_', ' ')}).` })
      setComplaintNotes('')
      await loadAll(selectedApp?.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Complaint update failed' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Municipal Corporation Command Dashboard</h1>
        <p className="text-sm text-slate-600">
          Review excavation permits after utility clearances, investigate discrepancy alerts, assign field inspectors, and verify restoration closure.
        </p>
      </div>

      {/* KPI Grid */}
      {kpis && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'Total Applications', value: kpis.total_applications, tone: 'text-slate-900' },
            { label: 'Pending Review', value: kpis.pending_applications, tone: 'text-amber-700' },
            { label: 'Active Excavations', value: kpis.active_excavations, tone: 'text-blue-700' },
            { label: 'Completed / Closed', value: kpis.completed_excavations, tone: 'text-emerald-700' },
            { label: 'Discrepancy Alerts', value: kpis.discrepancy_alerts, tone: 'text-red-700' },
            { label: 'Approved Permits', value: kpis.approved_applications, tone: 'text-emerald-700' },
            { label: 'Rejected', value: kpis.rejected_applications, tone: 'text-rose-700' },
            { label: 'Pending Clearances', value: kpis.pending_utility_clearances, tone: 'text-amber-700' },
            { label: 'Pending Inspections', value: kpis.pending_inspections, tone: 'text-indigo-700' },
            { label: 'Open Complaints', value: kpis.open_complaints, tone: 'text-orange-700' },
          ].map((k) => (
            <div key={k.label} className="civic-card p-3.5">
              <div className="text-[11px] font-medium text-slate-500">{k.label}</div>
              <div className={`text-2xl font-bold mt-1 ${k.tone}`}>{k.value}</div>
            </div>
          ))}
        </div>
      )}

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

      {/* Workspace Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 gap-1">
        {[
          { id: 'applications', label: `Applications (${applications.length})`, icon: FileCheck2 },
          { id: 'discrepancies', label: `Discrepancy Alerts (${discrepancies.length})`, icon: ShieldAlert },
          { id: 'complaints', label: `Citizen Complaints (${complaints.length})`, icon: MessageSquareWarning },
          { id: 'audit', label: 'Audit Trail', icon: History },
        ].map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition ${
                tab === t.id
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* TAB 1: APPLICATIONS REVIEW */}
      {tab === 'applications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 civic-card overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-700">
              All Excavation Applications
            </div>
            {loading ? (
              <div className="p-6 text-sm text-slate-500">Loading...</div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-[700px] overflow-y-auto">
                {applications.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setSelectedApp(app)}
                    className={`w-full text-left p-4 hover:bg-slate-50 transition ${
                      selectedApp?.id === app.id ? 'bg-blue-50/60 border-l-4 border-l-blue-700' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-blue-800">{app.application_number}</span>
                      <StatusBadge status={app.status} />
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">{app.road_name}</div>
                    <div className="text-xs text-slate-600">{app.contractor_name}</div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{app.excavation_length_m}m × {app.excavation_width_m}m × {app.excavation_depth_m}m</span>
                      <span className={app.all_utilities_cleared ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                        {app.all_utilities_cleared ? 'Utilities Cleared' : 'Clearances Pending'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-5">
            {selectedApp && (
              <>
                <div className="civic-card p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-blue-800">{selectedApp.application_number}</span>
                        <StatusBadge status={selectedApp.status} />
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 mt-1">{selectedApp.road_name}</h2>
                      <p className="text-xs text-slate-600">{selectedApp.location_description} · Contractor: <strong>{selectedApp.contractor_name}</strong></p>
                    </div>
                    <div className="text-right text-xs">
                      <div className="font-semibold text-slate-800">
                        {selectedApp.excavation_length_m}m L × {selectedApp.excavation_width_m}m W × {selectedApp.excavation_depth_m}m D
                      </div>
                      <div className="text-slate-500 mt-0.5">{selectedApp.purpose}</div>
                    </div>
                  </div>

                  {/* Utility Clearance Gate */}
                  <div className="p-3.5 rounded bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">Utility Clearances Gate</span>
                      {selectedApp.all_utilities_cleared ? (
                        <span className="text-emerald-700 font-medium">All Required Utilities Cleared</span>
                      ) : (
                        <span className="text-amber-700 font-medium">Awaiting Utility Clearances (Approval Gated)</span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedApp.utility_clearances.map((c) => (
                        <div key={c.id} className="p-2.5 rounded bg-white border border-slate-200 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{c.department}</span>
                            <StatusBadge status={c.status} />
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            Confidence: <strong className="uppercase">{c.utility_data_confidence}</strong>
                          </div>
                          {c.remarks && <div className="text-[11px] text-slate-600 mt-0.5">{c.remarks}</div>}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Municipal Review Decision Controls */}
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <label className="block text-xs font-semibold text-slate-700">Municipal Officer Review Remarks</label>
                    <textarea
                      rows={2}
                      value={decisionRemarks}
                      onChange={(e) => setDecisionRemarks(e.target.value)}
                      className="civic-input"
                      placeholder="Enter approval conditions, rejection reason, correction instructions, or closure remarks..."
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting || !selectedApp.all_utilities_cleared || selectedApp.status === 'closed'}
                        onClick={() => handleDecision('approve')}
                        className="civic-btn-primary bg-emerald-700 hover:bg-emerald-800 text-xs"
                        title={!selectedApp.all_utilities_cleared ? 'All utility clearances must be submitted first' : ''}
                      >
                        Approve Final Permit
                      </button>
                      <button
                        type="button"
                        disabled={submitting || selectedApp.status === 'closed'}
                        onClick={() => handleDecision('request_corrections')}
                        className="civic-btn-secondary text-xs"
                      >
                        Request Corrections
                      </button>
                      <button
                        type="button"
                        disabled={submitting || selectedApp.status === 'closed'}
                        onClick={() => handleDecision('reject')}
                        className="civic-btn-danger text-xs"
                      >
                        Reject
                      </button>
                      {selectedApp.restoration?.inspector_verified && selectedApp.status !== 'closed' && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleCloseApp}
                          className="civic-btn-primary bg-navy-900 hover:bg-navy-800 text-xs ml-auto"
                        >
                          Verify Restoration &amp; Close Permit
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Restoration Status Box */}
                  {selectedApp.restoration && (
                    <div className="p-3.5 rounded bg-teal-50/70 border border-teal-200 text-xs space-y-1">
                      <div className="flex items-center justify-between font-semibold text-teal-900">
                        <span>Restoration Record ({selectedApp.restoration.surface_restored_type})</span>
                        <StatusBadge status={selectedApp.restoration.corporation_status} />
                      </div>
                      <p className="text-slate-700">Contractor: {selectedApp.restoration.contractor_remarks}</p>
                      {selectedApp.restoration.inspector_comments && (
                        <p className="text-teal-900">
                          Inspector Verification ({selectedApp.restoration.inspector_verified ? 'PASSED' : 'REWORK'}):{' '}
                          {selectedApp.restoration.inspector_comments}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Assign Field Inspector Card */}
                <div className="civic-card p-5">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
                    <UserCheck className="h-4 w-4 text-blue-700" />
                    Assign Field Inspector
                  </h3>
                  <form onSubmit={handleAssignInspector} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Field Inspector</label>
                      <select
                        value={selectedInspectorId}
                        onChange={(e) => setSelectedInspectorId(e.target.value)}
                        className="civic-input"
                      >
                        {inspectors.map((ins) => (
                          <option key={ins.id} value={ins.id}>
                            {ins.full_name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Inspection Type</label>
                      <select
                        value={inspectType}
                        onChange={(e) => setInspectType(e.target.value as typeof inspectType)}
                        className="civic-input"
                      >
                        <option value="discrepancy_verification">Discrepancy Verification</option>
                        <option value="restoration_verification">Restoration Verification</option>
                        <option value="routine">Routine Site Check</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Instructions</label>
                      <input
                        value={inspectInstructions}
                        onChange={(e) => setInspectInstructions(e.target.value)}
                        className="civic-input"
                        placeholder="Measure trench & check barricading"
                      />
                    </div>
                    <div className="sm:col-span-3 flex justify-end">
                      <button type="submit" disabled={submitting} className="civic-btn-primary text-xs">
                        <ClipboardList className="h-4 w-4" />
                        Assign Inspector
                      </button>
                    </div>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DISCREPANCY ALERTS */}
      {tab === 'discrepancies' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              <strong>Governance Policy:</strong> System-generated discrepancy alerts flag numerical variance between approved and contractor-reported dimensions for <strong>human officer review and field verification</strong>. They do not constitute automatic proof of a legal violation.
            </span>
          </div>

          <div className="civic-card p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Review Notes for Next Action</label>
                <input
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="civic-input"
                  placeholder="Enter officer review remarks..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Inspector to Assign</label>
                <select
                  value={selectedInspectorId}
                  onChange={(e) => setSelectedInspectorId(e.target.value)}
                  className="civic-input"
                >
                  {inspectors.map((i) => (
                    <option key={i.id} value={i.id}>{i.full_name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {discrepancies.length === 0 ? (
              <div className="civic-card p-6 text-sm text-slate-500 text-center">No discrepancy alerts recorded.</div>
            ) : (
              discrepancies.map((d) => (
                <div key={d.id} className="civic-card p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-red-700">{d.alert_code}</span>
                        <StatusBadge status={d.severity} />
                        <StatusBadge status={d.status} />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-1">
                        {d.application_number} — {d.road_name} ({d.contractor_name})
                      </h3>
                    </div>
                    <div className="text-right text-xs">
                      <div className="font-semibold text-red-700">
                        Approved: {d.approved_value}m → Reported: {d.reported_value}m (+{d.variance_percent}%)
                      </div>
                      <div className="text-slate-500">{new Date(d.created_at).toLocaleString()}</div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded border border-slate-200">{d.system_note}</p>
                  {d.officer_review_notes && (
                    <div className="text-xs text-slate-700">
                      <strong>Officer Notes:</strong> {d.officer_review_notes}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      disabled={submitting}
                      onClick={() => handleReviewDiscrepancy(d.id, 'inspector_assigned')}
                      className="civic-btn-primary text-xs"
                    >
                      Assign Field Inspector
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleReviewDiscrepancy(d.id, 'resolved_with_amendment')}
                      className="civic-btn-secondary text-xs"
                    >
                      Resolve with Permit Amendment
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleReviewDiscrepancy(d.id, 'penalty_recommended')}
                      className="civic-btn-danger text-xs"
                    >
                      Recommend Penalty Review
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CITIZEN COMPLAINTS */}
      {tab === 'complaints' && (
        <div className="space-y-4">
          <div className="civic-card p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Resolution / Action Notes</label>
              <input
                value={complaintNotes}
                onChange={(e) => setComplaintNotes(e.target.value)}
                className="civic-input"
                placeholder="Enter resolution update for citizen..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Inspector for Site Verification</label>
              <select
                value={selectedInspectorId}
                onChange={(e) => setSelectedInspectorId(e.target.value)}
                className="civic-input"
              >
                {inspectors.map((i) => (
                  <option key={i.id} value={i.id}>{i.full_name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            {complaints.map((c) => (
              <div key={c.id} className="civic-card p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-blue-800">{c.complaint_number}</span>
                    <StatusBadge status={c.status} />
                    <span className="text-xs text-slate-500 capitalize">{c.category.replace(/_/g, ' ')}</span>
                  </div>
                  <span className="text-xs text-slate-500">{new Date(c.created_at).toLocaleString()}</span>
                </div>
                <div className="text-sm font-semibold text-slate-900">{c.location_description}</div>
                <p className="text-xs text-slate-700">{c.description}</p>
                {c.resolution_notes && (
                  <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 p-2.5 rounded">
                    <strong>Resolution Notes:</strong> {c.resolution_notes}
                  </div>
                )}
                {c.status !== 'closed' && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      disabled={submitting}
                      onClick={() => handleComplaintAction(c.id, 'inspector_assigned', true)}
                      className="civic-btn-primary text-xs"
                    >
                      Assign Inspector
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleComplaintAction(c.id, 'resolved')}
                      className="civic-btn-secondary text-xs"
                    >
                      Mark Resolved
                    </button>
                    <button
                      disabled={submitting}
                      onClick={() => handleComplaintAction(c.id, 'closed')}
                      className="civic-btn-secondary text-xs"
                    >
                      Close Complaint
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT TRAIL */}
      {tab === 'audit' && (
        <div className="civic-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-800">
                    {log.actor_name || 'System'} <span className="text-slate-400">({log.actor_role})</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-blue-800">{log.action}</td>
                  <td className="px-4 py-2.5 text-slate-600">{log.entity_type}</td>
                  <td className="px-4 py-2.5 text-slate-600 font-mono text-[11px] max-w-xs truncate">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
