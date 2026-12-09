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
from app.models.schemas import InspectionAssignRequest, InspectionReportCreateRequest

router = APIRouter(prefix="/inspections", tags=["Field Inspections"])


@router.get("/assignments")
def list_inspection_assignments(
    status_filter: Optional[str] = None,
    user: dict = Depends(require_roles("field_inspector", "municipal_officer")),
):
    query = """
        SELECT ia.*, p.full_name AS inspector_name, ab.full_name AS assigned_by_name,
               a.application_number, a.road_name, a.location_description, a.contractor_name,
               a.excavation_length_m, a.excavation_width_m, a.excavation_depth_m,
               a.latitude AS app_latitude, a.longitude AS app_longitude, a.status AS application_status,
               c.complaint_number, c.description AS complaint_description, c.location_description AS complaint_location,
               v.alert_code, v.approved_value, v.reported_value, v.variance_percent
        FROM inspection_assignments ia
        LEFT JOIN profiles p ON p.id = ia.inspector_id
        LEFT JOIN profiles ab ON ab.id = ia.assigned_by
        LEFT JOIN excavation_applications a ON a.id = ia.application_id
        LEFT JOIN complaints c ON c.id = ia.complaint_id
        LEFT JOIN violations v ON v.id = ia.violation_id
        WHERE 1=1
    """
    params: list = []
    if user["role"] == "field_inspector":
        query += " AND ia.inspector_id = ?"
        params.append(user["id"])
    if status_filter:
        query += " AND ia.status = ?"
        params.append(status_filter)
    query += " ORDER BY CASE WHEN ia.status = 'assigned' THEN 0 WHEN ia.status = 'in_progress' THEN 1 ELSE 2 END, ia.created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
    return {"assignments": [dict(r) for r in rows]}


@router.post("/assignments", status_code=status.HTTP_201_CREATED)
def assign_inspector(
    payload: InspectionAssignRequest,
    user: dict = Depends(require_roles("municipal_officer")),
):
    if not payload.application_id and not payload.complaint_id:
        raise HTTPException(status_code=400, detail="Either application_id or complaint_id must be provided")

    now = utc_now()
    asg_id = new_id()

    with get_db() as conn:
        inspector = conn.execute(
            "SELECT * FROM profiles WHERE id = ? AND role = 'field_inspector' AND is_active = 1",
            (payload.inspector_id,),
        ).fetchone()
        if not inspector:
            raise HTTPException(status_code=404, detail="Field Inspector not found")

        conn.execute(
            """INSERT INTO inspection_assignments (
                id, application_id, violation_id, complaint_id, inspector_id, assigned_by,
                inspection_type, priority, status, instructions, due_date, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'assigned', ?, ?, ?, ?)""",
            (
                asg_id,
                payload.application_id,
                payload.violation_id,
                payload.complaint_id,
                payload.inspector_id,
                user["id"],
                payload.inspection_type,
                payload.priority,
                payload.instructions,
                payload.due_date,
                now,
                now,
            ),
        )

        if payload.violation_id:
            conn.execute(
                "UPDATE violations SET status = 'inspector_assigned', updated_at = ? WHERE id = ?",
                (now, payload.violation_id),
            )

        if payload.complaint_id:
            conn.execute(
                "UPDATE complaints SET status = 'inspector_assigned', assigned_inspector_id = ?, updated_at = ? WHERE id = ?",
                (payload.inspector_id, now, payload.complaint_id),
            )

        create_notification(
            conn,
            payload.inspector_id,
            f"New Field Inspection ({payload.inspection_type.replace('_', ' ')})",
            payload.instructions,
            "inspection",
            "assignment",
            asg_id,
        )

        log_audit(
            conn,
            user,
            "INSPECTOR_ASSIGNED",
            "inspection_assignment",
            asg_id,
            {
                "inspector_id": payload.inspector_id,
                "application_id": payload.application_id,
                "complaint_id": payload.complaint_id,
                "inspection_type": payload.inspection_type,
            },
        )
        created = dict(conn.execute("SELECT * FROM inspection_assignments WHERE id = ?", (asg_id,)).fetchone())

    return {"assignment": created}


@router.get("/reports")
def list_inspection_reports(
    user: dict = Depends(require_roles("field_inspector", "municipal_officer")),
):
    query = """
        SELECT i.*, p.full_name AS inspector_name, ia.inspection_type, ia.priority,
               a.application_number, a.road_name
        FROM inspections i
        LEFT JOIN profiles p ON p.id = i.inspector_id
        LEFT JOIN inspection_assignments ia ON ia.id = i.assignment_id
        LEFT JOIN excavation_applications a ON a.id = i.application_id
        WHERE 1=1
    """
    params: list = []
    if user["role"] == "field_inspector":
        query += " AND i.inspector_id = ?"
        params.append(user["id"])
    query += " ORDER BY i.submitted_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
        reports = []
        for r in rows:
            d = dict(r)
            d["checklist"] = json.loads(d["checklist"]) if isinstance(d["checklist"], str) else d["checklist"]
            d["photo_urls"] = json.loads(d["photo_urls"]) if isinstance(d["photo_urls"], str) else d["photo_urls"]
            d["restoration_verified"] = bool(d["restoration_verified"])
            reports.append(d)

    return {"inspections": reports}


