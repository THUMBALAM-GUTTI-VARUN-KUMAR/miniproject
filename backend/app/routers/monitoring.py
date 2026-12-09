import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status

from app.auth.security import require_roles
from app.db.database import (
    create_notification,
    get_db,
    log_audit,
    new_id,
    notify_role,
    utc_now,
)
from app.models.schemas import DiscrepancyReviewRequest, ExcavationUpdateCreateRequest

router = APIRouter(prefix="/monitoring", tags=["Excavation Monitoring & Discrepancy Detection"])


def _next_alert_code(conn) -> str:
    count = conn.execute("SELECT COUNT(*) FROM violations").fetchone()[0]
    return f"DISC-2026-{count + 1:04d}"


@router.post("/applications/{application_id}/updates", status_code=status.HTTP_201_CREATED)
def submit_excavation_update(
    application_id: str,
    payload: ExcavationUpdateCreateRequest,
    user: dict = Depends(require_roles("contractor")),
):
    now = utc_now()
    update_id = new_id()
    captured_at = payload.captured_at or now
    created_alerts: list[dict] = []

    with get_db() as conn:
        app_row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        if not app_row:
            raise HTTPException(status_code=404, detail="Excavation application not found")
        if app_row["contractor_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Contractors can only submit updates for their own applications")
        if app_row["status"] not in ("approved", "in_progress", "discrepancy_flagged", "restoration_submitted"):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot submit excavation progress updates while application status is '{app_row['status']}'. Must be approved or active.",
            )

        conn.execute(
            """INSERT INTO excavation_updates (
                id, application_id, submitted_by, stage, progress_percent,
                actual_length_m, actual_width_m, actual_depth_m,
                gps_latitude, gps_longitude, captured_at, photo_urls, notes, is_public_photo, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                update_id,
                application_id,
                user["id"],
                payload.stage,
                payload.progress_percent,
                payload.actual_length_m,
                payload.actual_width_m,
                payload.actual_depth_m,
                payload.gps_latitude,
                payload.gps_longitude,
                captured_at,
                json.dumps(payload.photo_urls),
                payload.notes,
                1 if payload.is_public_photo else 0,
                now,
            ),
        )

        # Automatic Discrepancy Detection: compare approved vs reported actual dimensions
        checks = [
            ("length_exceeded", "length", app_row["excavation_length_m"], payload.actual_length_m),
            ("width_exceeded", "width", app_row["excavation_width_m"], payload.actual_width_m),
            ("depth_exceeded", "depth", app_row["excavation_depth_m"], payload.actual_depth_m),
        ]

        for disc_type, label, approved_val, reported_val in checks:
            if reported_val is not None and approved_val and reported_val > approved_val:
                variance_pct = round(((reported_val - approved_val) / approved_val) * 100.0, 2)
                severity = "high" if variance_pct >= 25 else ("medium" if variance_pct >= 10 else "low")
                alert_id = new_id()
                alert_code = _next_alert_code(conn)
                system_note = (
                    f"System-generated discrepancy alert: Reported actual excavation {label} ({reported_val} m) "
                    f"exceeds approved {label} ({approved_val} m) by {variance_pct}%. "
                    f"This alert requires human officer review and field verification; it is not automatic proof of a legal violation."
                )

                conn.execute(
                    """INSERT INTO violations (
                        id, alert_code, application_id, excavation_update_id, discrepancy_type,
                        approved_value, reported_value, variance_percent, severity, status,
                        system_note, officer_review_notes, reviewed_by, reviewed_at, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open_for_review', ?, NULL, NULL, NULL, ?, ?)""",
                    (
                        alert_id,
                        alert_code,
                        application_id,
                        update_id,
                        disc_type,
                        approved_val,
                        reported_val,
                        variance_pct,
                        severity,
                        system_note,
                        now,
                        now,
                    ),
                )

                alert_dict = dict(conn.execute("SELECT * FROM violations WHERE id = ?", (alert_id,)).fetchone())
                created_alerts.append(alert_dict)

                notify_role(
                    conn,
                    "municipal_officer",
                    f"Discrepancy Alert {alert_code}: {app_row['application_number']}",
                    f"Reported {label} ({reported_val}m) exceeds approved ({approved_val}m) by {variance_pct}% on {app_row['road_name']}. Human review required.",
                    "discrepancy",
                    "violation",
                    alert_id,
                )

                log_audit(
                    conn,
                    user,
                    "DISCREPANCY_ALERT_CREATED",
                    "violation",
                    alert_id,
                    {
                        "alert_code": alert_code,
                        "application_number": app_row["application_number"],
                        "discrepancy_type": disc_type,
                        "approved_value": approved_val,
                        "reported_value": reported_val,
                        "variance_percent": variance_pct,
                    },
                )

        prev_status = app_row["status"]
        if created_alerts:
            new_status = "discrepancy_flagged"
            remark = f"Discrepancy alert(s) triggered: {', '.join(a['alert_code'] for a in created_alerts)}."
        elif prev_status == "approved":
            new_status = "in_progress"
            remark = f"Excavation work started ({payload.stage}, {payload.progress_percent}%)."
        else:
            new_status = prev_status
            remark = None

        if new_status != prev_status:
            conn.execute(
                "UPDATE excavation_applications SET status = ?, updated_at = ? WHERE id = ?",
                (new_status, now, application_id),
            )
            conn.execute(
                """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (new_id(), application_id, prev_status, new_status, user["id"], user["role"], remark, now),
            )

        log_audit(
            conn,
            user,
            "EXCAVATION_UPDATE_SUBMITTED",
            "excavation_update",
            update_id,
            {
                "application_id": application_id,
                "stage": payload.stage,
                "progress_percent": payload.progress_percent,
                "actual_length_m": payload.actual_length_m,
                "discrepancies_detected": len(created_alerts),
            },
        )

        upd_row = dict(conn.execute("SELECT * FROM excavation_updates WHERE id = ?", (update_id,)).fetchone())
        upd_row["photo_urls"] = json.loads(upd_row["photo_urls"])
        upd_row["is_public_photo"] = bool(upd_row["is_public_photo"])

    return {
        "update": upd_row,
        "discrepancies_detected": created_alerts,
    }


@router.get("/discrepancies")
def list_discrepancies(
    status_filter: Optional[str] = None,
    user: dict = Depends(require_roles("municipal_officer", "field_inspector")),
):
    query = """
        SELECT v.*, a.application_number, a.road_name, a.location_description,
               a.contractor_name, a.excavation_length_m, a.excavation_width_m, a.excavation_depth_m,
               p.full_name AS reviewed_by_name
        FROM violations v
        JOIN excavation_applications a ON a.id = v.application_id
        LEFT JOIN profiles p ON p.id = v.reviewed_by
        WHERE 1=1
    """
    params: list = []
    if status_filter:
        query += " AND v.status = ?"
        params.append(status_filter)
    query += " ORDER BY v.created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
    return {"discrepancies": [dict(r) for r in rows]}


@router.post("/discrepancies/{discrepancy_id}/review")
def review_discrepancy(
    discrepancy_id: str,
    payload: DiscrepancyReviewRequest,
    user: dict = Depends(require_roles("municipal_officer")),
):
    now = utc_now()
    with get_db() as conn:
        vio = conn.execute("SELECT * FROM violations WHERE id = ?", (discrepancy_id,)).fetchone()
        if not vio:
            raise HTTPException(status_code=404, detail="Discrepancy alert not found")

        app_row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (vio["application_id"],)).fetchone()

        conn.execute(
            """UPDATE violations
               SET status = ?, officer_review_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
               WHERE id = ?""",
            (payload.status, payload.officer_review_notes, user["id"], now, now, discrepancy_id),
        )

        assignment = None
        if payload.status == "inspector_assigned":
            if not payload.inspector_id:
                raise HTTPException(status_code=400, detail="inspector_id is required when assigning an inspector")
            asg_id = new_id()
            conn.execute(
                """INSERT INTO inspection_assignments (
                    id, application_id, violation_id, complaint_id, inspector_id, assigned_by,
                    inspection_type, priority, status, instructions, due_date, created_at, updated_at
                ) VALUES (?, ?, ?, NULL, ?, ?, 'discrepancy_verification', 'high', 'assigned', ?, NULL, ?, ?)""",
                (
                    asg_id,
                    vio["application_id"],
                    discrepancy_id,
                    payload.inspector_id,
                    user["id"],
                    payload.officer_review_notes,
                    now,
                    now,
                ),
            )
            create_notification(
                conn,
                payload.inspector_id,
                f"Discrepancy Inspection Assigned: {vio['alert_code']}",
                f"Verify reported dimension variance on {app_row['application_number']} ({app_row['road_name']}).",
                "inspection",
                "assignment",
                asg_id,
            )
            assignment = dict(conn.execute("SELECT * FROM inspection_assignments WHERE id = ?", (asg_id,)).fetchone())

        log_audit(
            conn,
            user,
            "DISCREPANCY_REVIEWED",
            "violation",
            discrepancy_id,
            {"status": payload.status, "notes": payload.officer_review_notes, "inspector_id": payload.inspector_id},
        )
        updated = dict(conn.execute("SELECT * FROM violations WHERE id = ?", (discrepancy_id,)).fetchone())

    return {"discrepancy": updated, "assignment": assignment}
