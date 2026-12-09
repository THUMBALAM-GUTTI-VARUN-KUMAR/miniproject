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
from app.models.schemas import (
    UtilityAssetCreateRequest,
    UtilityAssetUpdateRequest,
    UtilityClearanceActionRequest,
)

router = APIRouter(prefix="/utilities", tags=["Utility Clearances & Underground Assets"])

SAFETY_NOTICE = (
    "IMPORTANT SAFETY NOTICE: Underground utility records are incomplete. "
    "Absence of a recorded cable or pipeline does NOT indicate an area is safe to dig. "
    "Always distinguish Verified, Unverified, and Unknown utility data and perform physical trial pits."
)


@router.get("/clearances")
def list_clearances(
    department: Optional[str] = None,
    status_filter: Optional[str] = None,
    user: dict = Depends(require_roles("utility_officer", "bescom_officer", "municipal_officer")),
):
    query = """
        SELECT uc.*, a.application_number, a.road_name, a.location_description,
               a.contractor_name, a.purpose, a.excavation_length_m, a.excavation_width_m,
               a.excavation_depth_m, a.proposed_start_date, a.proposed_completion_date,
               a.latitude, a.longitude, a.status AS application_status, p.full_name AS officer_name
        FROM utility_clearances uc
        JOIN excavation_applications a ON a.id = uc.application_id
        LEFT JOIN profiles p ON p.id = uc.officer_id
        WHERE 1=1
    """
    params: list = []

    if user["role"] == "bescom_officer":
        query += " AND upper(uc.department) = 'BESCOM'"
    elif user["role"] == "utility_officer" and not department:
        # Utility officer handles their department (or non-BESCOM utilities)
        dept = user.get("department")
        if dept:
            query += " AND (upper(uc.department) = upper(?) OR upper(uc.department) != 'BESCOM')"
            params.append(dept)
    elif department:
        query += " AND upper(uc.department) = upper(?)"
        params.append(department)

    if status_filter:
        query += " AND uc.status = ?"
        params.append(status_filter)

    query += " ORDER BY CASE WHEN uc.status = 'pending' THEN 0 ELSE 1 END, uc.created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()

    return {
        "clearances": [dict(r) for r in rows],
        "safety_notice": SAFETY_NOTICE,
    }


@router.post("/clearances/{clearance_id}/respond")
def respond_to_clearance(
    clearance_id: str,
    payload: UtilityClearanceActionRequest,
    user: dict = Depends(require_roles("utility_officer", "bescom_officer")),
):
    now = utc_now()
    with get_db() as conn:
        clr = conn.execute("SELECT * FROM utility_clearances WHERE id = ?", (clearance_id,)).fetchone()
        if not clr:
            raise HTTPException(status_code=404, detail="Utility clearance request not found")

        if user["role"] == "bescom_officer" and clr["department"].upper() != "BESCOM":
            raise HTTPException(status_code=403, detail="BESCOM officers can only act on BESCOM clearance requests")

        app_row = conn.execute("SELECT * FROM excavation_applications WHERE id = ?", (clr["application_id"],)).fetchone()

        conn.execute(
            """UPDATE utility_clearances
               SET officer_id = ?, status = ?, utility_data_confidence = ?, conditions = ?, remarks = ?, responded_at = ?, updated_at = ?
               WHERE id = ?""",
            (
                user["id"],
                payload.status,
                payload.utility_data_confidence,
                payload.conditions,
                payload.remarks,
                now,
                now,
                clearance_id,
            ),
        )

        # Check if all utility clearances for this application are now cleared
        all_clrs = conn.execute(
            "SELECT status FROM utility_clearances WHERE application_id = ?", (clr["application_id"],)
        ).fetchall()
        all_cleared = bool(all_clrs) and all(c["status"] in ("cleared", "cleared_with_conditions") for c in all_clrs)

        if all_cleared and app_row["status"] == "pending_utility_clearance":
            conn.execute(
                "UPDATE excavation_applications SET status = 'pending_municipal_review', updated_at = ? WHERE id = ?",
                (now, clr["application_id"]),
            )
            conn.execute(
                """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
                   VALUES (?, ?, 'pending_utility_clearance', 'pending_municipal_review', ?, ?, ?, ?)""",
                (
                    new_id(),
                    clr["application_id"],
                    user["id"],
                    user["role"],
                    f"All required utility clearances completed (latest: {clr['department']}). Ready for Municipal Corporation final review.",
                    now,
                ),
            )
            notify_role(
                conn,
                "municipal_officer",
                f"Ready for Final Review: {app_row['application_number']}",
                f"All utility clearances submitted for {app_row['road_name']}. Municipal Corporation approval can now be reviewed.",
                "approval",
                "application",
                clr["application_id"],
            )
        elif payload.status == "rejected":
            notify_role(
                conn,
                "municipal_officer",
                f"Utility Clearance Rejected: {app_row['application_number']}",
                f"{clr['department']} rejected clearance: {payload.remarks}",
                "warning",
                "application",
                clr["application_id"],
            )

        create_notification(
            conn,
            app_row["contractor_id"],
            f"{clr['department']} Clearance Update: {app_row['application_number']}",
            f"Status: {payload.status.replace('_', ' ')}. Remarks: {payload.remarks}",
            "info",
            "application",
            clr["application_id"],
        )

        log_audit(
            conn,
            user,
            "UTILITY_CLEARANCE_RESPONDED",
            "utility_clearance",
            clearance_id,
            {
                "application_id": clr["application_id"],
                "department": clr["department"],
                "status": payload.status,
                "utility_data_confidence": payload.utility_data_confidence,
            },
        )

        updated = conn.execute("SELECT * FROM utility_clearances WHERE id = ?", (clearance_id,)).fetchone()

    return {
        "clearance": dict(updated),
        "all_utilities_cleared": all_cleared,
        "safety_notice": SAFETY_NOTICE,
    }


