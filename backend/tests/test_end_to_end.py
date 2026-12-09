import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient

# Ensure backend package is importable
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.db.database import init_db
from app.main import app


def _login(client: TestClient, email: str, password: str = "RoadSync@2026") -> dict:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, f"Login failed for {email}: {res.text}"
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_full_14_step_excavation_lifecycle_and_rbac():
    # Reset demo database for a deterministic test run
    init_db(force_reseed=True)
    client = TestClient(app)

    # Authenticate all 6 roles
    h_contractor = _login(client, "contractor@roadsync.demo")
    h_bescom = _login(client, "bescom@roadsync.demo")
    h_utility = _login(client, "utility@roadsync.demo")
    h_municipal = _login(client, "municipal@roadsync.demo")
    h_inspector = _login(client, "inspector@roadsync.demo")
    h_citizen = _login(client, "citizen@roadsync.demo")

    # RBAC check: Citizen cannot access private /api/applications
    r_denied = client.get("/api/applications", headers=h_citizen)
    assert r_denied.status_code == 403

    # Step 1: Contractor submits application for 10m OFC cable excavation
    create_res = client.post(
        "/api/applications",
        headers=h_contractor,
        json={
            "road_segment_id": "seg-indiranagar-100ft",
            "road_name": "100 Feet Road, Indiranagar",
            "location_description": "Near 8th Main Cross, East Shoulder (E2E Test)",
            "ward_number": "Ward 80",
            "latitude": 12.9760,
            "longitude": 77.6410,
            "purpose": "10 metres OFC telecom cable duct installation",
            "excavation_length_m": 10.0,
            "excavation_width_m": 0.8,
            "excavation_depth_m": 1.2,
            "proposed_start_date": "2026-12-15",
            "proposed_completion_date": "2026-12-22",
            "utility_departments": ["BESCOM", "BWSSB"],
            "traffic_impact": "moderate",
        },
    )
    assert create_res.status_code == 201, create_res.text
    app_data = create_res.json()["application"]
    app_id = app_data["id"]
    assert app_data["status"] == "pending_utility_clearance"
    assert len(app_data["utility_clearances"]) == 2

    # RBAC & Gate check: Municipal Officer CANNOT approve before utility clearances
    premature = client.post(
        f"/api/municipal/applications/{app_id}/decision",
        headers=h_municipal,
        json={"decision": "approve", "remarks": "Premature approval attempt"},
    )
    assert premature.status_code == 400

    # RBAC check: Contractor CANNOT approve their own application
    self_approve = client.post(
        f"/api/municipal/applications/{app_id}/decision",
        headers=h_contractor,
        json={"decision": "approve", "remarks": "Unauthorized self-approval"},
    )
    assert self_approve.status_code == 403

    # Steps 2 & 3: BESCOM and BWSSB officers review and submit clearances
    clearances = {c["department"]: c["id"] for c in app_data["utility_clearances"]}

    r_bescom = client.post(
        f"/api/utilities/clearances/{clearances['BESCOM']}/respond",
        headers=h_bescom,
        json={
            "status": "cleared_with_conditions",
            "utility_data_confidence": "verified",
            "conditions": "Hand digging mandatory within 1.5m of 11kV cable.",
            "remarks": "Verified against BESCOM GIS log.",
        },
    )
    assert r_bescom.status_code == 200, r_bescom.text
    assert r_bescom.json()["all_utilities_cleared"] is False

    r_bwssb = client.post(
        f"/api/utilities/clearances/{clearances['BWSSB']}/respond",
        headers=h_utility,
        json={
            "status": "cleared",
            "utility_data_confidence": "unverified",
            "remarks": "Legacy blueprint checked; trial pit recommended.",
        },
    )
    assert r_bwssb.status_code == 200, r_bwssb.text
    assert r_bwssb.json()["all_utilities_cleared"] is True

    # Step 4: Municipal Corporation approves the application
    r_approve = client.post(
        f"/api/municipal/applications/{app_id}/decision",
        headers=h_municipal,
        json={"decision": "approve", "remarks": "Approved for 10m OFC trenching with BESCOM safety conditions."},
    )
    assert r_approve.status_code == 200, r_approve.text
    assert r_approve.json()["application"]["status"] == "approved"

    # Steps 5, 6, 7, 8: Contractor uploads progress photos & reports actual length as 18m -> Discrepancy Alert!
    r_upd = client.post(
        f"/api/monitoring/applications/{app_id}/updates",
        headers=h_contractor,
        json={
            "stage": "during",
            "progress_percent": 60,
            "actual_length_m": 18.0,
            "actual_width_m": 0.8,
            "actual_depth_m": 1.2,
            "gps_latitude": 12.9760,
            "gps_longitude": 77.6410,
            "photo_urls": ["https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800"],
            "notes": "Extended trench to bypass obstruction; actual length 18m.",
        },
    )
    assert r_upd.status_code == 201, r_upd.text
    discs = r_upd.json()["discrepancies_detected"]
    assert len(discs) == 1
    assert discs[0]["approved_value"] == 10.0
    assert discs[0]["reported_value"] == 18.0
    assert discs[0]["variance_percent"] == 80.0
    assert "not automatic proof of a legal violation" in discs[0]["system_note"]
    disc_id = discs[0]["id"]

    # Step 9: Corporation reviews discrepancy & assigns Field Inspector
    r_review = client.post(
        f"/api/monitoring/discrepancies/{disc_id}/review",
        headers=h_municipal,
        json={
            "status": "inspector_assigned",
            "officer_review_notes": "Verify actual trench length and safety on site.",
            "inspector_id": "usr-inspector-01",
        },
    )
    assert r_review.status_code == 200, r_review.text
    asg_id = r_review.json()["assignment"]["id"]

    # Step 10: Field Inspector submits inspection findings
    r_insp = client.post(
        "/api/inspections/reports",
        headers=h_inspector,
        json={
            "assignment_id": asg_id,
            "measured_length_m": 18.0,
            "measured_width_m": 0.8,
            "measured_depth_m": 1.2,
            "checklist": {"barricading_and_signage": True, "utility_safety_maintained": True},
            "findings": "Confirmed 18m trench; 11kV BESCOM cable undamaged and safely shored.",
            "remarks": "Recommend permit amendment fee review.",
            "restoration_verified": False,
            "compliance_status": "major_deviation",
            "photo_urls": ["https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800"],
        },
    )
    assert r_insp.status_code == 201, r_insp.text

    # Step 11: Contractor submits restoration evidence & photos
    r_rst_sub = client.post(
        f"/api/restoration/applications/{app_id}/submit",
        headers=h_contractor,
        json={
            "surface_restored_type": "Bituminous Macadam (Asphalt)",
            "compaction_notes": "Layered sub-base compacted with plate vibrator.",
            "contractor_remarks": "Trench restored and debris cleared.",
            "contractor_photo_urls": ["https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800"],
        },
    )
    assert r_rst_sub.status_code == 201, r_rst_sub.text

    # Step 12: Field Inspector verifies restoration
    r_rst_ver = client.post(
        f"/api/restoration/applications/{app_id}/verify",
        headers=h_inspector,
        json={
            "inspector_verified": True,
            "inspector_comments": "Asphalt surface flush and compaction verified.",
            "inspector_photo_urls": ["https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800"],
        },
    )
    assert r_rst_ver.status_code == 200, r_rst_ver.text

    # Step 13: Municipal Corporation closes the application
    r_close = client.post(
        f"/api/municipal/applications/{app_id}/close",
        headers=h_municipal,
        json={"remarks": "Restoration verified by inspector. Permit closed."},
    )
    assert r_close.status_code == 200, r_close.text
    assert r_close.json()["application"]["status"] == "closed"

    # Step 14: Citizen views completed excavation & Digital Excavation Passport (no private docs leaked!)
    r_pub = client.get("/api/public/excavations?phase=completed")
    assert r_pub.status_code == 200
    pub_ids = [e["id"] for e in r_pub.json()["excavations"]]
    assert app_id in pub_ids
    for exc in r_pub.json()["excavations"]:
        assert "documents" not in exc
        assert "municipal_remarks" not in exc

    r_pass = client.get("/api/public/passport/seg-indiranagar-100ft")
    assert r_pass.status_code == 200
    pass_ids = [e["id"] for e in r_pass.json()["excavations"]]
    assert app_id in pass_ids

    # Citizen Complaint Workflow: Submit -> Track -> Assign Inspector -> Resolve
    r_cmp = client.post(
        "/api/complaints",
        headers=h_citizen,
        json={
            "citizen_name": "Meera Krishnan",
            "category": "unsafe_barricading",
            "location_description": "100 Feet Road near 8th Main",
            "description": "Loose barricade cone protruding into traffic lane.",
            "latitude": 12.9760,
            "longitude": 77.6410,
            "photo_urls": [],
        },
    )
    assert r_cmp.status_code == 201
    cmp_num = r_cmp.json()["complaint"]["complaint_number"]
    cmp_id = r_cmp.json()["complaint"]["id"]

    r_track = client.get(f"/api/complaints/track/{cmp_num}")
    assert r_track.status_code == 200
    assert r_track.json()["complaint"]["status"] == "submitted"

    r_cmp_upd = client.patch(
        f"/api/complaints/{cmp_id}",
        headers=h_municipal,
        json={
            "status": "resolved",
            "assigned_inspector_id": "usr-inspector-01",
            "resolution_notes": "Barricades realigned and reflective tape added.",
        },
    )
    assert r_cmp_upd.status_code == 200
    assert r_cmp_upd.json()["complaint"]["status"] == "resolved"

    # Public GIS Map privacy check: citizens / unauthenticated users do NOT receive underground utility assets
    r_gis_pub = client.get("/api/gis/layers")
    assert r_gis_pub.status_code == 200
    assert r_gis_pub.json()["utility_assets"] == []

    # Officers DO receive underground utility assets
    r_gis_off = client.get("/api/gis/layers", headers=h_bescom)
    assert r_gis_off.status_code == 200
    assert len(r_gis_off.json()["utility_assets"]) >= 5
