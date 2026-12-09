import React, { useEffect, useRef } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import { AlertTriangle, Layers, MapPin } from 'lucide-react'
import { UtilityAsset } from '../types'

export interface MapExcavationItem {
  id: string
  application_number: string
  road_name: string
  location_description: string
  latitude: number
  longitude: number
  purpose: string
  excavation_length_m: number
  excavation_width_m: number
  excavation_depth_m: number
  status: string
  phase: 'planned' | 'active' | 'completed' | 'rejected'
  traffic_impact: string
  utility_departments: string[]
  contractor_name?: string
  public_disruption_summary?: string
  boundary_geojson?: Record<string, unknown> | null
}

export interface MapComplaintItem {
  id: string
  complaint_number: string
  category: string
  description: string
  location_description: string
  latitude: number
  longitude: number
  status: string
}

interface InteractiveMapProps {
  excavations: MapExcavationItem[]
  utilityAssets?: UtilityAsset[]
  complaints?: MapComplaintItem[]
  showUtilities?: boolean
  showComplaints?: boolean
  selectedId?: string | null
  onSelectExcavation?: (item: MapExcavationItem) => void
  onSelectAsset?: (asset: UtilityAsset) => void
  onSelectComplaint?: (cmp: MapComplaintItem) => void
  heightClass?: string
}

const PHASE_COLORS: Record<string, string> = {
  planned: '#2563eb',
  active: '#d97706',
  completed: '#059669',
  rejected: '#64748b',
}

