-- =============================================================================
-- RoadSync – Road Excavation Management System
-- PostgreSQL / Supabase Database Schema + Row Level Security (RLS) Policies
-- =============================================================================
-- Run this script in the Supabase SQL Editor to provision all tables,
-- constraints, indexes, triggers, and Row Level Security policies.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. PROFILES (extends Supabase auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (
        role IN (
            'municipal_officer',
            'contractor',
            'utility_officer',
            'bescom_officer',
            'field_inspector',
            'citizen'
        )
    ),
    organization TEXT,
    department TEXT, -- e.g., 'BWSSB', 'BESCOM', 'Telecom/OFC', 'GAIL Gas', 'Municipal Engineering'
    phone TEXT,
    license_number TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_department ON public.profiles(department);

-- -----------------------------------------------------------------------------
-- 2. ROAD SEGMENTS (Digital Excavation Passport anchor)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.road_segments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    segment_code TEXT UNIQUE NOT NULL, -- e.g., 'BLR-RD-104'
    road_name TEXT NOT NULL,
    ward_number TEXT,
    zone TEXT,
    locality TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT 'Bengaluru',
    road_type TEXT CHECK (road_type IN ('arterial', 'sub_arterial', 'collector', 'local')),
    surface_type TEXT CHECK (surface_type IN ('asphalt', 'concrete', 'white_topped', 'interlocking_paver', 'unpaved')),
    start_lat DOUBLE PRECISION NOT NULL,
    start_lng DOUBLE PRECISION NOT NULL,
    end_lat DOUBLE PRECISION,
    end_lng DOUBLE PRECISION,
    geometry_geojson JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_road_segments_locality ON public.road_segments(locality);
CREATE INDEX IF NOT EXISTS idx_road_segments_road_name ON public.road_segments(road_name);

-- -----------------------------------------------------------------------------
-- 3. EXCAVATION APPLICATIONS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.excavation_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_number TEXT UNIQUE NOT NULL, -- e.g., 'RS-2026-0001'
    contractor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    contractor_name TEXT NOT NULL,
    road_segment_id UUID REFERENCES public.road_segments(id) ON DELETE SET NULL,
    road_name TEXT NOT NULL,
    location_description TEXT NOT NULL,
    ward_number TEXT,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    boundary_geojson JSONB, -- Optional GeoJSON LineString/Polygon for excavation trench
    purpose TEXT NOT NULL,
    excavation_length_m NUMERIC(10, 2) NOT NULL CHECK (excavation_length_m > 0),
    excavation_width_m NUMERIC(10, 2) NOT NULL CHECK (excavation_width_m > 0),
    excavation_depth_m NUMERIC(10, 2) NOT NULL CHECK (excavation_depth_m > 0),
    proposed_start_date DATE NOT NULL,
    proposed_completion_date DATE NOT NULL,
    utility_departments TEXT[] NOT NULL DEFAULT '{}', -- e.g., ARRAY['BESCOM', 'BWSSB', 'Telecom']
    status TEXT NOT NULL DEFAULT 'pending_utility_clearance' CHECK (
        status IN (
            'draft',
            'pending_utility_clearance',
            'pending_municipal_review',
            'corrections_requested',
            'approved',
            'in_progress',
            'discrepancy_flagged',
            'restoration_submitted',
            'restoration_verified',
            'completed',
            'closed',
            'rejected'
        )
    ),
    municipal_remarks TEXT,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    closed_at TIMESTAMPTZ,
    public_disruption_summary TEXT,
    traffic_impact TEXT DEFAULT 'moderate' CHECK (traffic_impact IN ('low', 'moderate', 'high')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_application_dates CHECK (proposed_completion_date >= proposed_start_date)
);

CREATE INDEX IF NOT EXISTS idx_applications_contractor ON public.excavation_applications(contractor_id);
CREATE INDEX IF NOT EXISTS idx_applications_status ON public.excavation_applications(status);
CREATE INDEX IF NOT EXISTS idx_applications_road_segment ON public.excavation_applications(road_segment_id);
CREATE INDEX IF NOT EXISTS idx_applications_created_at ON public.excavation_applications(created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. APPLICATION DOCUMENTS (Private contractor docs vs public site photos)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.application_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    document_type TEXT NOT NULL CHECK (
        document_type IN (
            'work_order',
            'route_map',
            'traffic_plan',
            'insurance_certificate',
            'site_photo_before',
            'other'
        )
    ),
    file_name TEXT NOT NULL,
    file_url TEXT NOT NULL,
    mime_type TEXT,
    file_size_bytes BIGINT,
    is_public BOOLEAN NOT NULL DEFAULT FALSE, -- Citizens may only see public photos, never private docs
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_docs_application ON public.application_documents(application_id);

-- -----------------------------------------------------------------------------
-- 5. APPLICATION STATUS HISTORY
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.application_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    previous_status TEXT,
    new_status TEXT NOT NULL,
    changed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    changed_by_role TEXT NOT NULL,
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_status_history_app ON public.application_status_history(application_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. UTILITY ASSETS (Known underground cables, pipelines, ducts)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.utility_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_code TEXT UNIQUE NOT NULL,
    department TEXT NOT NULL, -- e.g., 'BESCOM', 'BWSSB', 'GAIL Gas', 'Telecom'
    asset_type TEXT NOT NULL CHECK (
        asset_type IN (
            'high_voltage_cable',
            'low_voltage_cable',
            'water_pipeline',
            'sewer_line',
            'gas_pipeline',
            'ofc_duct',
            'stormwater_drain',
            'other'
        )
    ),
    name TEXT NOT NULL,
    description TEXT,
    road_segment_id UUID REFERENCES public.road_segments(id) ON DELETE SET NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    geometry_geojson JSONB,
    depth_estimate_m NUMERIC(6, 2),
    verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (
        verification_status IN ('verified', 'unverified', 'unknown')
    ),
    hazard_level TEXT NOT NULL DEFAULT 'medium' CHECK (hazard_level IN ('low', 'medium', 'high', 'critical')),
    last_verified_at TIMESTAMPTZ,
    added_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_utility_assets_dept ON public.utility_assets(department);
CREATE INDEX IF NOT EXISTS idx_utility_assets_verification ON public.utility_assets(verification_status);

-- -----------------------------------------------------------------------------
-- 7. UTILITY CLEARANCES (Separate from final municipal approval)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.utility_clearances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    department TEXT NOT NULL, -- 'BESCOM', 'BWSSB', 'Telecom', 'GAIL Gas', etc.
    officer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN (
            'pending',
            'cleared',
            'cleared_with_conditions',
            'additional_info_requested',
            'site_inspection_requested',
            'rejected'
        )
    ),
    utility_data_confidence TEXT NOT NULL DEFAULT 'unknown' CHECK (
        utility_data_confidence IN ('verified', 'unverified', 'unknown')
    ),
    conditions TEXT,
    remarks TEXT,
    responded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (application_id, department)
);

CREATE INDEX IF NOT EXISTS idx_utility_clearances_app ON public.utility_clearances(application_id);
CREATE INDEX IF NOT EXISTS idx_utility_clearances_dept_status ON public.utility_clearances(department, status);

-- -----------------------------------------------------------------------------
-- 8. EXCAVATION UPDATES (Progress, photos, GPS, reported actual dimensions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.excavation_updates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    stage TEXT NOT NULL CHECK (stage IN ('before', 'during', 'after', 'completion')),
    progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    actual_length_m NUMERIC(10, 2) CHECK (actual_length_m >= 0),
    actual_width_m NUMERIC(10, 2) CHECK (actual_width_m >= 0),
    actual_depth_m NUMERIC(10, 2) CHECK (actual_depth_m >= 0),
    gps_latitude DOUBLE PRECISION NOT NULL,
    gps_longitude DOUBLE PRECISION NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    photo_urls TEXT[] NOT NULL DEFAULT '{}',
    notes TEXT,
    is_public_photo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_excavation_updates_app ON public.excavation_updates(application_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 9. VIOLATIONS / DISCREPANCY ALERTS (System-flagged alerts for human review)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.violations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_code TEXT UNIQUE NOT NULL, -- e.g., 'DISC-2026-0001'
    application_id UUID NOT NULL REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    excavation_update_id UUID REFERENCES public.excavation_updates(id) ON DELETE SET NULL,
    discrepancy_type TEXT NOT NULL CHECK (
        discrepancy_type IN ('length_exceeded', 'width_exceeded', 'depth_exceeded', 'schedule_overrun', 'boundary_deviation', 'restoration_defect')
    ),
    approved_value NUMERIC(10, 2) NOT NULL,
    reported_value NUMERIC(10, 2) NOT NULL,
    variance_percent NUMERIC(10, 2) NOT NULL,
    severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
    status TEXT NOT NULL DEFAULT 'open_for_review' CHECK (
        status IN (
            'open_for_review',
            'inspector_assigned',
            'inspected',
            'resolved_with_amendment',
            'penalty_recommended',
            'dismissed'
        )
    ),
    system_note TEXT NOT NULL, -- Explicitly states alert is for human review, not automatic proof of legal violation
    officer_review_notes TEXT,
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_violations_app ON public.violations(application_id);
CREATE INDEX IF NOT EXISTS idx_violations_status ON public.violations(status);

-- -----------------------------------------------------------------------------
-- 10. INSPECTION ASSIGNMENTS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inspection_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    violation_id UUID REFERENCES public.violations(id) ON DELETE SET NULL,
    complaint_id UUID, -- FK added after complaints table creation
    inspector_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    assigned_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    inspection_type TEXT NOT NULL CHECK (
        inspection_type IN ('routine', 'discrepancy_verification', 'restoration_verification', 'utility_pre_check', 'citizen_complaint')
    ),
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'in_progress', 'completed', 'cancelled')),
    instructions TEXT,
    due_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inspection_assignments_inspector ON public.inspection_assignments(inspector_id, status);

-- -----------------------------------------------------------------------------
-- 11. INSPECTIONS (Field Inspector submitted reports)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inspections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID NOT NULL REFERENCES public.inspection_assignments(id) ON DELETE CASCADE,
    application_id UUID REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    inspector_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    measured_length_m NUMERIC(10, 2),
    measured_width_m NUMERIC(10, 2),
    measured_depth_m NUMERIC(10, 2),
    checklist JSONB NOT NULL DEFAULT '{}'::JSONB,
    findings TEXT NOT NULL,
    remarks TEXT,
    restoration_verified BOOLEAN DEFAULT FALSE,
    compliance_status TEXT NOT NULL CHECK (
        compliance_status IN ('compliant', 'minor_deviation', 'major_deviation', 'restoration_passed', 'restoration_failed')
    ),
    photo_urls TEXT[] NOT NULL DEFAULT '{}',
    gps_latitude DOUBLE PRECISION,
    gps_longitude DOUBLE PRECISION,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inspections_app ON public.inspections(application_id);
CREATE INDEX IF NOT EXISTS idx_inspections_assignment ON public.inspections(assignment_id);

-- -----------------------------------------------------------------------------
-- 12. RESTORATION RECORDS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.restoration_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID UNIQUE NOT NULL REFERENCES public.excavation_applications(id) ON DELETE CASCADE,
    contractor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    surface_restored_type TEXT NOT NULL,
    compaction_notes TEXT,
    contractor_remarks TEXT,
    contractor_photo_urls TEXT[] NOT NULL DEFAULT '{}',
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    inspector_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    inspector_verified BOOLEAN,
    inspector_comments TEXT,
    inspector_photo_urls TEXT[] NOT NULL DEFAULT '{}',
    verified_at TIMESTAMPTZ,
    corporation_reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    corporation_status TEXT NOT NULL DEFAULT 'pending_inspection' CHECK (
        corporation_status IN ('pending_inspection', 'verified_by_inspector', 'rework_required', 'approved_and_closed')
    ),
    corporation_remarks TEXT,
    closed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 13. COMPLAINTS (Citizen Portal)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.complaints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_number TEXT UNIQUE NOT NULL, -- e.g., 'CMP-2026-0001'
    citizen_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    citizen_name TEXT NOT NULL,
    citizen_contact TEXT,
    road_segment_id UUID REFERENCES public.road_segments(id) ON DELETE SET NULL,
    application_id UUID REFERENCES public.excavation_applications(id) ON DELETE SET NULL,
    category TEXT NOT NULL CHECK (
        category IN (
            'unrestored_road',
            'unsafe_barricading',
            'waterlogging_or_debris',
            'unauthorized_digging',
            'traffic_obstruction',
            'utility_damage',
            'other'
        )
    ),
    description TEXT NOT NULL,
    location_description TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    photo_urls TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (
        status IN ('submitted', 'under_review', 'inspector_assigned', 'inspected', 'resolved', 'closed')
    ),
    assigned_inspector_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolution_notes TEXT,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaints_status ON public.complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON public.complaints(citizen_id);

ALTER TABLE public.inspection_assignments
    ADD CONSTRAINT fk_inspection_assignments_complaint
    FOREIGN KEY (complaint_id) REFERENCES public.complaints(id) ON DELETE CASCADE;

-- -----------------------------------------------------------------------------
-- 14. NOTIFICATIONS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'info' CHECK (category IN ('info', 'warning', 'discrepancy', 'approval', 'inspection', 'complaint')),
    related_entity_type TEXT,
    related_entity_id UUID,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- -----------------------------------------------------------------------------
-- 15. AUDIT LOGS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);

