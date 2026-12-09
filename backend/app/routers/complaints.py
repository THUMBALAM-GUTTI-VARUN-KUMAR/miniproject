import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth.security import get_current_user, get_optional_user, require_roles
from app.db.database import (
    create_notification,
    get_db,
    log_audit,
    new_id,
    notify_role,
    utc_now,
)
from app.models.schemas import ComplaintCreateRequest, ComplaintUpdateRequest

router = APIRouter(prefix="/complaints", tags=["Citizen Complaints"])


def _next_complaint_number(conn) -> str:
    count = conn.execute("SELECT COUNT(*) FROM complaints").fetchone()[0]
    return f"CMP-2026-{count + 1:04d}"


@router.post("", status_code=status.HTTP_201_CREATED)
def submit_complaint(
    payload: ComplaintCreateRequest,
    user: Optional[dict] = Depends(get_optional_user),
):
    now = utc_now()
    cmp_id = new_id()
    with get_db() as conn:
        cmp_number = _next_complaint_number(conn)
        road_segment_id = payload.road_segment_id
        if not road_segment_id:
            seg = conn.execute(
                "SELECT id FROM road_segments WHERE lower(road_name) LIKE ? OR lower(locality) LIKE ? LIMIT 1",
                (f"%{payload.location_description.lower()[:12]}%", f"%{payload.location_description.lower()[:12]}%"),
            ).fetchone()
            road_segment_id = seg["id"] if seg else None

        conn.execute(
            """INSERT INTO complaints (
                id, complaint_number, citizen_id, citizen_name, citizen_contact,
                road_segment_id, application_id, category, description, location_description,
                latitude, longitude, photo_urls, status, assigned_inspector_id,
                resolution_notes, resolved_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', NULL, NULL, NULL, ?, ?)""",
            (
                cmp_id,
                cmp_number,
                user["id"] if user else None,
                payload.citizen_name.strip(),
                payload.citizen_contact,
                road_segment_id,
                payload.application_id,
                payload.category,
                payload.description.strip(),
                payload.location_description.strip(),
                payload.latitude,
                payload.longitude,
                json.dumps(payload.photo_urls),
                now,
                now,
            ),
        )

        notify_role(
            conn,
            "municipal_officer",
            f"New Citizen Complaint: {cmp_number}",
            f"{payload.category.replace('_', ' ').title()} reported at {payload.location_description}.",
            "complaint",
            "complaint",
            cmp_id,
        )

        log_audit(
            conn,
            user,
            "COMPLAINT_SUBMITTED",
            "complaint",
            cmp_id,
            {"complaint_number": cmp_number, "category": payload.category},
        )
        row = dict(conn.execute("SELECT * FROM complaints WHERE id = ?", (cmp_id,)).fetchone())
        row["photo_urls"] = json.loads(row["photo_urls"])

    return {"complaint": row}


