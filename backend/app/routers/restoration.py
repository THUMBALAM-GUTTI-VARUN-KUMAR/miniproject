import json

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
from app.models.schemas import RestorationSubmitRequest, RestorationVerifyRequest

router = APIRouter(prefix="/restoration", tags=["Restoration Management"])


@router.post("/applications/{application_id}/submit", status_code=status.HTTP_201_CREATED)
def submit_restoration(
    application_id: str,
    payload: RestorationSubmitRequest,
    user: dict = Depends(require_roles("contractor")),
):
    now = utc_now()
    with get_db() as conn:
        app_row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        if not app_row:
            raise HTTPException(status_code=404, detail="Application not found")
        if app_row["contractor_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Only the owning contractor can submit restoration evidence")
        if app_row["status"] not in ("approved", "in_progress", "discrepancy_flagged", "restoration_submitted"):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot submit restoration while application status is '{app_row['status']}'.",
            )

        existing = conn.execute(
            "SELECT id FROM restoration_records WHERE application_id = ?", (application_id,)
        ).fetchone()

        if existing:
            rst_id = existing["id"]
            conn.execute(
                """UPDATE restoration_records
                   SET surface_restored_type = ?, compaction_notes = ?, contractor_remarks = ?,
                       contractor_photo_urls = ?, submitted_at = ?, corporation_status = 'pending_inspection', updated_at = ?
                   WHERE id = ?""",
                (
                    payload.surface_restored_type,
                    payload.compaction_notes,
                    payload.contractor_remarks,
                    json.dumps(payload.contractor_photo_urls),
                    now,
                    now,
                    rst_id,
                ),
            )
        else:
            rst_id = new_id()
            conn.execute(
                """INSERT INTO restoration_records (
                    id, application_id, contractor_id, surface_restored_type, compaction_notes,
                    contractor_remarks, contractor_photo_urls, submitted_at, inspector_photo_urls,
                    corporation_status, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', 'pending_inspection', ?)""",
                (
                    rst_id,
                    application_id,
                    user["id"],
                    payload.surface_restored_type,
                    payload.compaction_notes,
                    payload.contractor_remarks,
                    json.dumps(payload.contractor_photo_urls),
                    now,
                    now,
                ),
            )

        prev_status = app_row["status"]
        conn.execute(
            "UPDATE excavation_applications SET status = 'restoration_submitted', updated_at = ? WHERE id = ?",
            (now, application_id),
        )
        conn.execute(
            """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
               VALUES (?, ?, ?, 'restoration_submitted', ?, ?, ?, ?)""",
            (
                new_id(),
                application_id,
                prev_status,
                user["id"],
                user["role"],
                f"Contractor submitted restoration evidence ({payload.surface_restored_type}) and requested final inspection.",
                now,
            ),
        )

        # Auto-assign restoration verification if an active field inspector exists, or notify municipal officer
        notify_role(
            conn,
            "municipal_officer",
            f"Restoration Submitted: {app_row['application_number']}",
            f"{app_row['contractor_name']} submitted restoration evidence on {app_row['road_name']} and requested final inspection.",
            "inspection",
            "application",
            application_id,
        )

        log_audit(
            conn,
            user,
            "RESTORATION_SUBMITTED",
            "restoration_record",
            rst_id,
            {"application_id": application_id, "surface_type": payload.surface_restored_type},
        )

        rec = dict(conn.execute("SELECT * FROM restoration_records WHERE id = ?", (rst_id,)).fetchone())
        rec["contractor_photo_urls"] = json.loads(rec["contractor_photo_urls"])
        rec["inspector_photo_urls"] = json.loads(rec["inspector_photo_urls"])

    return {"restoration": rec}


@router.post("/applications/{application_id}/verify")
def verify_restoration(
    application_id: str,
    payload: RestorationVerifyRequest,
    user: dict = Depends(require_roles("field_inspector")),
):
    now = utc_now()
    with get_db() as conn:
        app_row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        if not app_row:
            raise HTTPException(status_code=404, detail="Application not found")

        rst = conn.execute("SELECT * FROM restoration_records WHERE application_id = ?", (application_id,)).fetchone()
        if not rst:
            raise HTTPException(status_code=400, detail="Contractor has not submitted restoration evidence yet")

        corp_status = "verified_by_inspector" if payload.inspector_verified else "rework_required"
        conn.execute(
            """UPDATE restoration_records
               SET inspector_id = ?, inspector_verified = ?, inspector_comments = ?,
                   inspector_photo_urls = ?, verified_at = ?, corporation_status = ?, updated_at = ?
               WHERE application_id = ?""",
            (
                user["id"],
                1 if payload.inspector_verified else 0,
                payload.inspector_comments,
                json.dumps(payload.inspector_photo_urls),
                now,
                corp_status,
                now,
                application_id,
            ),
        )

        prev_status = app_row["status"]
        new_status = "restoration_verified" if payload.inspector_verified else "in_progress"
        conn.execute(
            "UPDATE excavation_applications SET status = ?, updated_at = ? WHERE id = ?",
            (new_status, now, application_id),
        )
        conn.execute(
            """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (new_id(), application_id, prev_status, new_status, user["id"], user["role"], payload.inspector_comments, now),
        )

        # Complete any open restoration verification assignment for this inspector
        conn.execute(
            """UPDATE inspection_assignments
               SET status = 'completed', updated_at = ?
               WHERE application_id = ? AND inspector_id = ? AND inspection_type = 'restoration_verification' AND status != 'completed'""",
            (now, application_id, user["id"]),
        )

        notify_role(
            conn,
            "municipal_officer",
            f"Restoration {'Verified' if payload.inspector_verified else 'Needs Rework'}: {app_row['application_number']}",
            f"Field Inspector {user['full_name']}: {payload.inspector_comments}",
            "approval" if payload.inspector_verified else "warning",
            "application",
            application_id,
        )
        create_notification(
            conn,
            app_row["contractor_id"],
            f"Restoration Inspection Result: {app_row['application_number']}",
            payload.inspector_comments,
            "approval" if payload.inspector_verified else "warning",
            "application",
            application_id,
        )

        log_audit(
            conn,
            user,
            "RESTORATION_VERIFIED" if payload.inspector_verified else "RESTORATION_REWORK_REQUIRED",
            "restoration_record",
            rst["id"],
            {"application_id": application_id, "verified": payload.inspector_verified},
        )

        rec = dict(conn.execute("SELECT * FROM restoration_records WHERE application_id = ?", (application_id,)).fetchone())
        rec["contractor_photo_urls"] = json.loads(rec["contractor_photo_urls"])
        rec["inspector_photo_urls"] = json.loads(rec["inspector_photo_urls"])
        rec["inspector_verified"] = bool(rec["inspector_verified"])

    return {"restoration": rec}