-- =============================================================================
-- UPDATED_AT TRIGGER FUNCTION
-- =============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'profiles', 'road_segments', 'excavation_applications',
        'utility_assets', 'utility_clearances', 'violations',
        'inspection_assignments', 'restoration_records', 'complaints'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
        EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', t, t);
    END LOOP;
END $$;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES FOR SUPABASE
-- =============================================================================
-- Helper function to retrieve current user's role from public.profiles
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
    SELECT role FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS UUID AS $$
    SELECT id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Enable RLS on all 15 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.road_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.excavation_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utility_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utility_clearances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.excavation_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restoration_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update own profile; municipal officers read all
CREATE POLICY "profiles_select_own_or_municipal" ON public.profiles
    FOR SELECT USING (auth_user_id = auth.uid() OR public.current_user_role() = 'municipal_officer');

CREATE POLICY "profiles_update_own" ON public.profiles
    FOR UPDATE USING (auth_user_id = auth.uid());

-- Road segments: readable by all authenticated & anon users for public passport/map
CREATE POLICY "road_segments_public_read" ON public.road_segments
    FOR SELECT USING (TRUE);

CREATE POLICY "road_segments_municipal_write" ON public.road_segments
    FOR ALL USING (public.current_user_role() = 'municipal_officer');

-- Excavation applications:
-- Contractors see their own; Municipal/Utility/BESCOM/Inspector see relevant/all; Citizens see sanitized view via backend API
CREATE POLICY "applications_contractor_own" ON public.excavation_applications
    FOR SELECT USING (contractor_id = public.current_profile_id());

