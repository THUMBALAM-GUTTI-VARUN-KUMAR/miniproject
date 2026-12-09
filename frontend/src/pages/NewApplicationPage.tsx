import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, CheckCircle2, FilePlus2, Upload } from 'lucide-react'
import { apiRequest, uploadFile } from '../lib/api'
import { RoadSegment } from '../types'

const UTILITY_OPTIONS = ['BESCOM', 'BWSSB', 'GAIL Gas', 'Telecom']

export function NewApplicationPage() {
  const navigate = useNavigate()
  const [segments, setSegments] = useState<RoadSegment[]>([])
  const [roadSegmentId, setRoadSegmentId] = useState('')
  const [roadName, setRoadName] = useState('100 Feet Road, Indiranagar')
  const [locationDesc, setLocationDesc] = useState('')
  const [wardNumber, setWardNumber] = useState('Ward 80')
  const [latitude, setLatitude] = useState('12.9765')
  const [longitude, setLongitude] = useState('77.6409')
  const [purpose, setPurpose] = useState('')
  const [lengthM, setLengthM] = useState('10')
  const [widthM, setWidthM] = useState('0.8')
  const [depthM, setDepthM] = useState('1.2')
  const [startDate, setStartDate] = useState('2026-12-12')
  const [endDate, setEndDate] = useState('2026-12-20')
  const [selectedDepts, setSelectedDepts] = useState<string[]>(['BESCOM', 'BWSSB'])
  const [trafficImpact, setTrafficImpact] = useState<'low' | 'moderate' | 'high'>('moderate')
  const [publicSummary, setPublicSummary] = useState('')
  const [docs, setDocs] = useState<{ document_type: string; file_name: string; file_url: string }[]>([])
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiRequest<{ road_segments: RoadSegment[] }>('/public/road-segments')
      .then((res) => setSegments(res.road_segments))
      .catch(() => {})
  }, [])

  const handleSegmentPick = (segId: string) => {
    setRoadSegmentId(segId)
    const seg = segments.find((s) => s.id === segId)
    if (seg) {
      setRoadName(seg.road_name)
      setWardNumber(seg.ward_number || '')
      setLatitude(String(seg.start_lat))
      setLongitude(String(seg.start_lng))
    }
  }

  const toggleDept = (dept: string) => {
    setSelectedDepts((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    )
  }

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>, docType: string) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadFile(file)
      setDocs((prev) => [...prev, { document_type: docType, file_name: res.file_name, file_url: res.file_url }])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (selectedDepts.length === 0) {
      setError('Select at least one utility department for clearance.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await apiRequest('/applications', {
        method: 'POST',
        body: JSON.stringify({
          road_segment_id: roadSegmentId || null,
          road_name: roadName,
          location_description: locationDesc,
          ward_number: wardNumber || null,
          latitude: Number(latitude),
          longitude: Number(longitude),
          purpose,
          excavation_length_m: Number(lengthM),
          excavation_width_m: Number(widthM),
          excavation_depth_m: Number(depthM),
          proposed_start_date: startDate,
          proposed_completion_date: endDate,
          utility_departments: selectedDepts,
          traffic_impact: trafficImpact,
          public_disruption_summary: publicSummary || undefined,
          initial_documents: docs,
        }),
      })
      navigate('/contractor')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit application')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/contractor')} className="civic-btn-secondary px-2.5 py-1.5 text-xs">
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Submit New Excavation Application</h1>
          <p className="text-xs text-slate-600">
            Clearance requests will be automatically routed to selected utility departments before Municipal Corporation final review.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="civic-card p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Select Registered Road Segment (Links to Digital Excavation Passport)
            </label>
            <select
              value={roadSegmentId}
              onChange={(e) => handleSegmentPick(e.target.value)}
              className="civic-input"
            >
              <option value="">— Custom / Select Road Segment —</option>
              {segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.segment_code} — {s.road_name} ({s.locality})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Road Name *</label>
            <input required value={roadName} onChange={(e) => setRoadName(e.target.value)} className="civic-input" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ward Number</label>
            <input value={wardNumber} onChange={(e) => setWardNumber(e.target.value)} className="civic-input" />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Exact Location / Landmark *</label>
            <input
              required
              value={locationDesc}
              onChange={(e) => setLocationDesc(e.target.value)}
              className="civic-input"
              placeholder="e.g., East footpath near 12th Main Junction, opposite metro pillar 42"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GPS Latitude *</label>
            <input type="number" step="any" required value={latitude} onChange={(e) => setLatitude(e.target.value)} className="civic-input" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GPS Longitude *</label>
            <input type="number" step="any" required value={longitude} onChange={(e) => setLongitude(e.target.value)} className="civic-input" />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Purpose of Excavation *</label>
            <input
              required
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="civic-input"
              placeholder="e.g., 10 metres OFC telecom cable duct laying"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Length (metres) *</label>
            <input type="number" step="0.1" min="0.1" required value={lengthM} onChange={(e) => setLengthM(e.target.value)} className="civic-input" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Width (metres) *</label>
            <input type="number" step="0.1" min="0.1" required value={widthM} onChange={(e) => setWidthM(e.target.value)} className="civic-input" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Depth (metres) *</label>
            <input type="number" step="0.1" min="0.1" required value={depthM} onChange={(e) => setDepthM(e.target.value)} className="civic-input" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Proposed Start Date *</label>
            <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="civic-input" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Proposed Completion Date *</label>
            <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="civic-input" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Expected Traffic Impact</label>
            <select
              value={trafficImpact}
              onChange={(e) => setTrafficImpact(e.target.value as 'low' | 'moderate' | 'high')}
              className="civic-input"
            >
              <option value="low">Low (Footpath / Shoulder)</option>
              <option value="moderate">Moderate (Partial Lane)</option>
              <option value="high">High (Major Carriageway)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            Utility Departments Involved (Clearance Required) *
          </label>
          <div className="flex flex-wrap gap-2">
            {UTILITY_OPTIONS.map((dept) => {
              const active = selectedDepts.includes(dept)
              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() => toggleDept(dept)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium border transition ${
                    active
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {dept}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Public Road Disruption Notice (Shown on Citizen Portal)
          </label>
          <textarea
            rows={2}
            value={publicSummary}
            onChange={(e) => setPublicSummary(e.target.value)}
            className="civic-input"
            placeholder="Brief public-safe summary of expected lane restriction and timings..."
          />
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <label className="block text-xs font-medium text-slate-700">Supporting Documents &amp; Pre-Excavation Site Photos</label>
          <div className="flex flex-wrap gap-2">
            <label className="civic-btn-secondary text-xs cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Attach Work Order / PDF
              <input type="file" className="hidden" onChange={(e) => handleFileAttach(e, 'work_order')} disabled={uploading} />
            </label>
            <label className="civic-btn-secondary text-xs cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Attach Before-Site Photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileAttach(e, 'site_photo_before')} disabled={uploading} />
            </label>
          </div>
          {docs.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {docs.map((d, idx) => (
                <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {d.file_name}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 flex justify-end gap-3">
          <button type="button" onClick={() => navigate('/contractor')} className="civic-btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="civic-btn-primary">
            <FilePlus2 className="h-4 w-4" />
            {submitting ? 'Submitting Application...' : 'Submit Excavation Application'}
          </button>
        </div>
      </form>
    </div>
  )
}
