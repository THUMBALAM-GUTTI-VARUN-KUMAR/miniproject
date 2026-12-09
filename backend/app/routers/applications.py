import json
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status

from app.auth.security import get_current_user, require_roles
from app.config import settings
from app.db.database import (
    get_db,
    hydrate_application,
    log_audit,
    new_id,
    notify_role,
    utc_now,
)
from app.models.schemas import ApplicationCreateRequest

router = APIRouter(prefix="/applications", tags=["Excavation Applications"])


def _next_application_number(conn) -> str:
    count = conn.execute("SELECT COUNT(*) FROM excavation_applications").fetchone()[0]
    return f"RS-2026-{count + 1:04d}"


@router.get("")
def list_applications(
    status_filter: Optional[str] = Query(None, alias="status"),
    department: Optional[str] = None,
    contractor: Optional[str] = None,
    search: Optional[str] = None,
    user: dict = Depends(
        require_roles(
            "municipal_officer",
            "contractor",
            "utility_officer",
            "bescom_officer",
            "field_inspector",
        )
    ),
):
    query = "SELECT * FROM excavation_applications WHERE 1=1"
    params: list = []

    if user["role"] == "contractor":
        query += " AND contractor_id = ?"
        params.append(user["id"])

    if status_filter:
        query += " AND status = ?"
        params.append(status_filter)

    if contractor:
        query += " AND lower(contractor_name) LIKE ?"
        params.append(f"%{contractor.lower()}%")

    if search:
        query += " AND (lower(application_number) LIKE ? OR lower(road_name) LIKE ? OR lower(location_description) LIKE ? OR lower(purpose) LIKE ?)"
        s = f"%{search.lower()}%"
        params.extend([s, s, s, s])

    query += " ORDER BY created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
        apps = [hydrate_application(conn, r) for r in rows]

    if department:
        dept_upper = department.upper()
        apps = [
            a for a in apps
            if any(d.upper() == dept_upper for d in a.get("utility_departments", []))
        ]

    return {"applications": apps, "total": len(apps)}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_application(
    payload: ApplicationCreateRequest,
    user: dict = Depends(require_roles("contractor")),
):
    now = utc_now()
    app_id = new_id()
    normalized_depts = list(dict.fromkeys([d.strip() for d in payload.utility_departments if d.strip()]))
    if not normalized_depts:
        raise HTTPException(status_code=400, detail="At least one utility department must be selected")

    with get_db() as conn:
        app_number = _next_application_number(conn)
        road_segment_id = payload.road_segment_id
        if not road_segment_id:
            seg = conn.execute(
                "SELECT id FROM road_segments WHERE lower(road_name) LIKE ? LIMIT 1",
                (f"%{payload.road_name.lower()}%",),
            ).fetchone()
            road_segment_id = seg["id"] if seg else None

        boundary = payload.boundary_geojson
        if not boundary:
            # Generate a small approximate bounding polygon around the excavation coordinate
            lat, lng = payload.latitude, payload.longitude
            d_lat = 0.00025
            d_lng = 0.00018
            boundary = {
                "type": "Polygon",
                "coordinates": [[[lng - d_lng, lat + d_lat], [lng + d_lng, lat + d_lat], [lng + d_lng, lat - d_lat], [lng - d_lng, lat - d_lat], [lng - d_lng, lat + d_lat]]],
            }

        conn.execute(
            """INSERT INTO excavation_applications (
                id, application_number, contractor_id, contractor_name, road_segment_id, road_name,
                location_description, ward_number, latitude, longitude, boundary_geojson, purpose,
                excavation_length_m, excavation_width_m, excavation_depth_m, proposed_start_date,
                proposed_completion_date, utility_departments, status, municipal_remarks,
                approved_by, approved_at, closed_by, closed_at, public_disruption_summary,
                traffic_impact, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_utility_clearance', NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?)""",
            (
                app_id,
                app_number,
                user["id"],
                user.get("organization") or user["full_name"],
                road_segment_id,
                payload.road_name.strip(),
                payload.location_description.strip(),
                payload.ward_number,
                payload.latitude,
                payload.longitude,
                json.dumps(boundary),
                payload.purpose.strip(),
                payload.excavation_length_m,
                payload.excavation_width_m,
                payload.excavation_depth_m,
                payload.proposed_start_date,
                payload.proposed_completion_date,
                json.dumps(normalized_depts),
                payload.public_disruption_summary or f"Planned excavation for {payload.purpose.strip()} on {payload.road_name.strip()}.",
                payload.traffic_impact,
                now,
                now,
            ),
        )

        # Create utility clearance requests for each involved department
        for dept in normalized_depts:
            conn.execute(
                """INSERT INTO utility_clearances (id, application_id, department, officer_id, status, utility_data_confidence, created_at, updated_at)
                   VALUES (?, ?, ?, NULL, 'pending', 'unknown', ?, ?)""",
                (new_id(), app_id, dept, now, now),
            )
            if dept.upper() == "BESCOM":
                notify_role(
                    conn,
                    "bescom_officer",
                    f"Clearance Required: {app_number}",
                    f"New {payload.excavation_length_m}m excavation on {payload.road_name} awaits BESCOM clearance.",
                    "warning",
                    "application",
                    app_id,
                )
            else:
                notify_role(
                    conn,
                    "utility_officer",
                    f"Clearance Required: {app_number}",
                    f"New {payload.excavation_length_m}m excavation on {payload.road_name} awaits {dept} clearance.",
                    "warning",
                    "application",
                    app_id,
                )

        # Save any initial document metadata
        for doc in payload.initial_documents:
            conn.execute(
                """INSERT INTO application_documents (id, application_id, uploaded_by, document_type, file_name, file_url, mime_type, file_size_bytes, is_public, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    new_id(),
                    app_id,
                    user["id"],
                    doc.get("document_type", "other"),
                    doc.get("file_name", "document.pdf"),
                    doc.get("file_url", ""),
                    doc.get("mime_type", "application/octet-stream"),
                    doc.get("file_size_bytes", 0),
                    1 if doc.get("document_type") == "site_photo_before" else 0,
                    now,
                ),
            )

        conn.execute(
            """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
               VALUES (?, ?, NULL, 'pending_utility_clearance', ?, ?, ?, ?)""",
            (new_id(), app_id, user["id"], user["role"], "Application submitted by contractor.", now),
        )

        notify_role(
            conn,
            "municipal_officer",
            f"New Application Submitted: {app_number}",
            f"{user.get('organization') or user['full_name']} submitted a {payload.excavation_length_m}m excavation request on {payload.road_name}.",
            "info",
            "application",
            app_id,
        )

        log_audit(
            conn,
            user,
            "APPLICATION_SUBMITTED",
            "excavation_application",
            app_id,
            {"application_number": app_number, "length_m": payload.excavation_length_m, "departments": normalized_depts},
        )

        row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (app_id,)).fetchone()
        return {"application": hydrate_application(conn, row)}


@router.get("/{application_id}")
def get_application(
    application_id: str,
    user: dict = Depends(
        require_roles(
            "municipal_officer",
            "contractor",
            "utility_officer",
            "bescom_officer",
            "field_inspector",
        )
    ),
):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Excavation application not found")
        if user["role"] == "contractor" and row["contractor_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Contractors can only view their own applications")
        return {"application": hydrate_application(conn, row)}


@router.post("/{application_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_application_document(
    application_id: str,
    document_type: str = Form("other"),
    file: UploadFile = File(...),
    user: dict = Depends(require_roles("contractor", "municipal_officer", "field_inspector")),
):
    with get_db() as conn:
        app_row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        if not app_row:
            raise HTTPException(status_code=404, detail="Application not found")
        if user["role"] == "contractor" and app_row["contractor_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Cannot upload documents to another contractor's application")

    safe_ext = Path(file.filename or "file.bin").suffix[:10]
    stored_name = f"{new_id()}{safe_ext}"
    dest = settings.UPLOAD_DIR / stored_name
    content = await file.read()
    dest.write_bytes(content)

    doc_id = new_id()
    now = utc_now()
    file_url = f"/api/uploads/{stored_name}"
    is_public = 1 if document_type == "site_photo_before" else 0

    with get_db() as conn:
        conn.execute(
            """INSERT INTO application_documents (id, application_id, uploaded_by, document_type, file_name, file_url, mime_type, file_size_bytes, is_public, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                doc_id,
                application_id,
                user["id"],
                document_type,
                file.filename or stored_name,
                file_url,
                file.content_type or "application/octet-stream",
                len(content),
                is_public,
                now,
            ),
        )
        log_audit(conn, user, "DOCUMENT_UPLOADED", "application_document", doc_id, {"application_id": application_id, "document_type": document_type})

    return {
        "document": {
            "id": doc_id,
            "application_id": application_id,
            "document_type": document_type,
            "file_name": file.filename or stored_name,
            "file_url": file_url,
            "mime_type": file.content_type,
            "file_size_bytes": len(content),
            "is_public": bool(is_public),
            "created_at": now,
        }
    }