CREATE POLICY "applications_contractor_insert" ON public.excavation_applications
    FOR INSERT WITH CHECK (
        public.current_user_role() = 'contractor'
        AND contractor_id = public.current_profile_id()
    );

CREATE POLICY "applications_officers_read" ON public.excavation_applications
    FOR SELECT USING (
        public.current_user_role() IN ('municipal_officer', 'utility_officer', 'bescom_officer', 'field_inspector')
    );

CREATE POLICY "applications_municipal_update" ON public.excavation_applications
    FOR UPDATE USING (public.current_user_role() = 'municipal_officer');

-- Application documents: Citizens NEVER see private contractor documents
CREATE POLICY "app_docs_officers_and_owner" ON public.application_documents
    FOR SELECT USING (
        public.current_user_role() IN ('municipal_officer', 'utility_officer', 'bescom_officer', 'field_inspector')
        OR uploaded_by = public.current_profile_id()
        OR (is_public = TRUE)
    );

CREATE POLICY "app_docs_contractor_insert" ON public.application_documents
    FOR INSERT WITH CHECK (
        public.current_user_role() = 'contractor'
        AND uploaded_by = public.current_profile_id()
    );

-- Utility assets: Utility/BESCOM officers manage; Municipal/Inspectors read
CREATE POLICY "utility_assets_officers_read" ON public.utility_assets
    FOR SELECT USING (
        public.current_user_role() IN ('municipal_officer', 'utility_officer', 'bescom_officer', 'field_inspector')
    );

