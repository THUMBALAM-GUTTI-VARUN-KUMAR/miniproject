export type UserRole =
  | 'municipal_officer'
  | 'contractor'
  | 'utility_officer'
  | 'bescom_officer'
  | 'field_inspector'
  | 'citizen'

export interface UserProfile {
  id: string
  email: string
  full_name: string
  role: UserRole
  organization?: string | null
  department?: string | null
  phone?: string | null
  license_number?: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface DemoAccount {
  id: string
  email: string
  full_name: string
  role: UserRole
  organization?: string | null
  department?: string | null
}

export interface UtilityClearance {
  id: string
  application_id: string
  department: string
  officer_id?: string | null
  officer_name?: string | null
  status:
    | 'pending'
    | 'cleared'
    | 'cleared_with_conditions'
    | 'additional_info_requested'
    | 'site_inspection_requested'
    | 'rejected'
  utility_data_confidence: 'verified' | 'unverified' | 'unknown'
  conditions?: string | null
  remarks?: string | null
  responded_at?: string | null
  created_at: string
  updated_at: string
  // Joined fields in utility queue
  application_number?: string
  road_name?: string
  location_description?: string
  contractor_name?: string
  purpose?: string
  excavation_length_m?: number
  excavation_width_m?: number
  excavation_depth_m?: number
  proposed_start_date?: string
  proposed_completion_date?: string
  latitude?: number
  longitude?: number
  application_status?: string
}

export interface ApplicationDocument {
  id: string
  application_id: string
  document_type: string
  file_name: string
  file_url: string
  mime_type?: string
  file_size_bytes?: number
  is_public: boolean
  created_at: string
}

export interface ExcavationUpdate {
  id: string
  application_id: string
  submitted_by: string
  stage: 'before' | 'during' | 'after' | 'completion'
  progress_percent: number
  actual_length_m?: number | null
  actual_width_m?: number | null
  actual_depth_m?: number | null
  gps_latitude: number
  gps_longitude: number
  captured_at: string
  photo_urls: string[]
  notes?: string | null
  is_public_photo: boolean
  created_at: string
}

export interface DiscrepancyAlert {
  id: string
  alert_code: string
  application_id: string
  excavation_update_id?: string | null
  discrepancy_type: string
  approved_value: number
  reported_value: number
  variance_percent: number
  severity: 'low' | 'medium' | 'high'
  status: string
  system_note: string
  officer_review_notes?: string | null
  reviewed_by?: string | null
  reviewed_by_name?: string | null
  reviewed_at?: string | null
  created_at: string
  application_number?: string
  road_name?: string
  contractor_name?: string
}

export interface InspectionAssignment {
  id: string
  application_id?: string | null
  violation_id?: string | null
  complaint_id?: string | null
  inspector_id: string
  inspector_name?: string | null
  assigned_by: string
  assigned_by_name?: string | null
  inspection_type: string
  priority: string
  status: string
  instructions?: string | null
  due_date?: string | null
  created_at: string
  application_number?: string | null
  road_name?: string | null
  location_description?: string | null
  contractor_name?: string | null
  excavation_length_m?: number | null
  excavation_width_m?: number | null
  excavation_depth_m?: number | null
  app_latitude?: number | null
  app_longitude?: number | null
  application_status?: string | null
  complaint_number?: string | null
  complaint_description?: string | null
  complaint_location?: string | null
  alert_code?: string | null
  approved_value?: number | null
  reported_value?: number | null
  variance_percent?: number | null
}

export interface InspectionReport {
  id: string
  assignment_id: string
  application_id?: string | null
  inspector_id: string
  inspector_name?: string | null
  inspection_type?: string | null
  measured_length_m?: number | null
  measured_width_m?: number | null
  measured_depth_m?: number | null
  checklist: Record<string, boolean>
  findings: string
  remarks?: string | null
  restoration_verified: boolean
  compliance_status: string
  photo_urls: string[]
  gps_latitude?: number | null
  gps_longitude?: number | null
  submitted_at: string
  application_number?: string | null
  road_name?: string | null
}

export interface RestorationRecord {
  id: string
  application_id: string
  contractor_id: string
  surface_restored_type: string
  compaction_notes?: string | null
  contractor_remarks?: string | null
  contractor_photo_urls: string[]
  submitted_at: string
  inspector_id?: string | null
  inspector_verified?: boolean | null
  inspector_comments?: string | null
  inspector_photo_urls: string[]
  verified_at?: string | null
  corporation_status: string
  corporation_remarks?: string | null
  closed_at?: string | null
}

export interface StatusHistoryItem {
  id: string
  previous_status?: string | null
  new_status: string
  changed_by_role: string
  changed_by_name?: string | null
  remarks?: string | null
  created_at: string
}

export interface ExcavationApplication {
  id: string
  application_number: string
  contractor_id: string
  contractor_name: string
  road_segment_id?: string | null
  road_name: string
  location_description: string
  ward_number?: string | null
  latitude: number
  longitude: number
  boundary_geojson?: Record<string, unknown> | null
  purpose: string
  excavation_length_m: number
  excavation_width_m: number
  excavation_depth_m: number
  proposed_start_date: string
  proposed_completion_date: string
  utility_departments: string[]
  status: string
  municipal_remarks?: string | null
  approved_at?: string | null
  closed_at?: string | null
  public_disruption_summary?: string | null
  traffic_impact: 'low' | 'moderate' | 'high'
  created_at: string
  updated_at: string
  utility_clearances: UtilityClearance[]
  all_utilities_cleared: boolean
  documents: ApplicationDocument[]
  updates: ExcavationUpdate[]
  discrepancies: DiscrepancyAlert[]
  inspections: InspectionReport[]
  inspection_assignments: InspectionAssignment[]
  restoration?: RestorationRecord | null
  status_history: StatusHistoryItem[]
}

export interface UtilityAsset {
  id: string
  asset_code: string
  department: string
  asset_type: string
  name: string
  description?: string | null
  road_segment_id?: string | null
  latitude: number
  longitude: number
  depth_estimate_m?: number | null
  verification_status: 'verified' | 'unverified' | 'unknown'
  hazard_level: 'low' | 'medium' | 'high' | 'critical'
  last_verified_at?: string | null
  created_at: string
}

export interface Complaint {
  id: string
  complaint_number: string
  citizen_name?: string
  citizen_contact?: string | null
  road_segment_id?: string | null
  application_id?: string | null
  category: string
  description: string
  location_description: string
  latitude: number
  longitude: number
  photo_urls: string[]
  status: string
  assigned_inspector_id?: string | null
  assigned_inspector_name?: string | null
  inspector_assigned?: boolean
  resolution_notes?: string | null
  resolved_at?: string | null
  created_at: string
  updated_at: string
}

export interface RoadSegment {
  id: string
  segment_code: string
  road_name: string
  ward_number?: string | null
  zone?: string | null
  locality: string
  city: string
  road_type?: string | null
  surface_type?: string | null
  start_lat: number
  start_lng: number
  end_lat?: number | null
  end_lng?: number | null
  excavation_count?: number
  complaint_count?: number
}

export interface NotificationItem {
  id: string
  title: string
  message: string
  category: string
  related_entity_type?: string | null
  related_entity_id?: string | null
  is_read: boolean
  created_at: string
}