export function InteractiveMap({
  excavations,
  utilityAssets = [],
  complaints = [],
  showUtilities = false,
  showComplaints = true,
  selectedId,
  onSelectExcavation,
  onSelectAsset,
  onSelectComplaint,
  heightClass = 'h-[480px]',
}: InteractiveMapProps) {
  const mapboxToken = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<mapboxgl.Map | null>(null)
  const markersRef = useRef<mapboxgl.Marker[]>([])

  useEffect(() => {
    if (!mapboxToken || !containerRef.current) return

    mapboxgl.accessToken = mapboxToken
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: 'mapbox://styles/mapbox/light-v11',
      center: [77.632, 12.962],
      zoom: 12.2,
    })
    map.addControl(new mapboxgl.NavigationControl(), 'top-right')
    mapRef.current = map

    return () => {
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
    }
  }, [mapboxToken])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapboxToken) return

    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    excavations.forEach((exc) => {
      const el = document.createElement('button')
      const color = exc.status === 'discrepancy_flagged' ? '#dc2626' : PHASE_COLORS[exc.phase] || '#2563eb'
      el.style.width = '18px'
      el.style.height = '18px'
      el.style.borderRadius = '9999px'
      el.style.backgroundColor = color
      el.style.border = '3px solid #ffffff'
      el.style.boxShadow = '0 2px 6px rgba(0,0,0,0.35)'
      el.style.cursor = 'pointer'
      el.title = `${exc.application_number} — ${exc.road_name}`
      el.onclick = () => onSelectExcavation?.(exc)

      const marker = new mapboxgl.Marker(el).setLngLat([exc.longitude, exc.latitude]).addTo(map)
      markersRef.current.push(marker)
    })

    if (showUtilities) {
      utilityAssets.forEach((ast) => {
        const el = document.createElement('button')
        el.style.width = '14px'
        el.style.height = '14px'
        el.style.backgroundColor = ast.verification_status === 'verified' ? '#7c3aed' : '#9333ea'
        el.style.border = '2px solid #ffffff'
        el.style.transform = 'rotate(45deg)'
        el.style.cursor = 'pointer'
        el.title = `${ast.asset_code} (${ast.verification_status.toUpperCase()})`
        el.onclick = () => onSelectAsset?.(ast)
        const marker = new mapboxgl.Marker(el).setLngLat([ast.longitude, ast.latitude]).addTo(map)
        markersRef.current.push(marker)
      })
    }

    if (showComplaints) {
      complaints.forEach((cmp) => {
        const el = document.createElement('button')
        el.style.width = '14px'
        el.style.height = '14px'
        el.style.borderRadius = '3px'
        el.style.backgroundColor = '#ea580c'
        el.style.border = '2px solid #ffffff'
        el.style.cursor = 'pointer'
        el.title = `${cmp.complaint_number} — ${cmp.category}`
        el.onclick = () => onSelectComplaint?.(cmp)
        const marker = new mapboxgl.Marker(el).setLngLat([cmp.longitude, cmp.latitude]).addTo(map)
        markersRef.current.push(marker)
      })
    }
  }, [excavations, utilityAssets, complaints, showUtilities, showComplaints, mapboxToken])

  // If Mapbox token is configured, render live Mapbox GL JS canvas
  if (mapboxToken) {
    return (
      <div className={`relative w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200`}>
        <div ref={containerRef} className="w-full h-full" />
        <MapLegend showUtilities={showUtilities} showComplaints={showComplaints} />
      </div>
    )
  }

  // Graceful Interactive Demo Fallback Map (when VITE_MAPBOX_TOKEN is not configured)
  const allPoints = [
    ...excavations.map((e) => ({ lat: e.latitude, lng: e.longitude })),
    ...(showUtilities ? utilityAssets.map((a) => ({ lat: a.latitude, lng: a.longitude })) : []),
    ...(showComplaints ? complaints.map((c) => ({ lat: c.latitude, lng: c.longitude })) : []),
  ]
  const minLat = allPoints.length ? Math.min(...allPoints.map((p) => p.lat)) - 0.012 : 12.92
  const maxLat = allPoints.length ? Math.max(...allPoints.map((p) => p.lat)) + 0.012 : 12.99
  const minLng = allPoints.length ? Math.min(...allPoints.map((p) => p.lng)) - 0.015 : 77.59
  const maxLng = allPoints.length ? Math.max(...allPoints.map((p) => p.lng)) + 0.015 : 77.69

  const project = (lat: number, lng: number) => {
    const x = ((lng - minLng) / Math.max(maxLng - minLng, 0.001)) * 760 + 40
    const y = (1 - (lat - minLat) / Math.max(maxLat - minLat, 0.001)) * 380 + 30
    return { x, y }
  }

  return (
    <div className={`relative w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200 bg-slate-100 flex flex-col`}>
      <div className="px-3 py-2 bg-navy-900 text-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-blue-400" />
          <span className="font-medium">Interactive GIS Fallback Canvas (Bengaluru Corridor Grid)</span>
        </div>
        <span className="text-[11px] text-amber-300">
          Set <code className="bg-navy-800 px-1 rounded">VITE_MAPBOX_TOKEN</code> in <code className="bg-navy-800 px-1 rounded">frontend/.env</code> for live Mapbox tiles
        </span>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <svg viewBox="0 0 840 440" className="w-full h-full bg-[#eef2f6]">
          {/* Subtle coordinate grid */}
          {[80, 160, 240, 320, 400, 480, 560, 640, 720, 800].map((x) => (
            <line key={`vx-${x}`} x1={x} y1={0} x2={x} y2={440} stroke="#dde4ee" strokeWidth="1" />
          ))}
          {[60, 120, 180, 240, 300, 360].map((y) => (
            <line key={`hy-${y}`} x1={0} y1={y} x2={840} y2={y} stroke="#dde4ee" strokeWidth="1" />
          ))}

          {/* Corridor reference labels */}
          <text x="20" y="24" fill="#64748b" fontSize="11" fontWeight="600">
            BENGALURU MUNICIPAL GIS GRID (CLICK ANY MARKER TO INSPECT)
          </text>

          {/* Underground Utility Assets */}
          {showUtilities &&
            utilityAssets.map((ast) => {
              const { x, y } = project(ast.latitude, ast.longitude)
              const stroke = ast.verification_status === 'verified' ? '#6d28d9' : '#a855f7'
              return (
                <g
                  key={ast.id}
                  transform={`translate(${x}, ${y})`}
                  className="cursor-pointer"
                  onClick={() => onSelectAsset?.(ast)}
                >
                  <rect
                    x={-7}
                    y={-7}
                    width={14}
                    height={14}
                    transform="rotate(45)"
                    fill={stroke}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text x={11} y={4} fill="#581c87" fontSize="10" fontWeight="600">
                    {ast.asset_code} ({ast.verification_status})
                  </text>
                </g>
              )
            })}

          {/* Complaints */}
          {showComplaints &&
            complaints.map((cmp) => {
              const { x, y } = project(cmp.latitude, cmp.longitude)
              return (
                <g
                  key={cmp.id}
                  transform={`translate(${x}, ${y})`}
                  className="cursor-pointer"
                  onClick={() => onSelectComplaint?.(cmp)}
                >
                  <polygon points="0,-9 9,7 -9,7" fill="#ea580c" stroke="#ffffff" strokeWidth="2" />
                  <text x={11} y={4} fill="#9a3412" fontSize="10" fontWeight="600">
                    {cmp.complaint_number}
                  </text>
                </g>
              )
            })}

          {/* Excavations (with boundary halo + clickable circle) */}
          {excavations.map((exc) => {
            const { x, y } = project(exc.latitude, exc.longitude)
            const isFlagged = exc.status === 'discrepancy_flagged'
            const color = isFlagged ? '#dc2626' : PHASE_COLORS[exc.phase] || '#2563eb'
            const isSelected = selectedId === exc.id
            return (
              <g
                key={exc.id}
                transform={`translate(${x}, ${y})`}
                className="cursor-pointer"
                onClick={() => onSelectExcavation?.(exc)}
              >
                {/* Approximate excavation boundary footprint */}
                <rect
                  x={-22}
                  y={-12}
                  width={44}
                  height={24}
                  rx={4}
                  fill={color}
                  fillOpacity={isSelected ? 0.28 : 0.14}
                  stroke={color}
                  strokeDasharray="3 2"
                  strokeWidth={isSelected ? 2 : 1}
                />
                <circle
                  r={isSelected ? 10 : 8}
                  fill={color}
                  stroke="#ffffff"
                  strokeWidth="2.5"
                />
                <text x={14} y={-2} fill="#0f172a" fontSize="11" fontWeight="700">
                  {exc.application_number}
                </text>
                <text x={14} y={11} fill="#475569" fontSize="10">
                  {exc.road_name.slice(0, 26)} ({exc.excavation_length_m}m)
                </text>
              </g>
            )
          })}
        </svg>

        <MapLegend showUtilities={showUtilities} showComplaints={showComplaints} />
      </div>
    </div>
  )
}

function MapLegend({ showUtilities, showComplaints }: { showUtilities: boolean; showComplaints: boolean }) {
  return (
    <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-md px-3 py-2 shadow-sm text-[11px] flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Planned
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Active
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Discrepancy Flagged
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Completed
      </span>
      {showUtilities && (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-purple-700 rotate-45 inline-block" /> Utility Asset
        </span>
      )}
      {showComplaints && (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-orange-600 inline-block" /> Complaint
        </span>
      )}
    </div>
  )
}