CREATE POLICY "utility_assets_utility_write" ON public.utility_assets
    FOR ALL USING (public.current_user_role() IN ('utility_officer', 'bescom_officer', 'municipal_officer'));

-- Utility clearances: Utility/BESCOM officers update; Municipal & owning contractor read
CREATE POLICY "utility_clearances_read" ON public.utility_clearances
    FOR SELECT USING (
        public.current_user_role() IN ('municipal_officer', 'utility_officer', 'bescom_officer', 'field_inspector')
        OR EXISTS (
            SELECT 1 FROM public.excavation_applications a
            WHERE a.id = application_id AND a.contractor_id = public.current_profile_id()
        )
    );

CREATE POLICY "utility_clearances_update" ON public.utility_clearances
    FOR UPDATE USING (public.current_user_role() IN ('utility_officer', 'bescom_officer'));

-- Violations / Discrepancy alerts: Municipal & Inspectors only (never citizens)
CREATE POLICY "violations_officers_only" ON public.violations
    FOR ALL USING (public.current_user_role() IN ('municipal_officer', 'field_inspector'));

-- Inspections & assignments
CREATE POLICY "assignments_inspector_and_municipal" ON public.inspection_assignments
    FOR SELECT USING (
        public.current_user_role() = 'municipal_officer'
        OR inspector_id = public.current_profile_id()
    );

