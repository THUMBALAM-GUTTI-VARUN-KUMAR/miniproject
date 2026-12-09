import json
from fastapi import APIRouter, Depends, HTTPException

from app.auth.security import require_roles
from app.db.database import (
    create_notification,
    get_db,
    hydrate_application,
    log_audit,
    new_id,
    utc_now,
)
from app.models.schemas import ApplicationCloseRequest, MunicipalDecisionRequest

router = APIRouter(prefix="/municipal", tags=["Municipal Corporation"])


@router.get("/dashboard")
def get_municipal_dashboard(user: dict = Depends(require_roles("municipal_officer"))):
    with get_db() as conn:
        apps = conn.execute("SELECT status, utility_departments, excavation_length_m FROM excavation_applications").fetchall()
        clearances_pending = conn.execute(
            "SELECT COUNT(*) FROM utility_clearances WHERE status IN ('pending', 'additional_info_requested', 'site_inspection_requested')"
        ).fetchone()[0]
        discrepancies_open = conn.execute(
            "SELECT COUNT(*) FROM violations WHERE status IN ('open_for_review', 'inspector_assigned')"
        ).fetchone()[0]
        inspections_pending = conn.execute(
            "SELECT COUNT(*) FROM inspection_assignments WHERE status IN ('assigned', 'in_progress')"
        ).fetchone()[0]
        complaints_open = conn.execute(
            "SELECT COUNT(*) FROM complaints WHERE status NOT IN ('resolved', 'closed')"
        ).fetchone()[0]

        status_counts: dict[str, int] = {}
        for a in apps:
            status_counts[a["status"]] = status_counts.get(a["status"], 0) + 1

        total = len(apps)
        pending = status_counts.get("pending_utility_clearance", 0) + status_counts.get("pending_municipal_review", 0) + status_counts.get("corrections_requested", 0)
        approved = status_counts.get("approved", 0)
        active = status_counts.get("approved", 0) + status_counts.get("in_progress", 0) + status_counts.get("discrepancy_flagged", 0) + status_counts.get("restoration_submitted", 0) + status_counts.get("restoration_verified", 0)
        completed = status_counts.get("completed", 0) + status_counts.get("closed", 0)
        rejected = status_counts.get("rejected", 0)

        recent_discrepancies = [
            dict(r)
            for r in conn.execute(
                """SELECT v.*, a.application_number, a.road_name, a.contractor_name
                   FROM violations v
                   JOIN excavation_applications a ON a.id = v.application_id
                   ORDER BY v.created_at DESC LIMIT 10"""
            ).fetchall()
        ]

    return {
        "kpis": {
            "total_applications": total,
            "pending_applications": pending,
            "approved_applications": approved,
            "rejected_applications": rejected,
            "active_excavations": active,
            "completed_excavations": completed,
            "pending_utility_clearances": clearances_pending,
            "discrepancy_alerts": discrepancies_open,
            "pending_inspections": inspections_pending,
            "open_complaints": complaints_open,
        },
        "status_breakdown": status_counts,
        "recent_discrepancies": recent_discrepancies,
    }