@router.get("/assets")
def list_utility_assets(
    department: Optional[str] = None,
    verification_status: Optional[str] = None,
    user: dict = Depends(require_roles("utility_officer", "bescom_officer", "municipal_officer", "field_inspector")),
):
    query = "SELECT * FROM utility_assets WHERE 1=1"
    params: list = []
    if department:
        query += " AND upper(department) = upper(?)"
        params.append(department)
    if verification_status:
        query += " AND verification_status = ?"
        params.append(verification_status)
    query += " ORDER BY created_at DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
        assets = []
        for r in rows:
            d = dict(r)
            if d.get("geometry_geojson") and isinstance(d["geometry_geojson"], str):
                try:
                    d["geometry_geojson"] = json.loads(d["geometry_geojson"])
                except Exception:
                    pass
            assets.append(d)

    return {"assets": assets, "safety_notice": SAFETY_NOTICE}


@router.post("/assets", status_code=status.HTTP_201_CREATED)
def create_utility_asset(
    payload: UtilityAssetCreateRequest,
    user: dict = Depends(require_roles("utility_officer", "bescom_officer", "municipal_officer")),
):
    now = utc_now()
    asset_id = new_id()
    dept = "BESCOM" if user["role"] == "bescom_officer" else payload.department.strip()

    with get_db() as conn:
        count = conn.execute("SELECT COUNT(*) FROM utility_assets").fetchone()[0]
        asset_code = f"{dept.upper()[:6]}-{count + 1:04d}"
        last_verified = now if payload.verification_status == "verified" else None

        conn.execute(
            """INSERT INTO utility_assets (
                id, asset_code, department, asset_type, name, description, road_segment_id,
                latitude, longitude, geometry_geojson, depth_estimate_m, verification_status,
                hazard_level, last_verified_at, added_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                asset_id,
                asset_code,
                dept,
                payload.asset_type,
                payload.name.strip(),
                payload.description,
                payload.road_segment_id,
                payload.latitude,
                payload.longitude,
                json.dumps(payload.geometry_geojson) if payload.geometry_geojson else None,
                payload.depth_estimate_m,
                payload.verification_status,
                payload.hazard_level,
                last_verified,
                user["id"],
                now,
                now,
            ),
        )
        log_audit(
            conn,
            user,
            "UTILITY_ASSET_CREATED",
            "utility_asset",
            asset_id,
            {"asset_code": asset_code, "department": dept, "verification_status": payload.verification_status},
        )
        row = conn.execute("SELECT * FROM utility_assets WHERE id = ?", (asset_id,)).fetchone()
        asset = dict(row)
        if asset.get("geometry_geojson") and isinstance(asset["geometry_geojson"], str):
            asset["geometry_geojson"] = json.loads(asset["geometry_geojson"])

    return {"asset": asset, "safety_notice": SAFETY_NOTICE}


@router.patch("/assets/{asset_id}")
def update_utility_asset(
    asset_id: str,
    payload: UtilityAssetUpdateRequest,
    user: dict = Depends(require_roles("utility_officer", "bescom_officer", "municipal_officer")),
):
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided to update")
    now = utc_now()
    updates["updated_at"] = now
    if updates.get("verification_status") == "verified":
        updates["last_verified_at"] = now

    with get_db() as conn:
        existing = conn.execute("SELECT * FROM utility_assets WHERE id = ?", (asset_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Utility asset not found")
        if user["role"] == "bescom_officer" and existing["department"].upper() != "BESCOM":
            raise HTTPException(status_code=403, detail="BESCOM officers can only update BESCOM assets")

        set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
        conn.execute(f"UPDATE utility_assets SET {set_clause} WHERE id = ?", list(updates.values()) + [asset_id])
        log_audit(conn, user, "UTILITY_ASSET_UPDATED", "utility_asset", asset_id, updates)
        row = conn.execute("SELECT * FROM utility_assets WHERE id = ?", (asset_id,)).fetchone()
        asset = dict(row)

    return {"asset": asset}