@router.post("/reports", status_code=status.HTTP_201_CREATED)
def submit_inspection_report(
    payload: InspectionReportCreateRequest,
    user: dict = Depends(require_roles("field_inspector")),
):
    now = utc_now()
    ins_id = new_id()

    with get_db() as conn:
        asg = conn.execute("SELECT * FROM inspection_assignments WHERE id = ?", (payload.assignment_id,)).fetchone()
        if not asg:
            raise HTTPException(status_code=404, detail="Inspection assignment not found")
        if asg["inspector_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="You can only submit reports for your own assigned inspections")

        conn.execute(
            """INSERT INTO inspections (
                id, assignment_id, application_id, inspector_id,
                measured_length_m, measured_width_m, measured_depth_m,
                checklist, findings, remarks, restoration_verified, compliance_status,
                photo_urls, gps_latitude, gps_longitude, submitted_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                ins_id,
                payload.assignment_id,
                asg["application_id"],
                user["id"],
                payload.measured_length_m,
                payload.measured_width_m,
                payload.measured_depth_m,
                json.dumps(payload.checklist),
                payload.findings,
                payload.remarks,
                1 if payload.restoration_verified else 0,
                payload.compliance_status,
                json.dumps(payload.photo_urls),
                payload.gps_latitude,
                payload.gps_longitude,
                now,
                now,
            ),
        )

        # Mark assignment completed
        conn.execute(
            "UPDATE inspection_assignments SET status = 'completed', updated_at = ? WHERE id = ?",
            (now, payload.assignment_id),
        )

        # Update linked discrepancy alert if present
        if asg["violation_id"]:
            conn.execute(
                "UPDATE violations SET status = 'inspected', updated_at = ? WHERE id = ?",
                (now, asg["violation_id"]),
            )

        # Update linked complaint if present
        if asg["complaint_id"]:
            conn.execute(
                "UPDATE complaints SET status = 'inspected', resolution_notes = ?, updated_at = ? WHERE id = ?",
                (payload.findings, now, asg["complaint_id"]),
            )

        # If restoration verification passed, update restoration_records & application status
        if asg["application_id"] and (
            asg["inspection_type"] == "restoration_verification" or payload.restoration_verified
        ):
            rst = conn.execute(
                "SELECT * FROM restoration_records WHERE application_id = ?", (asg["application_id"],)
            ).fetchone()
            if rst:
                corp_status = "verified_by_inspector" if payload.restoration_verified else "rework_required"
                conn.execute(
                    """UPDATE restoration_records
                       SET inspector_id = ?, inspector_verified = ?, inspector_comments = ?,
                           inspector_photo_urls = ?, verified_at = ?, corporation_status = ?, updated_at = ?
                       WHERE application_id = ?""",
                    (
                        user["id"],
                        1 if payload.restoration_verified else 0,
                        payload.findings,
                        json.dumps(payload.photo_urls),
                        now,
                        corp_status,
                        now,
                        asg["application_id"],
                    ),
                )
                if payload.restoration_verified:
                    app_row = conn.execute(
                        "SELECT status FROM excavation_applications WHERE id = ?", (asg["application_id"],)
                    ).fetchone()
                    conn.execute(
                        "UPDATE excavation_applications SET status = 'restoration_verified', updated_at = ? WHERE id = ?",
                        (now, asg["application_id"]),
                    )
                    conn.execute(
                        """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
                           VALUES (?, ?, ?, 'restoration_verified', ?, ?, ?, ?)""",
                        (new_id(), asg["application_id"], app_row["status"], user["id"], user["role"], payload.findings, now),
                    )

        notify_role(
            conn,
            "municipal_officer",
            f"Inspection Report Submitted ({asg['inspection_type'].replace('_', ' ')})",
            f"Inspector {user['full_name']} reported status '{payload.compliance_status}'. Findings: {payload.findings[:120]}",
            "inspection",
            "inspection",
            ins_id,
        )

        log_audit(
            conn,
            user,
            "INSPECTION_REPORT_SUBMITTED",
            "inspection",
            ins_id,
            {
                "assignment_id": payload.assignment_id,
                "application_id": asg["application_id"],
                "compliance_status": payload.compliance_status,
                "measured_length_m": payload.measured_length_m,
                "restoration_verified": payload.restoration_verified,
            },
        )

        report = dict(conn.execute("SELECT * FROM inspections WHERE id = ?", (ins_id,)).fetchone())
        report["checklist"] = json.loads(report["checklist"])
        report["photo_urls"] = json.loads(report["photo_urls"])
        report["restoration_verified"] = bool(report["restoration_verified"])

    return {"inspection": report}
