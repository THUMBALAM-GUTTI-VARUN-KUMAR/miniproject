import json
from typing import Optional

from fastapi import APIRouter, HTTPException

from app.db.database import get_db

router = APIRouter(prefix="/public", tags=["Citizen Portal & Digital Excavation Passport"])


@router.get("/excavations")
def public_excavations(phase: Optional[str] = None):
    """
    Publicly accessible sanitized list of road excavations.
    Strictly excludes private contractor documents, internal officer emails, phone numbers, and internal review notes.
    """
    with get_db() as conn:
        rows = conn.execute(
            """SELECT id, application_number, road_segment_id, road_name, location_description, ward_number,
                      latitude, longitude, purpose, excavation_length_m, excavation_width_m, excavation_depth_m,
                      proposed_start_date, proposed_completion_date, utility_departments, status,
                      public_disruption_summary, traffic_impact, created_at, closed_at
               FROM excavation_applications
               WHERE status != 'draft' AND status != 'rejected'
               ORDER BY created_at DESC"""
        ).fetchall()

        results = []
        for r in rows:
            d = dict(r)
            d["utility_departments"] = json.loads(d["utility_departments"]) if isinstance(d["utility_departments"], str) else d["utility_departments"]
            if d["status"] in ("completed", "closed"):
                p = "completed"
            elif d["status"] in ("in_progress", "discrepancy_flagged", "restoration_submitted", "restoration_verified"):
                p = "active"
            else:
                p = "planned"
            d["phase"] = p
            if phase and p != phase:
                continue

            # Only public photos
            photos = [
                pr["file_url"]
                for pr in conn.execute(
                    "SELECT file_url FROM application_documents WHERE application_id = ? AND is_public = 1",
                    (d["id"],),
                ).fetchall()
            ]
            upd_photos = conn.execute(
                "SELECT photo_urls FROM excavation_updates WHERE application_id = ? AND is_public_photo = 1",
                (d["id"],),
            ).fetchall()
            for up in upd_photos:
                try:
                    photos.extend(json.loads(up["photo_urls"]))
                except Exception:
                    pass
            d["public_photos"] = list(dict.fromkeys(photos))

            # Public restoration summary
            rst = conn.execute(
                "SELECT surface_restored_type, inspector_verified, corporation_status, closed_at FROM restoration_records WHERE application_id = ?",
                (d["id"],),
            ).fetchone()
            d["restoration_status"] = dict(rst) if rst else None
            results.append(d)

    return {"excavations": results, "total": len(results)}


@router.get("/road-segments")
def list_road_segments():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM road_segments ORDER BY road_name").fetchall()
        segments = []
        for r in rows:
            sd = dict(r)
            if sd.get("geometry_geojson"):
                try:
                    sd["geometry_geojson"] = json.loads(sd["geometry_geojson"])
                except Exception:
                    pass
            exc_count = conn.execute(
                "SELECT COUNT(*) FROM excavation_applications WHERE road_segment_id = ? AND status != 'draft'",
                (sd["id"],),
            ).fetchone()[0]
            cmp_count = conn.execute(
                "SELECT COUNT(*) FROM complaints WHERE road_segment_id = ?",
                (sd["id"],),
            ).fetchone()[0]
            sd["excavation_count"] = exc_count
            sd["complaint_count"] = cmp_count
            segments.append(sd)
    return {"road_segments": segments}