CREATE POLICY "assignments_municipal_write" ON public.inspection_assignments
    FOR ALL USING (public.current_user_role() = 'municipal_officer');

CREATE POLICY "inspections_read" ON public.inspections
    FOR SELECT USING (
        public.current_user_role() = 'municipal_officer'
        OR inspector_id = public.current_profile_id()
    );

CREATE POLICY "inspections_inspector_insert" ON public.inspections
    FOR INSERT WITH CHECK (
        public.current_user_role() = 'field_inspector'
        AND inspector_id = public.current_profile_id()
    );

-- Complaints: Citizens read/insert own; Municipal & assigned inspectors manage
CREATE POLICY "complaints_citizen_insert" ON public.complaints
    FOR INSERT WITH CHECK (
        public.current_user_role() = 'citizen' OR citizen_id IS NULL
    );

CREATE POLICY "complaints_read" ON public.complaints
    FOR SELECT USING (
        citizen_id = public.current_profile_id()
        OR public.current_user_role() IN ('municipal_officer', 'field_inspector')
    );

CREATE POLICY "complaints_municipal_update" ON public.complaints
    FOR UPDATE USING (public.current_user_role() IN ('municipal_officer', 'field_inspector'));

-- Notifications: strictly personal
CREATE POLICY "notifications_own" ON public.notifications
    FOR ALL USING (user_id = public.current_profile_id());

-- Audit logs: Municipal officers read only
CREATE POLICY "audit_logs_municipal_read" ON public.audit_logs
    FOR SELECT USING (public.current_user_role() = 'municipal_officer');
