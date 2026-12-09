from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator

UserRole = Literal[
    "municipal_officer",
    "contractor",
    "utility_officer",
    "bescom_officer",
    "field_inspector",
    "citizen",
]

ApplicationStatus = Literal[
    "draft",
    "pending_utility_clearance",
    "pending_municipal_review",
    "corrections_requested",
    "approved",
    "in_progress",
    "discrepancy_flagged",
    "restoration_submitted",
    "restoration_verified",
    "completed",
    "closed",
    "rejected",
]

ClearanceStatus = Literal[
    "pending",
    "cleared",
    "cleared_with_conditions",
    "additional_info_requested",
    "site_inspection_requested",
    "rejected",
]

VerificationStatus = Literal["verified", "unverified", "unknown"]


# --- Auth & Profile Schemas ---
class LoginRequest(BaseModel):
    email: str
    password: str


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5)
    password: str = Field(..., min_length=6)
    full_name: str = Field(..., min_length=2)
    role: UserRole = "citizen"
    organization: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    license_number: Optional[str] = None


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5)


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2)
    organization: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    license_number: Optional[str] = None


# --- Excavation Application Schemas ---
class ApplicationCreateRequest(BaseModel):
    road_segment_id: Optional[str] = None
    road_name: str = Field(..., min_length=2)
    location_description: str = Field(..., min_length=3)
    ward_number: Optional[str] = None
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    boundary_geojson: Optional[dict[str, Any]] = None
    purpose: str = Field(..., min_length=3)
    excavation_length_m: float = Field(..., gt=0, le=50000)
    excavation_width_m: float = Field(..., gt=0, le=100)
    excavation_depth_m: float = Field(..., gt=0, le=30)
    proposed_start_date: str
    proposed_completion_date: str
    utility_departments: list[str] = Field(..., min_length=1)
    public_disruption_summary: Optional[str] = None
    traffic_impact: Literal["low", "moderate", "high"] = "moderate"
    initial_documents: list[dict[str, Any]] = Field(default_factory=list)

    @field_validator("proposed_completion_date")
    @classmethod
    def validate_dates(cls, v: str, info) -> str:
        start = info.data.get("proposed_start_date")
        if start and v < start:
            raise ValueError("Proposed completion date must be on or after start date")
        return v


class MunicipalDecisionRequest(BaseModel):
    decision: Literal["approve", "reject", "request_corrections"]
    remarks: str = Field(..., min_length=3)


class ApplicationCloseRequest(BaseModel):
    remarks: str = Field(..., min_length=3)


# --- Utility Clearance & Asset Schemas ---
class UtilityClearanceActionRequest(BaseModel):
    status: Literal[
        "cleared",
        "cleared_with_conditions",
        "additional_info_requested",
        "site_inspection_requested",
        "rejected",
    ]
    utility_data_confidence: VerificationStatus = "unverified"
    conditions: Optional[str] = None
    remarks: str = Field(..., min_length=3)


class UtilityAssetCreateRequest(BaseModel):
    department: str = Field(..., min_length=2)
    asset_type: Literal[
        "high_voltage_cable",
        "low_voltage_cable",
        "water_pipeline",
        "sewer_line",
        "gas_pipeline",
        "ofc_duct",
        "stormwater_drain",
        "other",
    ]
    name: str = Field(..., min_length=2)
    description: Optional[str] = None
    road_segment_id: Optional[str] = None
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    geometry_geojson: Optional[dict[str, Any]] = None
    depth_estimate_m: Optional[float] = Field(None, ge=0, le=30)
    verification_status: VerificationStatus = "unverified"
    hazard_level: Literal["low", "medium", "high", "critical"] = "medium"


class UtilityAssetUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    depth_estimate_m: Optional[float] = Field(None, ge=0, le=30)
    verification_status: Optional[VerificationStatus] = None
    hazard_level: Optional[Literal["low", "medium", "high", "critical"]] = None
    latitude: Optional[float] = Field(None, ge=-90, le=90)
    longitude: Optional[float] = Field(None, ge=-180, le=180)


# --- Monitoring & Discrepancy Schemas ---
class ExcavationUpdateCreateRequest(BaseModel):
    stage: Literal["before", "during", "after", "completion"]
    progress_percent: int = Field(..., ge=0, le=100)
    actual_length_m: Optional[float] = Field(None, ge=0, le=50000)
    actual_width_m: Optional[float] = Field(None, ge=0, le=100)
    actual_depth_m: Optional[float] = Field(None, ge=0, le=30)
    gps_latitude: float = Field(..., ge=-90, le=90)
    gps_longitude: float = Field(..., ge=-180, le=180)
    captured_at: Optional[str] = None
    photo_urls: list[str] = Field(default_factory=list)
    notes: Optional[str] = None
    is_public_photo: bool = True


class DiscrepancyReviewRequest(BaseModel):
    status: Literal[
        "inspector_assigned",
        "resolved_with_amendment",
        "penalty_recommended",
        "dismissed",
    ]
    officer_review_notes: str = Field(..., min_length=3)
    inspector_id: Optional[str] = None


# --- Inspection Schemas ---
class InspectionAssignRequest(BaseModel):
    application_id: Optional[str] = None
    violation_id: Optional[str] = None
    complaint_id: Optional[str] = None
    inspector_id: str
    inspection_type: Literal[
        "routine",
        "discrepancy_verification",
        "restoration_verification",
        "utility_pre_check",
        "citizen_complaint",
    ]
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    instructions: str = Field(..., min_length=3)
    due_date: Optional[str] = None


class InspectionReportCreateRequest(BaseModel):
    assignment_id: str
    measured_length_m: Optional[float] = Field(None, ge=0)
    measured_width_m: Optional[float] = Field(None, ge=0)
    measured_depth_m: Optional[float] = Field(None, ge=0)
    checklist: dict[str, Any] = Field(default_factory=dict)
    findings: str = Field(..., min_length=3)
    remarks: Optional[str] = None
    restoration_verified: bool = False
    compliance_status: Literal[
        "compliant",
        "minor_deviation",
        "major_deviation",
        "restoration_passed",
        "restoration_failed",
    ]
    photo_urls: list[str] = Field(default_factory=list)
    gps_latitude: Optional[float] = None
    gps_longitude: Optional[float] = None


# --- Restoration Schemas ---
class RestorationSubmitRequest(BaseModel):
    surface_restored_type: str = Field(..., min_length=2)
    compaction_notes: Optional[str] = None
    contractor_remarks: str = Field(..., min_length=3)
    contractor_photo_urls: list[str] = Field(default_factory=list)


class RestorationVerifyRequest(BaseModel):
    inspector_verified: bool
    inspector_comments: str = Field(..., min_length=3)
    inspector_photo_urls: list[str] = Field(default_factory=list)


# --- Complaint Schemas ---
class ComplaintCreateRequest(BaseModel):
    citizen_name: str = Field(..., min_length=2)
    citizen_contact: Optional[str] = None
    road_segment_id: Optional[str] = None
    application_id: Optional[str] = None
    category: Literal[
        "unrestored_road",
        "unsafe_barricading",
        "waterlogging_or_debris",
        "unauthorized_digging",
        "traffic_obstruction",
        "utility_damage",
        "other",
    ]
    description: str = Field(..., min_length=5)
    location_description: str = Field(..., min_length=3)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    photo_urls: list[str] = Field(default_factory=list)


class ComplaintUpdateRequest(BaseModel):
    status: Optional[
        Literal["under_review", "inspector_assigned", "inspected", "resolved", "closed"]
    ] = None
    assigned_inspector_id: Optional[str] = None
    resolution_notes: Optional[str] = None