@router.post("/applications/{application_id}/decision")
def municipal_application_decision(
    application_id: str,
    payload: MunicipalDecisionRequest,
    user: dict = Depends(require_roles("municipal_officer")),
):
    now = utc_now()
    with get_db() as conn:
        row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Application not found")

        prev_status = row["status"]

        if payload.decision == "approve":
            # Enforce that all required utility clearances must be cleared before municipal final approval
            clearances = conn.execute(
                "SELECT department, status FROM utility_clearances WHERE application_id = ?",
                (application_id,),
            ).fetchall()
            uncleared = [
                f"{c['department']} ({c['status']})"
                for c in clearances
                if c["status"] not in ("cleared", "cleared_with_conditions")
            ]
            if uncleared:
                raise HTTPException(
                    status_code=400,
                    detail=f"Cannot grant final municipal approval until all required utility clearances are submitted. Pending/uncleared: {', '.join(uncleared)}.",
                )
            new_status = "approved"
            conn.execute(
                """UPDATE excavation_applications
                   SET status = ?, municipal_remarks = ?, approved_by = ?, approved_at = ?, updated_at = ?
                   WHERE id = ?""",
                (new_status, payload.remarks, user["id"], now, now, application_id),
            )
            notif_title = f"Application Approved: {row['application_number']}"
            notif_cat = "approval"
        elif payload.decision == "reject":
            new_status = "rejected"
            conn.execute(
                """UPDATE excavation_applications
                   SET status = ?, municipal_remarks = ?, updated_at = ?
                   WHERE id = ?""",
                (new_status, payload.remarks, now, application_id),
            )
            notif_title = f"Application Rejected: {row['application_number']}"
            notif_cat = "warning"
        else:
            new_status = "corrections_requested"
            conn.execute(
                """UPDATE excavation_applications
                   SET status = ?, municipal_remarks = ?, updated_at = ?
                   WHERE id = ?""",
                (new_status, payload.remarks, now, application_id),
            )
            notif_title = f"Corrections Requested: {row['application_number']}"
            notif_cat = "warning"

        conn.execute(
            """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (new_id(), application_id, prev_status, new_status, user["id"], user["role"], payload.remarks, now),
        )

        create_notification(
            conn,
            row["contractor_id"],
            notif_title,
            payload.remarks,
            notif_cat,
            "application",
            application_id,
        )

        log_audit(
            conn,
            user,
            f"MUNICIPAL_{payload.decision.upper()}",
            "excavation_application",
            application_id,
            {"previous_status": prev_status, "new_status": new_status, "remarks": payload.remarks},
        )

        updated = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        return {"application": hydrate_application(conn, updated)}


@router.post("/applications/{application_id}/close")
def close_application(
    application_id: str,
    payload: ApplicationCloseRequest,
    user: dict = Depends(require_roles("municipal_officer")),
):
    now = utc_now()
    with get_db() as conn:
        row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Application not found")

        rst = conn.execute("SELECT * FROM restoration_records WHERE application_id = ?", (application_id,)).fetchone()
        if not rst or not rst["inspector_verified"]:
            raise HTTPException(
                status_code=400,
                detail="Restoration must be submitted by contractor and verified by a Field Inspector before closing the application.",
            )

        prev_status = row["status"]
        conn.execute(
            """UPDATE excavation_applications
               SET status = 'closed', municipal_remarks = ?, closed_by = ?, closed_at = ?, updated_at = ?
               WHERE id = ?""",
            (payload.remarks, user["id"], now, now, application_id),
        )
        conn.execute(
            """UPDATE restoration_records
               SET corporation_reviewer_id = ?, corporation_status = 'approved_and_closed', corporation_remarks = ?, closed_at = ?, updated_at = ?
               WHERE application_id = ?""",
            (user["id"], payload.remarks, now, now, application_id),
        )
        conn.execute(
            """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
               VALUES (?, ?, ?, 'closed', ?, ?, ?, ?)""",
            (new_id(), application_id, prev_status, user["id"], user["role"], payload.remarks, now),
        )

        create_notification(
            conn,
            row["contractor_id"],
            f"Application Closed: {row['application_number']}",
            f"Restoration approved and permit closed. Remarks: {payload.remarks}",
            "approval",
            "application",
            application_id,
        )
        log_audit(conn, user, "APPLICATION_CLOSED", "excavation_application", application_id, {"remarks": payload.remarks})

        updated = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (application_id,)).fetchone()
        return {"application": hydrate_application(conn, updated)}


@router.get("/audit-logs")
def get_audit_logs(
    limit: int = 50,
    user: dict = Depends(require_roles("municipal_officer")),
):
    with get_db() as conn:
        rows = conn.execute(
            """SELECT al.*, p.full_name AS actor_name
               FROM audit_logs al
               LEFT JOIN profiles p ON p.id = al.actor_id
               ORDER BY al.created_at DESC LIMIT ?""",
            (min(limit, 200),),
        ).fetchall()
        logs = []
        for r in rows:
            d = dict(r)
            try:
                d["details"] = json.loads(d["details"])
            except Exception:
                pass
            logs.append(d)
    return {"audit_logs": logs}