@router.get("/passport/{segment_id}")
def get_excavation_passport(segment_id: str):
    """
    Digital Excavation Passport: location-wise historical record of a road segment.
    Sanitized for public transparency while preserving full historical excavation, dimension, clearance, inspection, restoration, and complaint history.
    """
    with get_db() as conn:
        seg_row = conn.execute("SELECT * FROM road_segments WHERE id = ?", (segment_id,)).fetchone()
        if not seg_row:
            raise HTTPException(status_code=404, detail="Road segment not found")
        segment = dict(seg_row)
        if segment.get("geometry_geojson"):
            try:
                segment["geometry_geojson"] = json.loads(segment["geometry_geojson"])
            except Exception:
                pass

        app_rows = conn.execute(
            """SELECT id, application_number, contractor_name, road_name, location_description,
                      purpose, excavation_length_m, excavation_width_m, excavation_depth_m,
                      proposed_start_date, proposed_completion_date, utility_departments,
                      status, public_disruption_summary, traffic_impact, created_at, approved_at, closed_at
               FROM excavation_applications
               WHERE road_segment_id = ? AND status != 'draft'
               ORDER BY created_at DESC""",
            (segment_id,),
        ).fetchall()

        excavation_history = []
        for ar in app_rows:
            ad = dict(ar)
            ad["utility_departments"] = json.loads(ad["utility_departments"]) if isinstance(ad["utility_departments"], str) else ad["utility_departments"]

            # Latest reported actual dimensions
            latest_upd = conn.execute(
                """SELECT actual_length_m, actual_width_m, actual_depth_m, progress_percent, stage, captured_at
                   FROM excavation_updates
                   WHERE application_id = ? AND actual_length_m IS NOT NULL
                   ORDER BY created_at DESC LIMIT 1""",
                (ad["id"],),
            ).fetchone()
            ad["reported_actual_dimensions"] = dict(latest_upd) if latest_upd else None

            # Utility clearances summary (no internal officer PII)
            clrs = [
                dict(c)
                for c in conn.execute(
                    "SELECT department, status, utility_data_confidence, responded_at FROM utility_clearances WHERE application_id = ?",
                    (ad["id"],),
                ).fetchall()
            ]
            ad["utility_clearances"] = clrs

            # Public inspection summary
            insps = [
                dict(i)
                for i in conn.execute(
                    "SELECT compliance_status, restoration_verified, measured_length_m, submitted_at FROM inspections WHERE application_id = ? ORDER BY submitted_at DESC",
                    (ad["id"],),
                ).fetchall()
            ]
            for i in insps:
                i["restoration_verified"] = bool(i["restoration_verified"])
            ad["inspections"] = insps

            # Restoration record summary
            rst = conn.execute(
                "SELECT surface_restored_type, inspector_verified, corporation_status, submitted_at, verified_at, closed_at FROM restoration_records WHERE application_id = ?",
                (ad["id"],),
            ).fetchone()
            if rst:
                rd = dict(rst)
                if rd["inspector_verified"] is not None:
                    rd["inspector_verified"] = bool(rd["inspector_verified"])
                ad["restoration"] = rd
            else:
                ad["restoration"] = None

            # Public photographs only
            photos = [
                p["file_url"]
                for p in conn.execute(
                    "SELECT file_url FROM application_documents WHERE application_id = ? AND is_public = 1",
                    (ad["id"],),
                ).fetchall()
            ]
            for up in conn.execute(
                "SELECT photo_urls FROM excavation_updates WHERE application_id = ? AND is_public_photo = 1",
                (ad["id"],),
            ).fetchall():
                try:
                    photos.extend(json.loads(up["photo_urls"]))
                except Exception:
                    pass
            ad["public_photos"] = list(dict.fromkeys(photos))
            excavation_history.append(ad)

        complaints = [
            dict(c)
            for c in conn.execute(
                """SELECT id, complaint_number, category, description, location_description,
                          status, resolution_notes, created_at, resolved_at
                   FROM complaints
                   WHERE road_segment_id = ?
                   ORDER BY created_at DESC""",
                (segment_id,),
            ).fetchall()
        ]

    return {
        "road_segment": segment,
        "excavations": excavation_history,
        "complaints": complaints,
        "summary": {
            "total_excavations": len(excavation_history),
            "completed_excavations": sum(1 for e in excavation_history if e["status"] in ("completed", "closed")),
            "active_excavations": sum(1 for e in excavation_history if e["status"] in ("in_progress", "discrepancy_flagged", "restoration_submitted", "restoration_verified")),
            "total_complaints": len(complaints),
        },
    }
