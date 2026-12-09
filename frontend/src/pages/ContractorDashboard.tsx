import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FilePlus2,
  FileText,
  MapPin,
  Ruler,
  Upload,
  Wrench,
} from 'lucide-react'
import { apiRequest, uploadFile } from '../lib/api'
import { ExcavationApplication } from '../types'
import { StatusBadge } from '../components/StatusBadge'

export function ContractorDashboard() {
  const [applications, setApplications] = useState<ExcavationApplication[]>([])
  const [selected, setSelected] = useState<ExcavationApplication | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null)

  // Monitoring update form state
  const [stage, setStage] = useState<'before' | 'during' | 'after' | 'completion'>('during')
  const [progress, setProgress] = useState(50)
  const [actualLength, setActualLength] = useState('')
  const [actualWidth, setActualWidth] = useState('')
  const [actualDepth, setActualDepth] = useState('')
  const [gpsLat, setGpsLat] = useState('')
  const [gpsLng, setGpsLng] = useState('')
  const [updateNotes, setUpdateNotes] = useState('')
  const [photoUrls, setPhotoUrls] = useState<string[]>([])
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  // Restoration form state
  const [surfaceType, setSurfaceType] = useState('Bituminous Macadam (Asphalt)')
  const [compactionNotes, setCompactionNotes] = useState('')
  const [restorationRemarks, setRestorationRemarks] = useState('')
  const [restorationPhotos, setRestorationPhotos] = useState<string[]>([])

  // Document upload
  const [docType, setDocType] = useState('work_order')
  const [submitting, setSubmitting] = useState(false)

  const loadApplications = async (keepSelectedId?: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await apiRequest<{ applications: ExcavationApplication[] }>('/applications')
      setApplications(res.applications)
      if (keepSelectedId) {
        const found = res.applications.find((a) => a.id === keepSelectedId)
        setSelected(found || res.applications[0] || null)
      } else if (!selected && res.applications.length > 0) {
        setSelected(res.applications[0])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load applications')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadApplications()
  }, [])

  useEffect(() => {
    if (selected) {
      setGpsLat(String(selected.latitude))
      setGpsLng(String(selected.longitude))
      setActualLength(String(selected.excavation_length_m))
      setActualWidth(String(selected.excavation_width_m))
      setActualDepth(String(selected.excavation_depth_m))
    }
  }, [selected?.id])

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'update' | 'restoration') => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingPhoto(true)
    try {
      const res = await uploadFile(file)
      if (target === 'update') setPhotoUrls((prev) => [...prev, res.file_url])
      else setRestorationPhotos((prev) => [...prev, res.file_url])
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Upload failed' })
    } finally {
      setUploadingPhoto(false)
      e.target.value = ''
    }
  }

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !selected) return
    setUploadingPhoto(true)
    try {
      const formData = new FormData()
      formData.append('document_type', docType)
      formData.append('file', file)
      await apiRequest(`/applications/${selected.id}/documents`, { method: 'POST', body: formData })
      setFeedback({ type: 'success', text: `Uploaded ${file.name} successfully.` })
      await loadApplications(selected.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Document upload failed' })
    } finally {
      setUploadingPhoto(false)
      e.target.value = ''
    }
  }

  const handleMonitoringSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    setSubmitting(true)
    setFeedback(null)
    try {
      const res = await apiRequest<{ discrepancies_detected: { alert_code: string; variance_percent: number }[] }>(
        `/monitoring/applications/${selected.id}/updates`,
        {
          method: 'POST',
          body: JSON.stringify({
            stage,
            progress_percent: Number(progress),
            actual_length_m: actualLength ? Number(actualLength) : null,
            actual_width_m: actualWidth ? Number(actualWidth) : null,
            actual_depth_m: actualDepth ? Number(actualDepth) : null,
            gps_latitude: Number(gpsLat || selected.latitude),
            gps_longitude: Number(gpsLng || selected.longitude),
            photo_urls: photoUrls.length > 0 ? photoUrls : ['https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800'],
            notes: updateNotes,
          }),
        }
      )
      if (res.discrepancies_detected.length > 0) {
        const codes = res.discrepancies_detected.map((d) => `${d.alert_code} (+${d.variance_percent}%)`).join(', ')
        setFeedback({
          type: 'warning',
          text: `Progress update recorded. System generated discrepancy alert(s) for officer review: ${codes}.`,
        })
      } else {
        setFeedback({ type: 'success', text: 'Excavation progress update submitted successfully.' })
      }
      setUpdateNotes('')
      setPhotoUrls([])
      await loadApplications(selected.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to submit update' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleRestorationSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    setSubmitting(true)
    setFeedback(null)
    try {
      await apiRequest(`/restoration/applications/${selected.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          surface_restored_type: surfaceType,
          compaction_notes: compactionNotes,
          contractor_remarks: restorationRemarks,
          contractor_photo_urls:
            restorationPhotos.length > 0
              ? restorationPhotos
              : ['https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800'],
        }),
      })
      setFeedback({
        type: 'success',
        text: 'Restoration evidence submitted and final inspection requested.',
      })
      setCompactionNotes('')
      setRestorationRemarks('')
      setRestorationPhotos([])
      await loadApplications(selected.id)
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to submit restoration' })
    } finally {
      setSubmitting(false)
    }
  }

  const activeCount = applications.filter((a) =>
    ['approved', 'in_progress', 'discrepancy_flagged', 'restoration_submitted', 'restoration_verified'].includes(a.status)
  ).length
  const pendingCount = applications.filter((a) =>
    ['pending_utility_clearance', 'pending_municipal_review', 'corrections_requested'].includes(a.status)
  ).length
  const flaggedCount = applications.filter((a) => a.status === 'discrepancy_flagged').length
  const closedCount = applications.filter((a) => ['completed', 'closed'].includes(a.status)).length

  const canMonitor =
    selected && ['approved', 'in_progress', 'discrepancy_flagged', 'restoration_submitted'].includes(selected.status)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Contractor Operations Dashboard</h1>
          <p className="text-sm text-slate-600">
            Submit excavation permits, track utility clearances, report field dimensions, and request restoration sign-off.
          </p>
        </div>
        <Link to="/contractor/new" className="civic-btn-primary">
          <FilePlus2 className="h-4 w-4" />
          Submit New Application
        </Link>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Applications', value: applications.length, tone: 'text-slate-900' },
          { label: 'Pending Clearances / Review', value: pendingCount, tone: 'text-amber-700' },
          { label: 'Active Excavations', value: activeCount, tone: 'text-blue-700' },
          { label: 'Flagged / Closed', value: `${flaggedCount} / ${closedCount}`, tone: 'text-slate-800' },
        ].map((kpi) => (
          <div key={kpi.label} className="civic-card p-4">
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className={`text-2xl font-bold mt-1 ${kpi.tone}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {error && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>}
      {feedback && (
        <div
          className={`p-3 rounded border text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Applications List */}
        <div className="lg:col-span-5 civic-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700">My Applications</h2>
            <span className="text-xs text-slate-500">{applications.length} records</span>
          </div>
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading applications...</div>
          ) : applications.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 text-center">
              No applications submitted yet. Click &ldquo;Submit New Application&rdquo; to begin.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
              {applications.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    setSelected(app)
                    setFeedback(null)
                  }}
                  className={`w-full text-left p-4 hover:bg-slate-50 transition ${
                    selected?.id === app.id ? 'bg-blue-50/60 border-l-4 border-l-blue-700' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-blue-800">{app.application_number}</span>
                    <StatusBadge status={app.status} />
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-1">{app.road_name}</div>
                  <div className="text-xs text-slate-600 mt-0.5 line-clamp-1">{app.purpose}</div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      Approved: {app.excavation_length_m}m × {app.excavation_width_m}m × {app.excavation_depth_m}m
                    </span>
                    <span>{app.proposed_start_date}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Selected Application Details & Actions */}
        <div className="lg:col-span-7 space-y-5">
          {!selected ? (
            <div className="civic-card p-8 text-center text-sm text-slate-500">
              Select an application to view details, upload documents, submit field progress, or request restoration verification.
            </div>
          ) : (
            <>
              {/* Overview Card */}
              <div className="civic-card p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-blue-800">
                        {selected.application_number}
                      </span>
                      <StatusBadge status={selected.status} />
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 mt-1">{selected.road_name}</h2>
                    <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {selected.location_description} ({selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)})
                    </p>
                  </div>
                  <div className="text-right text-xs text-slate-600">
                    <div>Schedule: {selected.proposed_start_date} to {selected.proposed_completion_date}</div>
                    <div className="font-medium text-slate-800 mt-1">
                      Approved: {selected.excavation_length_m}m L · {selected.excavation_width_m}m W · {selected.excavation_depth_m}m D
                    </div>
                  </div>
                </div>

                {selected.municipal_remarks && (
                  <div className="p-3 rounded bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">Municipal Remarks:</span> {selected.municipal_remarks}
                  </div>
                )}

                {/* Utility Clearances */}
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Utility Department Clearances
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {selected.utility_clearances.map((clr) => (
                      <div key={clr.id} className="p-3 rounded border border-slate-200 bg-slate-50/70 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">{clr.department}</span>
                          <StatusBadge status={clr.status} />
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          Data Confidence: <strong className="uppercase">{clr.utility_data_confidence}</strong>
                        </div>
                        {clr.conditions && (
                          <div className="mt-1 text-[11px] text-amber-800">Conditions: {clr.conditions}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Discrepancies if any */}
                {selected.discrepancies.length > 0 && (
                  <div className="p-3.5 rounded bg-red-50 border border-red-200 space-y-2">
                    <div className="text-xs font-semibold text-red-900 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" />
                      Active Discrepancy Alerts ({selected.discrepancies.length})
                    </div>
                    {selected.discrepancies.map((d) => (
                      <div key={d.id} className="text-xs text-red-800 bg-white/80 p-2.5 rounded border border-red-100">
                        <div className="flex items-center justify-between font-medium">
                          <span>
                            {d.alert_code} — Approved {d.approved_value}m vs Reported {d.reported_value}m (+{d.variance_percent}%)
                          </span>
                          <StatusBadge status={d.status} />
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">{d.system_note}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Supporting Documents Upload */}
                <div className="pt-2 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Supporting Documents ({selected.documents.length})
                    </h3>
                    <div className="flex items-center gap-2">
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                      >
                        <option value="work_order">Work Order</option>
                        <option value="route_map">Route Map</option>
                        <option value="traffic_plan">Traffic Plan</option>
                        <option value="site_photo_before">Site Photo (Before)</option>
                      </select>
                      <label className="civic-btn-secondary text-xs py-1 px-2.5 cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        Upload
                        <input type="file" className="hidden" onChange={handleDocUpload} disabled={uploadingPhoto} />
                      </label>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.documents.map((doc) => (
                      <a
                        key={doc.id}
                        href={doc.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-xs text-slate-700"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {doc.file_name}
                      </a>
                    ))}
                  </div>
                </div>
              </div>

              {/* Monitoring & Actual Dimensions Form */}
              {canMonitor && (
                <div className="civic-card p-5">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
                    <Ruler className="h-4 w-4 text-blue-700" />
                    Submit Excavation Progress &amp; Actual Dimensions
                  </h3>
                  <form onSubmit={handleMonitoringSubmit} className="space-y-3.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Stage</label>
                        <select
                          value={stage}
                          onChange={(e) => setStage(e.target.value as 'before' | 'during' | 'after' | 'completion')}
                          className="civic-input"
                        >
                          <option value="before">Before</option>
                          <option value="during">During</option>
                          <option value="after">After</option>
                          <option value="completion">Completion</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Progress (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={progress}
                          onChange={(e) => setProgress(Number(e.target.value))}
                          className="civic-input"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">GPS Latitude</label>
                        <input
                          type="number"
                          step="any"
                          value={gpsLat}
                          onChange={(e) => setGpsLat(e.target.value)}
                          className="civic-input"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">GPS Longitude</label>
                        <input
                          type="number"
                          step="any"
                          value={gpsLng}
                          onChange={(e) => setGpsLng(e.target.value)}
                          className="civic-input"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Actual Length (m) <span className="text-slate-400">Appr: {selected.excavation_length_m}</span>
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={actualLength}
                          onChange={(e) => setActualLength(e.target.value)}
                          className="civic-input"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Actual Width (m) <span className="text-slate-400">Appr: {selected.excavation_width_m}</span>
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={actualWidth}
                          onChange={(e) => setActualWidth(e.target.value)}
                          className="civic-input"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Actual Depth (m) <span className="text-slate-400">Appr: {selected.excavation_depth_m}</span>
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={actualDepth}
                          onChange={(e) => setActualDepth(e.target.value)}
                          className="civic-input"
                        />
                      </div>
                    </div>

                    {Number(actualLength) > selected.excavation_length_m && (
                      <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        Reported length ({actualLength}m) exceeds approved length ({selected.excavation_length_m}m). Submitting will automatically generate a discrepancy alert for Municipal Officer review.
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Progress Notes</label>
                      <textarea
                        rows={2}
                        value={updateNotes}
                        onChange={(e) => setUpdateNotes(e.target.value)}
                        className="civic-input"
                        placeholder="Describe excavation progress, obstructions, or safety measures..."
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="civic-btn-secondary text-xs cursor-pointer">
                        <Camera className="h-4 w-4" />
                        {uploadingPhoto ? 'Uploading...' : `Attach Site Photo (${photoUrls.length})`}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(e, 'update')} />
                      </label>
                      <button type="submit" disabled={submitting} className="civic-btn-primary">
                        {submitting ? 'Submitting...' : 'Submit Progress Report'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Restoration Submission Card */}
              {canMonitor && (
                <div className="civic-card p-5">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
                    <Wrench className="h-4 w-4 text-teal-700" />
                    Submit Road Restoration Evidence &amp; Request Final Inspection
                  </h3>
                  <form onSubmit={handleRestorationSubmit} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Surface Restored Type</label>
                        <select
                          value={surfaceType}
                          onChange={(e) => setSurfaceType(e.target.value)}
                          className="civic-input"
                        >
                          <option>Bituminous Macadam (Asphalt)</option>
                          <option>Concrete / White-Topped</option>
                          <option>Interlocking Paver Blocks</option>
                          <option>Granular Sub-Base + Shoulder</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Compaction Method</label>
                        <input
                          value={compactionNotes}
                          onChange={(e) => setCompactionNotes(e.target.value)}
                          className="civic-input"
                          placeholder="e.g., Vibratory roller & layered backfill"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Completion &amp; Restoration Remarks</label>
                      <textarea
                        rows={2}
                        required
                        value={restorationRemarks}
                        onChange={(e) => setRestorationRemarks(e.target.value)}
                        className="civic-input"
                        placeholder="Confirm debris removal, barricading clearance, and surface finish..."
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="civic-btn-secondary text-xs cursor-pointer">
                        <Camera className="h-4 w-4" />
                        Attach Restoration Photo ({restorationPhotos.length})
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handlePhotoUpload(e, 'restoration')}
                        />
                      </label>
                      <button type="submit" disabled={submitting} className="civic-btn-primary bg-teal-700 hover:bg-teal-800">
                        Submit Restoration &amp; Request Final Inspection
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Progress Updates History */}
              {selected.updates.length > 0 && (
                <div className="civic-card p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                    Submitted Progress Updates ({selected.updates.length})
                  </h3>
                  <div className="space-y-2.5">
                    {selected.updates.map((u) => (
                      <div key={u.id} className="p-3 rounded border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={u.stage} />
                            <span className="font-semibold text-slate-800">{u.progress_percent}% Complete</span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-500">{new Date(u.captured_at).toLocaleString()}</span>
                          </div>
                          {u.notes && <p className="text-slate-600 mt-1">{u.notes}</p>}
                        </div>
                        <div className="text-right font-mono text-[11px] text-slate-700 shrink-0">
                          <div>Actual: {u.actual_length_m ?? '-'}m L × {u.actual_width_m ?? '-'}m W × {u.actual_depth_m ?? '-'}m D</div>
                          <div className="text-slate-400">GPS: {u.gps_latitude.toFixed(4)}, {u.gps_longitude.toFixed(4)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
