import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BookOpen, Calendar, CheckCircle2, MapPin, MessageSquareWarning, Ruler } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { RoadSegment } from '../types'
import { StatusBadge } from '../components/StatusBadge'

interface PassportData {
  road_segment: RoadSegment
  summary: {
    total_excavations: number
    completed_excavations: number
    active_excavations: number
    total_complaints: number
  }
  excavations: {
    id: string
    application_number: string
    contractor_name: string
    location_description: string
    purpose: string
    excavation_length_m: number
    excavation_width_m: number
    excavation_depth_m: number
    proposed_start_date: string
    proposed_completion_date: string
    utility_departments: string[]
    status: string
    reported_actual_dimensions?: {
      actual_length_m?: number
      actual_width_m?: number
      actual_depth_m?: number
      progress_percent: number
      stage: string
    } | null
    utility_clearances: { department: string; status: string; utility_data_confidence: string }[]
    inspections: { compliance_status: string; restoration_verified: boolean; measured_length_m?: number; submitted_at: string }[]
    restoration?: { surface_restored_type: string; inspector_verified?: boolean | null; corporation_status: string; closed_at?: string | null } | null
    public_photos: string[]
  }[]
  complaints: {
    id: string
    complaint_number: string
    category: string
    description: string
    location_description: string
    status: string
    resolution_notes?: string | null
    created_at: string
  }[]
}

