import React, { useEffect, useState } from 'react'
import { AlertTriangle, Filter, MapPin, ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../lib/api'
import { UtilityAsset } from '../types'
import { InteractiveMap, MapComplaintItem, MapExcavationItem } from '../components/InteractiveMap'
import { StatusBadge } from '../components/StatusBadge'

export function GisMapPage() {
  const { user } = useAuth()
  const isOfficer = Boolean(
    user && ['municipal_officer', 'utility_officer', 'bescom_officer', 'field_inspector'].includes(user.role)
  )

  const [excavations, setExcavations] = useState<MapExcavationItem[]>([])
  const [utilityAssets, setUtilityAssets] = useState<UtilityAsset[]>([])
  const [complaints, setComplaints] = useState<MapComplaintItem[]>([])
  const [safetyNotice, setSafetyNotice] = useState('')
  const [loading, setLoading] = useState(true)

  // Filters
  const [statusFilter, setStatusFilter] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [contractorFilter, setContractorFilter] = useState('')
  const [showUtilities, setShowUtilities] = useState(isOfficer)
  const [showComplaints, setShowComplaints] = useState(true)

  // Selected entity for detail inspector
  const [selectedExc, setSelectedExc] = useState<MapExcavationItem | null>(null)
  const [selectedAsset, setSelectedAsset] = useState<UtilityAsset | null>(null)
  const [selectedCmp, setSelectedCmp] = useState<MapComplaintItem | null>(null)

  const loadLayers = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter) params.set('status_filter', statusFilter)
      if (departmentFilter) params.set('department', departmentFilter)
      if (contractorFilter) params.set('contractor', contractorFilter)

      const res = await apiRequest<{
        excavations: MapExcavationItem[]
        utility_assets: UtilityAsset[]
        complaints: MapComplaintItem[]
        safety_notice: string
      }>(`/gis/layers?${params.toString()}`)

      setExcavations(res.excavations)
      setUtilityAssets(res.utility_assets)
      setComplaints(res.complaints)
      setSafetyNotice(res.safety_notice)
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLayers()
  }, [statusFilter, departmentFilter])

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Interactive GIS Excavation &amp; Utility Map</h1>
        <p className="text-sm text-slate-600">
          Visualize planned, active, and completed road excavations, citizen complaints{isOfficer ? ', and underground utility records' : ''}.
        </p>
      </div>

      {isOfficer && (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
          <span>{safetyNotice || 'Absence of mapped underground utility records never indicates an area is safe to dig.'}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="civic-card p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Excavation Phase / Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="civic-input py-1.5 text-xs">
            <option value="">All Statuses</option>
            <option value="planned">Planned</option>
            <option value="active">Active</option>
            <option value="discrepancy_flagged">Discrepancy Flagged</option>
            <option value="completed">Completed / Closed</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Utility Department</label>
          <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} className="civic-input py-1.5 text-xs">
            <option value="">All Departments</option>
            <option value="BESCOM">BESCOM</option>
            <option value="BWSSB">BWSSB</option>
            <option value="GAIL Gas">GAIL Gas</option>
            <option value="Telecom">Telecom</option>
          </select>
        </div>
        {isOfficer && (
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Contractor Filter</label>
            <div className="flex gap-1.5">
              <input
                value={contractorFilter}
                onChange={(e) => setContractorFilter(e.target.value)}
                className="civic-input py-1.5 text-xs w-44"
                placeholder="Search contractor..."
              />
              <button onClick={loadLayers} className="civic-btn-secondary py-1.5 px-2.5 text-xs">
                <Filter className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        <div className="flex items-center gap-4 ml-auto text-xs">
          {isOfficer && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={showUtilities} onChange={(e) => setShowUtilities(e.target.checked)} />
              <span>Utility Assets ({utilityAssets.length})</span>
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showComplaints} onChange={(e) => setShowComplaints(e.target.checked)} />
            <span>Complaints ({complaints.length})</span>
          </label>
        </div>
      </div>

      {/* Map + Inspector Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          {loading ? (
            <div className="civic-card h-[480px] flex items-center justify-center text-sm text-slate-500">
              Loading GIS layers...
            </div>
          ) : (
            <InteractiveMap
              excavations={excavations}
              utilityAssets={utilityAssets}
              complaints={complaints}
              showUtilities={isOfficer && showUtilities}
              showComplaints={showComplaints}
              selectedId={selectedExc?.id}
              onSelectExcavation={(e) => {
                setSelectedExc(e)
                setSelectedAsset(null)
                setSelectedCmp(null)
              }}
              onSelectAsset={(a) => {
                setSelectedAsset(a)
                setSelectedExc(null)
                setSelectedCmp(null)
              }}
              onSelectComplaint={(c) => {
                setSelectedCmp(c)
                setSelectedExc(null)
                setSelectedAsset(null)
              }}
            />
          )}
        </div>

        <div className="lg:col-span-4 civic-card p-5 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Selected Feature Inspector
          </h2>

          {selectedExc && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-blue-800">{selectedExc.application_number}</span>
                <StatusBadge status={selectedExc.status} />
              </div>
              <div className="text-base font-bold text-slate-900">{selectedExc.road_name}</div>
              <p className="text-slate-600 flex items-start gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" />
                {selectedExc.location_description}
              </p>
              <div className="p-3 rounded bg-slate-50 border border-slate-200 space-y-1">
                <div><strong>Purpose:</strong> {selectedExc.purpose}</div>
                <div>
                  <strong>Approved Dimensions:</strong> {selectedExc.excavation_length_m}m L × {selectedExc.excavation_width_m}m W × {selectedExc.excavation_depth_m}m D
                </div>
                <div><strong>Utilities Involved:</strong> {selectedExc.utility_departments.join(', ')}</div>
                <div><strong>Traffic Impact:</strong> <span className="capitalize">{selectedExc.traffic_impact}</span></div>
                {selectedExc.contractor_name && <div><strong>Contractor:</strong> {selectedExc.contractor_name}</div>}
              </div>
              {selectedExc.public_disruption_summary && (
                <p className="text-slate-600">{selectedExc.public_disruption_summary}</p>
              )}
            </div>
          )}

          {selectedAsset && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-purple-800">{selectedAsset.asset_code}</span>
                <StatusBadge status={selectedAsset.verification_status} />
              </div>
              <div className="text-base font-bold text-slate-900">{selectedAsset.name}</div>
              <div className="p-3 rounded bg-slate-50 border border-slate-200 space-y-1">
                <div><strong>Department:</strong> {selectedAsset.department}</div>
                <div><strong>Type:</strong> {selectedAsset.asset_type.replace(/_/g, ' ')}</div>
                <div><strong>Estimated Depth:</strong> {selectedAsset.depth_estimate_m ?? 'Unknown'} m</div>
                <div><strong>Hazard Level:</strong> <StatusBadge status={selectedAsset.hazard_level} /></div>
              </div>
              {selectedAsset.description && <p className="text-slate-600">{selectedAsset.description}</p>}
              {selectedAsset.verification_status !== 'verified' && (
                <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>This asset is marked <strong>{selectedAsset.verification_status.toUpperCase()}</strong>. Physical trial pitting is mandatory before excavation.</span>
                </div>
              )}
            </div>
          )}

          {selectedCmp && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-orange-700">{selectedCmp.complaint_number}</span>
                <StatusBadge status={selectedCmp.status} />
              </div>
              <div className="text-base font-bold text-slate-900 capitalize">
                {selectedCmp.category.replace(/_/g, ' ')}
              </div>
              <p className="text-slate-600">{selectedCmp.location_description}</p>
              <p className="text-slate-700 bg-slate-50 p-3 rounded border border-slate-200">{selectedCmp.description}</p>
            </div>
          )}

          {!selectedExc && !selectedAsset && !selectedCmp && (
            <div className="text-xs text-slate-500 py-8 text-center">
              Click any excavation footprint, utility asset diamond, or complaint marker on the map to inspect its details.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
