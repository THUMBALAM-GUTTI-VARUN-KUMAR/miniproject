import json
from typing import Optional

from fastapi import APIRouter, Depends

from app.auth.security import get_optional_user
from app.db.database import get_db

router = APIRouter(prefix="/gis", tags=["GIS Map Layers"])

SAFETY_NOTICE = (
    "Underground utility records are not guaranteed complete. "
    "Absence of mapped utilities never implies an area is safe to dig."
)


@router.get("/layers")
def get_gis_layers(
    status_filter: Optional[str] = None,
    department: Optional[str] = None,
    contractor: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user: Optional[dict] = Depends(get_optional_user),
):
    is_officer = bool(
        user and user["role"] in ("municipal_officer", "utility_officer", "bescom_officer", "field_inspector")
    )
    is_contractor = bool(user and user["role"] == "contractor")

    query = "SELECT * FROM excavation_applications WHERE 1=1"
    params: list = []

    if status_filter:
        if status_filter == "planned":
            query += " AND status IN ('pending_utility_clearance', 'pending_municipal_review', 'approved')"
        elif status_filter == "active":
            query += " AND status IN ('in_progress', 'discrepancy_flagged', 'restoration_submitted', 'restoration_verified')"
        elif status_filter == "completed":
            query += " AND status IN ('completed', 'closed')"
        else:
            query += " AND status = ?"
            params.append(status_filter)

    if contractor and (is_officer or is_contractor):
        query += " AND lower(contractor_name) LIKE ?"
        params.append(f"%{contractor.lower()}%")

    if date_from:
        query += " AND proposed_start_date >= ?"
        params.append(date_from)
    if date_to:
        query += " AND proposed_completion_date <= ?"
        params.append(date_to)

    with get_db() as conn:
        app_rows = conn.execute(query, params).fetchall()
        excavations = []
        for r in app_rows:
            d = dict(r)
            depts = json.loads(d["utility_departments"]) if isinstance(d["utility_departments"], str) else d["utility_departments"]
            if department and not any(dep.upper() == department.upper() for dep in depts):
                continue

            boundary = json.loads(d["boundary_geojson"]) if d.get("boundary_geojson") else None
            # Categorize for public/map display
            if d["status"] in ("completed", "closed"):
                phase = "completed"
            elif d["status"] in ("in_progress", "discrepancy_flagged", "restoration_submitted", "restoration_verified"):
                phase = "active"
            elif d["status"] == "rejected":
                phase = "rejected"
            else:
                phase = "planned"

            item = {
                "id": d["id"],
                "application_number": d["application_number"],
                "road_name": d["road_name"],
                "location_description": d["location_description"],
                "ward_number": d["ward_number"],
                "latitude": d["latitude"],
                "longitude": d["longitude"],
                "boundary_geojson": boundary,
                "purpose": d["purpose"],
                "excavation_length_m": d["excavation_length_m"],
                "excavation_width_m": d["excavation_width_m"],
                "excavation_depth_m": d["excavation_depth_m"],
                "proposed_start_date": d["proposed_start_date"],
                "proposed_completion_date": d["proposed_completion_date"],
                "utility_departments": depts,
                "status": d["status"],
                "phase": phase,
                "traffic_impact": d["traffic_impact"],
                "public_disruption_summary": d["public_disruption_summary"],
            }
            # Include contractor name only for authorized officers/contractor (sanitized for citizens/public)
            if is_officer or (is_contractor and d["contractor_id"] == user["id"]):
                item["contractor_name"] = d["contractor_name"]
                item["municipal_remarks"] = d["municipal_remarks"]
            excavations.append(item)

        # Underground utility assets: strictly for officers (not exposed to citizens for security)
        utility_assets = []
        if is_officer:
            asset_rows = conn.execute("SELECT * FROM utility_assets ORDER BY department, asset_code").fetchall()
            for ar in asset_rows:
                ad = dict(ar)
                if ad.get("geometry_geojson"):
                    try:
                        ad["geometry_geojson"] = json.loads(ad["geometry_geojson"])
                    except Exception:
                        pass
                utility_assets.append(ad)

        # Complaints (public-safe fields only)
        cmp_rows = conn.execute(
            "SELECT id, complaint_number, category, description, location_description, latitude, longitude, status, created_at FROM complaints ORDER BY created_at DESC"
        ).fetchall()
        complaints = [dict(c) for c in cmp_rows]

        # Road segments
        seg_rows = conn.execute("SELECT * FROM road_segments").fetchall()
        road_segments = []
        for sr in seg_rows:
            sd = dict(sr)
            if sd.get("geometry_geojson"):
                try:
                    sd["geometry_geojson"] = json.loads(sd["geometry_geojson"])
                except Exception:
                    pass
            road_segments.append(sd)

    return {
        "excavations": excavations,
        "utility_assets": utility_assets,
        "complaints": complaints,
        "road_segments": road_segments,
        "safety_notice": SAFETY_NOTICE,
    }
