import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  MapPin,
  MessageSquarePlus,
  Search,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiRequest, uploadFile } from '../lib/api'
import { Complaint } from '../types'
import { InteractiveMap, MapExcavationItem } from '../components/InteractiveMap'
import { StatusBadge } from '../components/StatusBadge'

interface PublicExcavation extends MapExcavationItem {
  road_segment_id?: string | null
  proposed_start_date: string
  proposed_completion_date: string
  public_photos: string[]
  restoration_status?: {
    surface_restored_type: string
    inspector_verified?: boolean | null
    corporation_status: string
  } | null
}

export function CitizenPortalPage() {
  const { user } = useAuth()
  const [phaseFilter, setPhaseFilter] = useState<string>('')
  const [excavations, setExcavations] = useState<PublicExcavation[]>([])
  const [myComplaints, setMyComplaints] = useState<Complaint[]>([])
  const [loading, setLoading] = useState(true)

  // Complaint submission form
  const [citizenName, setCitizenName] = useState(user?.full_name || '')
  const [citizenContact, setCitizenContact] = useState(user?.phone || '')
  const [category, setCategory] = useState('unrestored_road')
  const [locationDesc, setLocationDesc] = useState('')
  const [description, setDescription] = useState('')
  const [latitude, setLatitude] = useState('12.9765')
  const [longitude, setLongitude] = useState('77.6409')
  const [photoUrls, setPhotoUrls] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submittedCmp, setSubmittedCmp] = useState<Complaint | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Track complaint by number
  const [trackQuery, setTrackQuery] = useState('CMP-2026-0001')
  const [trackedCmp, setTrackedCmp] = useState<Complaint | null>(null)
  const [trackError, setTrackError] = useState<string | null>(null)

  const loadPublic = async () => {
    setLoading(true)
    try {
      const url = phaseFilter ? `/public/excavations?phase=${phaseFilter}` : '/public/excavations'
      const res = await apiRequest<{ excavations: PublicExcavation[] }>(url)
      setExcavations(res.excavations)
      if (user?.role === 'citizen') {
        const cmpRes = await apiRequest<{ complaints: Complaint[] }>('/complaints')
        setMyComplaints(cmpRes.complaints)
      }
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPublic()
  }, [phaseFilter, user?.id])

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const res = await uploadFile(file)
      setPhotoUrls((prev) => [...prev, res.file_url])
    } catch {
      // ignore
    }
    e.target.value = ''
  }

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const res = await apiRequest<{ complaint: Complaint }>('/complaints', {
        method: 'POST',
        body: JSON.stringify({
          citizen_name: citizenName,
          citizen_contact: citizenContact || undefined,
          category,
          location_description: locationDesc,
          description,
          latitude: Number(latitude),
          longitude: Number(longitude),
          photo_urls: photoUrls,
        }),
      })
      setSubmittedCmp(res.complaint)
      setTrackQuery(res.complaint.complaint_number)
      setLocationDesc('')
      setDescription('')
      setPhotoUrls([])
      await loadPublic()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit complaint')
    } finally {
      setSubmitting(false)
    }
  }

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault()
    setTrackError(null)
    setTrackedCmp(null)
    try {
      const res = await apiRequest<{ complaint: Complaint }>(
        `/complaints/track/${encodeURIComponent(trackQuery.trim())}`
      )
      setTrackedCmp(res.complaint)
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Complaint not found')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Public Citizen Portal &amp; Road Disruption Monitor</h1>
          <p className="text-sm text-slate-600">
            Track planned, active, and completed road works in your neighborhood, report safety issues, and explore road excavation history.
          </p>
        </div>
        <Link to="/passport" className="civic-btn-secondary text-xs">
          <BookOpen className="h-4 w-4" />
          View Digital Excavation Passport
        </Link>
      </div>

      {/* Public Map */}
      <div className="civic-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Public Road Works Map</h2>
          <div className="flex gap-1.5">
            {[
              { id: '', label: 'All' },
              { id: 'planned', label: 'Planned' },
              { id: 'active', label: 'Active' },
              { id: 'completed', label: 'Completed' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPhaseFilter(p.id)}
                className={`px-3 py-1 rounded text-xs font-medium border transition ${
                  phaseFilter === p.id
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <InteractiveMap
          excavations={excavations}
          showUtilities={false}
          showComplaints={false}
          heightClass="h-[340px]"
        />
      </div>

      {/* Road Disruptions List */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Public Road Excavation Notices ({excavations.length})
        </h2>
        {loading ? (
          <div className="civic-card p-6 text-sm text-slate-500">Loading road notices...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {excavations.map((e) => (
              <div key={e.id} className="civic-card p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-blue-800">{e.application_number}</span>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={e.phase} />
                    <StatusBadge status={e.traffic_impact} label={`${e.traffic_impact} impact`} />
                  </div>
                </div>
                <div className="text-sm font-bold text-slate-900">{e.road_name}</div>
                <p className="text-xs text-slate-600 flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  {e.location_description}
                </p>
                <p className="text-xs text-slate-700">{e.public_disruption_summary || e.purpose}</p>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {e.proposed_start_date} to {e.proposed_completion_date} · {e.excavation_length_m}m
                  </span>
                  {e.road_segment_id && (
                    <Link
                      to={`/passport?segment=${e.road_segment_id}`}
                      className="text-blue-700 hover:underline font-medium"
                    >
                      Road History →
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Submit Complaint & Track Complaint Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 civic-card p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-blue-700" />
            Report an Excavation or Road Safety Issue
          </h2>

          {submittedCmp && (
            <div className="p-3.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <strong>Complaint Registered: {submittedCmp.complaint_number}</strong>
                <p className="mt-0.5">Save this ID to track inspection and resolution progress.</p>
              </div>
            </div>
          )}
          {error && (
            <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> {error}
            </div>
          )}

          <form onSubmit={handleSubmitComplaint} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Your Name *</label>
                <input required value={citizenName} onChange={(e) => setCitizenName(e.target.value)} className="civic-input" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone / Email (Optional)</label>
                <input value={citizenContact} onChange={(e) => setCitizenContact(e.target.value)} className="civic-input" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Issue Category *</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="civic-input">
                  <option value="unrestored_road">Unrestored / Sunken Road Patch</option>
                  <option value="unsafe_barricading">Unsafe or Missing Barricading</option>
                  <option value="waterlogging_or_debris">Waterlogging or Construction Debris</option>
                  <option value="unauthorized_digging">Suspected Unauthorized Digging</option>
                  <option value="traffic_obstruction">Severe Traffic Obstruction</option>
                  <option value="utility_damage">Exposed / Damaged Cable or Pipe</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location / Landmark *</label>
                <input
                  required
                  value={locationDesc}
                  onChange={(e) => setLocationDesc(e.target.value)}
                  className="civic-input"
                  placeholder="e.g., 100 Feet Road near 12th Main"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
                <input type="number" step="any" value={latitude} onChange={(e) => setLatitude(e.target.value)} className="civic-input" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
                <input type="number" step="any" value={longitude} onChange={(e) => setLongitude(e.target.value)} className="civic-input" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="civic-input"
                placeholder="Describe the hazard or restoration defect..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="civic-btn-secondary text-xs cursor-pointer">
                <Camera className="h-4 w-4" />
                Attach Photo ({photoUrls.length})
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
              </label>
              <button type="submit" disabled={submitting} className="civic-btn-primary">
                {submitting ? 'Submitting...' : 'Submit Citizen Complaint'}
              </button>
            </div>
          </form>
        </div>

        {/* Track Complaint Panel */}
        <div className="lg:col-span-5 space-y-5">
          <div className="civic-card p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Search className="h-4 w-4 text-blue-700" />
              Track Complaint Status
            </h2>
            <form onSubmit={handleTrack} className="flex gap-2">
              <input
                value={trackQuery}
                onChange={(e) => setTrackQuery(e.target.value)}
                className="civic-input"
                placeholder="Enter Complaint ID (e.g., CMP-2026-0001)"
              />
              <button type="submit" className="civic-btn-primary shrink-0">
                Track
              </button>
            </form>

            {trackError && <div className="text-xs text-red-700">{trackError}</div>}

            {trackedCmp && (
              <div className="p-4 rounded bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-blue-800">{trackedCmp.complaint_number}</span>
                  <StatusBadge status={trackedCmp.status} />
                </div>
                <div className="font-semibold text-slate-900 capitalize">
                  {trackedCmp.category.replace(/_/g, ' ')} — {trackedCmp.location_description}
                </div>
                <p className="text-slate-700">{trackedCmp.description}</p>
                {trackedCmp.resolution_notes && (
                  <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                    <strong>Resolution Update:</strong> {trackedCmp.resolution_notes}
                  </div>
                )}
                <div className="text-[11px] text-slate-500">
                  Filed: {new Date(trackedCmp.created_at).toLocaleString()}
                </div>
              </div>
            )}
          </div>

          {myComplaints.length > 0 && (
            <div className="civic-card p-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                My Submitted Complaints ({myComplaints.length})
              </h3>
              <div className="space-y-2">
                {myComplaints.map((c) => (
                  <div key={c.id} className="p-3 rounded border border-slate-200 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-blue-800">{c.complaint_number}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="font-medium text-slate-800 mt-1">{c.location_description}</div>
                    {c.resolution_notes && <div className="text-emerald-700 mt-1">{c.resolution_notes}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