@router.get("/track/{complaint_number}")
def track_complaint(complaint_number: str):
    with get_db() as conn:
        row = conn.execute(
            """SELECT c.id, c.complaint_number, c.category, c.description, c.location_description,
                      c.latitude, c.longitude, c.photo_urls, c.status, c.resolution_notes,
                      c.resolved_at, c.created_at, c.updated_at,
                      CASE WHEN c.assigned_inspector_id IS NOT NULL THEN 'Assigned to Field Inspector' ELSE NULL END AS assignment_status
               FROM complaints c
               WHERE upper(c.complaint_number) = upper(?)""",
            (complaint_number.strip(),),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Complaint not found")
        d = dict(row)
        d["photo_urls"] = json.loads(d["photo_urls"])
    return {"complaint": d}


@router.get("")
def list_complaints(
    status_filter: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    query = """
        SELECT c.*, p.full_name AS assigned_inspector_name
        FROM complaints c
        LEFT JOIN profiles p ON p.id = c.assigned_inspector_id
        WHERE 1=1
    """
    params: list = []

    if user["role"] == "citizen":
        query += " AND c.citizen_id = ?"
        params.append(user["id"])
    elif user["role"] == "field_inspector":
        query += " AND c.assigned_inspector_id = ?"
        params.append(user["id"])
    elif user["role"] != "municipal_officer":
        raise HTTPException(status_code=403, detail="Not authorized to list complaints")

    if status_filter:
        query += " AND c.status = ?"
        params.append(status_filter)

    query += " ORDER BY c.created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
        items = []
        for r in rows:
            d = dict(r)
            d["photo_urls"] = json.loads(d["photo_urls"])
            # Do not expose internal officer details to citizens
            if user["role"] == "citizen":
                d.pop("assigned_inspector_name", None)
                d["inspector_assigned"] = bool(d.get("assigned_inspector_id"))
                d.pop("assigned_inspector_id", None)
            items.append(d)

    return {"complaints": items}


@router.patch("/{complaint_id}")
def update_complaint(
    complaint_id: str,
    payload: ComplaintUpdateRequest,
    user: dict = Depends(require_roles("municipal_officer", "field_inspector")),
):
    now = utc_now()
    with get_db() as conn:
        cmp_row = conn.execute("SELECT * FROM complaints WHERE id = ?", (complaint_id,)).fetchone()
        if not cmp_row:
            raise HTTPException(status_code=404, detail="Complaint not found")

        if user["role"] == "field_inspector" and cmp_row["assigned_inspector_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Field inspectors can only update complaints assigned to them")

        new_status = payload.status or cmp_row["status"]
        inspector_id = payload.assigned_inspector_id if payload.assigned_inspector_id is not None else cmp_row["assigned_inspector_id"]
        notes = payload.resolution_notes if payload.resolution_notes is not None else cmp_row["resolution_notes"]
        resolved_at = now if new_status in ("resolved", "closed") else cmp_row["resolved_at"]

        conn.execute(
            """UPDATE complaints
               SET status = ?, assigned_inspector_id = ?, resolution_notes = ?, resolved_at = ?, updated_at = ?
               WHERE id = ?""",
            (new_status, inspector_id, notes, resolved_at, now, complaint_id),
        )

        # If municipal officer assigns an inspector, also create an inspection assignment
        if user["role"] == "municipal_officer" and payload.assigned_inspector_id and payload.assigned_inspector_id != cmp_row["assigned_inspector_id"]:
            asg_id = new_id()
            conn.execute(
                """INSERT INTO inspection_assignments (
                    id, application_id, violation_id, complaint_id, inspector_id, assigned_by,
                    inspection_type, priority, status, instructions, due_date, created_at, updated_at
                ) VALUES (?, ?, NULL, ?, ?, ?, 'citizen_complaint', 'high', 'assigned', ?, NULL, ?, ?)""",
                (
                    asg_id,
                    cmp_row["application_id"],
                    complaint_id,
                    payload.assigned_inspector_id,
                    user["id"],
                    f"Investigate citizen complaint {cmp_row['complaint_number']}: {cmp_row['description']}",
                    now,
                    now,
                ),
            )
            create_notification(
                conn,
                payload.assigned_inspector_id,
                f"Complaint Inspection Assigned: {cmp_row['complaint_number']}",
                f"Inspect {cmp_row['location_description']} ({cmp_row['category'].replace('_', ' ')}).",
                "complaint",
                "assignment",
                asg_id,
            )

        if cmp_row["citizen_id"]:
            create_notification(
                conn,
                cmp_row["citizen_id"],
                f"Complaint Update: {cmp_row['complaint_number']}",
                f"Status updated to '{new_status.replace('_', ' ')}'. {notes or ''}".strip(),
                "complaint",
                "complaint",
                complaint_id,
            )

        log_audit(
            conn,
            user,
            "COMPLAINT_UPDATED",
            "complaint",
            complaint_id,
            {"status": new_status, "assigned_inspector_id": inspector_id},
        )
        updated = dict(conn.execute("SELECT * FROM complaints WHERE id = ?", (complaint_id,)).fetchone())
        updated["photo_urls"] = json.loads(updated["photo_urls"])

    return {"complaint": updated}