export function ExcavationPassportPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [segments, setSegments] = useState<RoadSegment[]>([])
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('segment') || '')
  const [passport, setPassport] = useState<PassportData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest<{ road_segments: RoadSegment[] }>('/public/road-segments')
      .then((res) => {
        setSegments(res.road_segments)
        const initial = searchParams.get('segment') || res.road_segments[0]?.id || ''
        setSelectedId(initial)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!selectedId) return
    setLoading(true)
    apiRequest<PassportData>(`/public/passport/${selectedId}`)
      .then((data) => setPassport(data))
      .catch(() => setPassport(null))
      .finally(() => setLoading(false))
  }, [selectedId])

  const handleSelect = (id: string) => {
    setSelectedId(id)
    setSearchParams({ segment: id })
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-blue-700" />
          Digital Excavation Passport
        </h1>
        <p className="text-sm text-slate-600">
          Location-wise historical record of every road segment: past excavations, approved vs. reported dimensions, utility clearances, inspections, restorations, and citizen complaints.
        </p>
      </div>

      {/* Road Segment Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {segments.map((seg) => (
          <button
            key={seg.id}
            onClick={() => handleSelect(seg.id)}
            className={`text-left p-4 rounded-lg border transition ${
              selectedId === seg.id
                ? 'bg-navy-900 text-white border-navy-900 shadow-sm'
                : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400'
            }`}
          >
            <div className={`text-[11px] font-mono font-semibold ${selectedId === seg.id ? 'text-blue-300' : 'text-blue-700'}`}>
              {seg.segment_code} · {seg.ward_number}
            </div>
            <div className="text-sm font-bold mt-1">{seg.road_name}</div>
            <div className={`text-xs mt-0.5 ${selectedId === seg.id ? 'text-slate-300' : 'text-slate-500'}`}>
              {seg.locality} · {seg.surface_type?.replace(/_/g, ' ')}
            </div>
            <div className={`mt-2 pt-2 border-t text-[11px] flex justify-between ${selectedId === seg.id ? 'border-slate-700 text-slate-300' : 'border-slate-100 text-slate-500'}`}>
              <span>{seg.excavation_count ?? 0} excavations</span>
              <span>{seg.complaint_count ?? 0} complaints</span>
            </div>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="civic-card p-8 text-center text-sm text-slate-500">Loading Digital Excavation Passport...</div>
      ) : passport ? (
        <div className="space-y-6">
          {/* Segment Summary Header */}
          <div className="civic-card p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-mono font-semibold text-blue-800">
                PASSPORT ID: {passport.road_segment.segment_code}
              </div>
              <h2 className="text-lg font-bold text-slate-900 mt-0.5">{passport.road_segment.road_name}</h2>
              <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                <MapPin className="h-3.5 w-3.5" />
                {passport.road_segment.locality}, {passport.road_segment.zone} ({passport.road_segment.ward_number}) · Surface: {passport.road_segment.surface_type?.replace(/_/g, ' ')}
              </p>
            </div>
            <div className="flex gap-4 text-center">
              <div className="px-3 py-1.5 rounded bg-slate-50 border border-slate-200">
                <div className="text-lg font-bold text-slate-900">{passport.summary.total_excavations}</div>
                <div className="text-[11px] text-slate-500">Total Cuts</div>
              </div>
              <div className="px-3 py-1.5 rounded bg-emerald-50 border border-emerald-200">
                <div className="text-lg font-bold text-emerald-700">{passport.summary.completed_excavations}</div>
                <div className="text-[11px] text-emerald-700">Completed</div>
              </div>
              <div className="px-3 py-1.5 rounded bg-amber-50 border border-amber-200">
                <div className="text-lg font-bold text-amber-700">{passport.summary.active_excavations}</div>
                <div className="text-[11px] text-amber-700">Active</div>
              </div>
              <div className="px-3 py-1.5 rounded bg-orange-50 border border-orange-200">
                <div className="text-lg font-bold text-orange-700">{passport.summary.total_complaints}</div>
                <div className="text-[11px] text-orange-700">Complaints</div>
              </div>
            </div>
          </div>

          {/* Historical Excavations Ledger */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Historical Excavation Ledger</h3>
            {passport.excavations.length === 0 ? (
              <div className="civic-card p-6 text-sm text-slate-500 text-center">No excavation history recorded for this road segment.</div>
            ) : (
              passport.excavations.map((exc) => (
                <div key={exc.id} className="civic-card p-5 space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-blue-800">{exc.application_number}</span>
                        <StatusBadge status={exc.status} />
                      </div>
                      <div className="text-base font-bold text-slate-900 mt-1">{exc.purpose}</div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {exc.location_description} · Agency/Contractor: <strong>{exc.contractor_name}</strong>
                      </div>
                    </div>
                    <div className="text-right text-xs text-slate-500 flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {exc.proposed_start_date} to {exc.proposed_completion_date}
                    </div>
                  </div>

                  {/* Approved vs Reported Dimensions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded bg-slate-50 border border-slate-200">
                      <div className="font-semibold text-slate-700 flex items-center gap-1.5">
                        <Ruler className="h-3.5 w-3.5" /> Approved Dimensions
                      </div>
                      <div className="mt-1 font-mono text-slate-900">
                        Length: {exc.excavation_length_m}m · Width: {exc.excavation_width_m}m · Depth: {exc.excavation_depth_m}m
                      </div>
                    </div>
                    <div className="p-3 rounded bg-slate-50 border border-slate-200">
                      <div className="font-semibold text-slate-700">Latest Reported Actual Dimensions</div>
                      {exc.reported_actual_dimensions ? (
                        <div className="mt-1 font-mono text-slate-900">
                          Length: {exc.reported_actual_dimensions.actual_length_m ?? '-'}m · Width: {exc.reported_actual_dimensions.actual_width_m ?? '-'}m · Depth: {exc.reported_actual_dimensions.actual_depth_m ?? '-'}m ({exc.reported_actual_dimensions.progress_percent}%)
                        </div>
                      ) : (
                        <div className="mt-1 text-slate-500">Not yet reported</div>
                      )}
                    </div>
                  </div>

                  {/* Clearances, Inspections, Restoration */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded border border-slate-200">
                      <div className="font-semibold text-slate-700 mb-1.5">Utility Clearances</div>
                      <div className="space-y-1">
                        {exc.utility_clearances.map((c, idx) => (
                          <div key={idx} className="flex items-center justify-between">
                            <span>{c.department}</span>
                            <StatusBadge status={c.status} />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-3 rounded border border-slate-200">
                      <div className="font-semibold text-slate-700 mb-1.5">Field Inspections ({exc.inspections.length})</div>
                      {exc.inspections.length === 0 ? (
                        <div className="text-slate-500">No completed field reports yet.</div>
                      ) : (
                        exc.inspections.map((ins, idx) => (
                          <div key={idx} className="flex items-center justify-between py-0.5">
                            <StatusBadge status={ins.compliance_status} />
                            <span className="text-slate-500 font-mono">
                              {ins.measured_length_m ? `${ins.measured_length_m}m` : ''}
                            </span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-3 rounded border border-slate-200">
                      <div className="font-semibold text-slate-700 mb-1.5">Restoration Status</div>
                      {exc.restoration ? (
                        <div className="space-y-1">
                          <div className="font-medium text-slate-800">{exc.restoration.surface_restored_type}</div>
                          <StatusBadge status={exc.restoration.corporation_status} />
                        </div>
                      ) : (
                        <div className="text-slate-500">Pending restoration submission.</div>
                      )}
                    </div>
                  </div>

                  {/* Public Photos */}
                  {exc.public_photos.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {exc.public_photos.slice(0, 4).map((url, idx) => (
                        <a key={idx} href={url} target="_blank" rel="noreferrer" className="block">
                          <img
                            src={url}
                            alt={`Site record ${exc.application_number}`}
                            className="h-16 w-24 object-cover rounded border border-slate-200 hover:opacity-90"
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Segment Complaints */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageSquareWarning className="h-4 w-4 text-orange-600" />
              Linked Citizen Complaints ({passport.complaints.length})
            </h3>
            {passport.complaints.length === 0 ? (
              <div className="civic-card p-5 text-xs text-slate-500">No complaints recorded on this road segment.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {passport.complaints.map((c) => (
                  <div key={c.id} className="civic-card p-4 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-blue-800">{c.complaint_number}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="font-semibold text-slate-900 capitalize">{c.category.replace(/_/g, ' ')}</div>
                    <p className="text-slate-600">{c.description}</p>
                    {c.resolution_notes && (
                      <div className="text-emerald-800 flex items-start gap-1 pt-1">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{c.resolution_notes}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
