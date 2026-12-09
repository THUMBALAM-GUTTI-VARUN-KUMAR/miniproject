import hashlib
import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Optional

from app.config import settings


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


def _hash_pw(password: str) -> str:
    salt = os.urandom(16).hex()
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(settings.DEMO_DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


@contextmanager
def get_db():
    conn = _connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _row_to_dict(row: Optional[sqlite3.Row], json_fields: tuple[str, ...] = ()) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    d = dict(row)
    for field in json_fields:
        if field in d and isinstance(d[field], str):
            try:
                d[field] = json.loads(d[field])
            except Exception:
                pass
    return d


def init_db(force_reseed: bool = False) -> None:
    if force_reseed and settings.DEMO_DB_PATH.exists():
        settings.DEMO_DB_PATH.unlink()

    with get_db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS profiles (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                full_name TEXT NOT NULL,
                role TEXT NOT NULL,
                organization TEXT,
                department TEXT,
                phone TEXT,
                license_number TEXT,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS road_segments (
                id TEXT PRIMARY KEY,
                segment_code TEXT UNIQUE NOT NULL,
                road_name TEXT NOT NULL,
                ward_number TEXT,
                zone TEXT,
                locality TEXT NOT NULL,
                city TEXT NOT NULL DEFAULT 'Bengaluru',
                road_type TEXT,
                surface_type TEXT,
                start_lat REAL NOT NULL,
                start_lng REAL NOT NULL,
                end_lat REAL,
                end_lng REAL,
                geometry_geojson TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS excavation_applications (
                id TEXT PRIMARY KEY,
                application_number TEXT UNIQUE NOT NULL,
                contractor_id TEXT NOT NULL REFERENCES profiles(id),
                contractor_name TEXT NOT NULL,
                road_segment_id TEXT REFERENCES road_segments(id),
                road_name TEXT NOT NULL,
                location_description TEXT NOT NULL,
                ward_number TEXT,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                boundary_geojson TEXT,
                purpose TEXT NOT NULL,
                excavation_length_m REAL NOT NULL,
                excavation_width_m REAL NOT NULL,
                excavation_depth_m REAL NOT NULL,
                proposed_start_date TEXT NOT NULL,
                proposed_completion_date TEXT NOT NULL,
                utility_departments TEXT NOT NULL,
                status TEXT NOT NULL,
                municipal_remarks TEXT,
                approved_by TEXT REFERENCES profiles(id),
                approved_at TEXT,
                closed_by TEXT REFERENCES profiles(id),
                closed_at TEXT,
                public_disruption_summary TEXT,
                traffic_impact TEXT DEFAULT 'moderate',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS application_documents (
                id TEXT PRIMARY KEY,
                application_id TEXT NOT NULL REFERENCES excavation_applications(id) ON DELETE CASCADE,
                uploaded_by TEXT NOT NULL REFERENCES profiles(id),
                document_type TEXT NOT NULL,
                file_name TEXT NOT NULL,
                file_url TEXT NOT NULL,
                mime_type TEXT,
                file_size_bytes INTEGER,
                is_public INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS application_status_history (
                id TEXT PRIMARY KEY,
                application_id TEXT NOT NULL REFERENCES excavation_applications(id) ON DELETE CASCADE,
                previous_status TEXT,
                new_status TEXT NOT NULL,
                changed_by TEXT NOT NULL REFERENCES profiles(id),
                changed_by_role TEXT NOT NULL,
                remarks TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS utility_assets (
                id TEXT PRIMARY KEY,
                asset_code TEXT UNIQUE NOT NULL,
                department TEXT NOT NULL,
                asset_type TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT,
                road_segment_id TEXT REFERENCES road_segments(id),
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                geometry_geojson TEXT,
                depth_estimate_m REAL,
                verification_status TEXT NOT NULL,
                hazard_level TEXT NOT NULL,
                last_verified_at TEXT,
                added_by TEXT NOT NULL REFERENCES profiles(id),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS utility_clearances (
                id TEXT PRIMARY KEY,
                application_id TEXT NOT NULL REFERENCES excavation_applications(id) ON DELETE CASCADE,
                department TEXT NOT NULL,
                officer_id TEXT REFERENCES profiles(id),
                status TEXT NOT NULL,
                utility_data_confidence TEXT NOT NULL DEFAULT 'unknown',
                conditions TEXT,
                remarks TEXT,
                responded_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(application_id, department)
            );

            CREATE TABLE IF NOT EXISTS excavation_updates (
                id TEXT PRIMARY KEY,
                application_id TEXT NOT NULL REFERENCES excavation_applications(id) ON DELETE CASCADE,
                submitted_by TEXT NOT NULL REFERENCES profiles(id),
                stage TEXT NOT NULL,
                progress_percent INTEGER NOT NULL DEFAULT 0,
                actual_length_m REAL,
                actual_width_m REAL,
                actual_depth_m REAL,
                gps_latitude REAL NOT NULL,
                gps_longitude REAL NOT NULL,
                captured_at TEXT NOT NULL,
                photo_urls TEXT NOT NULL,
                notes TEXT,
                is_public_photo INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS violations (
                id TEXT PRIMARY KEY,
                alert_code TEXT UNIQUE NOT NULL,
                application_id TEXT NOT NULL REFERENCES excavation_applications(id) ON DELETE CASCADE,
                excavation_update_id TEXT REFERENCES excavation_updates(id),
                discrepancy_type TEXT NOT NULL,
                approved_value REAL NOT NULL,
                reported_value REAL NOT NULL,
                variance_percent REAL NOT NULL,
                severity TEXT NOT NULL,
                status TEXT NOT NULL,
                system_note TEXT NOT NULL,
                officer_review_notes TEXT,
                reviewed_by TEXT REFERENCES profiles(id),
                reviewed_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS inspection_assignments (
                id TEXT PRIMARY KEY,
                application_id TEXT REFERENCES excavation_applications(id) ON DELETE CASCADE,
                violation_id TEXT REFERENCES violations(id),
                complaint_id TEXT REFERENCES complaints(id) ON DELETE CASCADE,
                inspector_id TEXT NOT NULL REFERENCES profiles(id),
                assigned_by TEXT NOT NULL REFERENCES profiles(id),
                inspection_type TEXT NOT NULL,
                priority TEXT NOT NULL DEFAULT 'normal',
                status TEXT NOT NULL DEFAULT 'assigned',
                instructions TEXT,
                due_date TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS inspections (
                id TEXT PRIMARY KEY,
                assignment_id TEXT NOT NULL REFERENCES inspection_assignments(id) ON DELETE CASCADE,
                application_id TEXT REFERENCES excavation_applications(id) ON DELETE CASCADE,
                inspector_id TEXT NOT NULL REFERENCES profiles(id),
                measured_length_m REAL,
                measured_width_m REAL,
                measured_depth_m REAL,
                checklist TEXT NOT NULL,
                findings TEXT NOT NULL,
                remarks TEXT,
                restoration_verified INTEGER NOT NULL DEFAULT 0,
                compliance_status TEXT NOT NULL,
                photo_urls TEXT NOT NULL,
                gps_latitude REAL,
                gps_longitude REAL,
                submitted_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS restoration_records (
                id TEXT PRIMARY KEY,
                application_id TEXT UNIQUE NOT NULL REFERENCES excavation_applications(id) ON DELETE CASCADE,
                contractor_id TEXT NOT NULL REFERENCES profiles(id),
                surface_restored_type TEXT NOT NULL,
                compaction_notes TEXT,
                contractor_remarks TEXT,
                contractor_photo_urls TEXT NOT NULL,
                submitted_at TEXT NOT NULL,
                inspector_id TEXT REFERENCES profiles(id),
                inspector_verified INTEGER,
                inspector_comments TEXT,
                inspector_photo_urls TEXT NOT NULL,
                verified_at TEXT,
                corporation_reviewer_id TEXT REFERENCES profiles(id),
                corporation_status TEXT NOT NULL DEFAULT 'pending_inspection',
                corporation_remarks TEXT,
                closed_at TEXT,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS complaints (
                id TEXT PRIMARY KEY,
                complaint_number TEXT UNIQUE NOT NULL,
                citizen_id TEXT REFERENCES profiles(id),
                citizen_name TEXT NOT NULL,
                citizen_contact TEXT,
                road_segment_id TEXT REFERENCES road_segments(id),
                application_id TEXT REFERENCES excavation_applications(id),
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                location_description TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                photo_urls TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'submitted',
                assigned_inspector_id TEXT REFERENCES profiles(id),
                resolution_notes TEXT,
                resolved_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'info',
                related_entity_type TEXT,
                related_entity_id TEXT,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                actor_id TEXT REFERENCES profiles(id),
                actor_role TEXT NOT NULL,
                action TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                details TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )

        count = conn.execute("SELECT COUNT(*) FROM profiles").fetchone()[0]
        if count == 0:
            _seed_demo_data(conn)


def _seed_demo_data(conn: sqlite3.Connection) -> None:
    now = utc_now()
    pw = _hash_pw("RoadSync@2026")

    # 1. Demo Profiles (6 Roles)
    profiles = [
        ("usr-municipal-01", "municipal@roadsync.demo", pw, "Rajeshwari Nair", "municipal_officer", "Bengaluru Municipal Corporation (Demo)", "Municipal Engineering", "+91-98450-10001", "MC-ENG-441", 1, now, now),
        ("usr-contractor-01", "contractor@roadsync.demo", pw, "Vikram Deshmukh", "contractor", "Apex Civic Infra Pvt. Ltd. (Demo)", None, "+91-98450-20002", "KA-CIV-2026-889", 1, now, now),
        ("usr-utility-01", "utility@roadsync.demo", pw, "Suresh Kulkarni", "utility_officer", "BWSSB Water & Sewerage (Demo)", "BWSSB", "+91-98450-30003", "BWSSB-UTIL-112", 1, now, now),
        ("usr-bescom-01", "bescom@roadsync.demo", pw, "Ananya Rao", "bescom_officer", "BESCOM Power Distribution (Demo)", "BESCOM", "+91-98450-40004", "BESCOM-HV-209", 1, now, now),
        ("usr-inspector-01", "inspector@roadsync.demo", pw, "Prakash Gowda", "field_inspector", "Municipal Field Vigilance (Demo)", "Field Inspection Wing", "+91-98450-50005", "FI-ZONE-EAST-07", 1, now, now),
        ("usr-citizen-01", "citizen@roadsync.demo", pw, "Meera Krishnan", "citizen", "Resident – Indiranagar (Demo)", None, "+91-98450-60006", None, 1, now, now),
    ]
    conn.executemany(
        """INSERT INTO profiles (id, email, password_hash, full_name, role, organization, department, phone, license_number, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        profiles,
    )

    # 2. Road Segments (Digital Excavation Passport)
    segments = [
        ("seg-indiranagar-100ft", "BLR-RD-104", "100 Feet Road, Indiranagar", "Ward 80", "East Zone", "Indiranagar", "Bengaluru", "arterial", "asphalt", 12.9784, 77.6408, 12.9718, 77.6412,
         json.dumps({"type": "LineString", "coordinates": [[77.6408, 12.9784], [77.6410, 12.9750], [77.6412, 12.9718]]}), now, now),
        ("seg-mg-road", "BLR-RD-001", "Mahatma Gandhi (MG) Road", "Ward 111", "Central Zone", "Shivajinagar / CBD", "Bengaluru", "arterial", "white_topped", 12.9756, 77.6066, 12.9748, 77.6198,
         json.dumps({"type": "LineString", "coordinates": [[77.6066, 12.9756], [77.6130, 12.9752], [77.6198, 12.9748]]}), now, now),
        ("seg-koramangala-80ft", "BLR-RD-218", "80 Feet Road, Koramangala", "Ward 151", "South Zone", "Koramangala 4th Block", "Bengaluru", "sub_arterial", "asphalt", 12.9352, 77.6245, 12.9412, 77.6278,
         json.dumps({"type": "LineString", "coordinates": [[77.6245, 12.9352], [77.6261, 12.9381], [77.6278, 12.9412]]}), now, now),
        ("seg-orr-bellandur", "BLR-RD-309", "Outer Ring Road, Bellandur", "Ward 150", "Mahadevapura Zone", "Bellandur", "Bengaluru", "arterial", "concrete", 12.9279, 77.6762, 12.9340, 77.6841,
         json.dumps({"type": "LineString", "coordinates": [[77.6762, 12.9279], [77.6800, 12.9310], [77.6841, 12.9340]]}), now, now),
    ]
    conn.executemany(
        """INSERT INTO road_segments (id, segment_code, road_name, ward_number, zone, locality, city, road_type, surface_type, start_lat, start_lng, end_lat, end_lng, geometry_geojson, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        segments,
    )

    # 3. Underground Utility Assets (Explicitly mixing verified, unverified, and unknown!)
    assets = [
        ("ast-bescom-01", "BESCOM-HV-104A", "BESCOM", "high_voltage_cable", "11kV Underground Feeder – Indiranagar East", "Armored 11kV XLPE cable running along east footpath of 100 Feet Road. Hand-digging mandatory within 1.5m.", "seg-indiranagar-100ft", 12.9765, 77.6410,
         json.dumps({"type": "LineString", "coordinates": [[77.6409, 12.9775], [77.6411, 12.9752]]}), 1.2, "verified", "critical", "2026-10-15T10:00:00Z", "usr-bescom-01", now, now),
        ("ast-bwssb-01", "BWSSB-WM-104B", "BWSSB", "water_pipeline", "600mm Cauvery Distribution Main", "Cast-iron trunk line mapped from 2019 legacy blueprint; exact depth not physically trial-pitted recently.", "seg-indiranagar-100ft", 12.9742, 77.6411,
         json.dumps({"type": "LineString", "coordinates": [[77.6410, 12.9748], [77.6412, 12.9735]]}), 1.8, "unverified", "high", None, "usr-utility-01", now, now),
        ("ast-bescom-02", "BESCOM-LT-001A", "BESCOM", "low_voltage_cable", "415V Distribution Ring – MG Road", "Verified during Metro utility shifting.", "seg-mg-road", 12.9753, 77.6115,
         json.dumps({"type": "LineString", "coordinates": [[77.6105, 12.9754], [77.6130, 12.9752]]}), 0.9, "verified", "high", "2026-11-01T08:30:00Z", "usr-bescom-01", now, now),
        ("ast-bwssb-02", "BWSSB-SW-218A", "BWSSB", "sewer_line", "300mm Sanitary Sewer Lateral – Koramangala", "Approximate alignment only; physical verification required before excavation.", "seg-koramangala-80ft", 12.9378, 77.6260,
         None, 2.1, "unknown", "medium", None, "usr-utility-01", now, now),
        ("ast-gas-01", "GAIL-MDPE-309A", "GAIL Gas", "gas_pipeline", "125mm MDPE City Gas Pipeline – Bellandur", "Pressurized gas line along service lane.", "seg-orr-bellandur", 12.9305, 77.6795,
         None, 1.4, "verified", "critical", "2026-09-20T12:00:00Z", "usr-utility-01", now, now),
    ]
    conn.executemany(
        """INSERT INTO utility_assets (id, asset_code, department, asset_type, name, description, road_segment_id, latitude, longitude, geometry_geojson, depth_estimate_m, verification_status, hazard_level, last_verified_at, added_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        assets,
    )

    # 4. Demo Excavation Applications
    apps = [
        # App 1: Completed & Closed (Historical record for Digital Excavation Passport)
        (
            "app-demo-0001", "RS-2026-0001", "usr-contractor-01", "Apex Civic Infra Pvt. Ltd. (Demo)",
            "seg-indiranagar-100ft", "100 Feet Road, Indiranagar", "Near 12th Main Junction, East Shoulder", "Ward 80",
            12.9729, 77.6411,
            json.dumps({"type": "Polygon", "coordinates": [[[77.6410, 12.9731], [77.6412, 12.9731], [77.6412, 12.9727], [77.6410, 12.9727], [77.6410, 12.9731]]]}),
            "Stormwater culvert chamber repair & desilting", 12.0, 1.5, 1.8, "2026-08-10", "2026-08-22",
            json.dumps(["BESCOM", "BWSSB"]), "closed",
            "Restoration verified by Field Inspector. Road reopened with hot-mix bituminous macadam.",
            "usr-municipal-01", "2026-08-08T11:00:00Z", "usr-municipal-01", "2026-08-24T16:30:00Z",
            "Completed stormwater chamber maintenance near 12th Main; full carriageway restored.", "low",
            "2026-08-01T09:00:00Z", "2026-08-24T16:30:00Z",
        ),
        # App 2: THE 10m -> 18m OFC Cable Discrepancy Scenario (Active & Discrepancy Flagged)
        (
            "app-demo-0002", "RS-2026-0002", "usr-contractor-01", "Apex Civic Infra Pvt. Ltd. (Demo)",
            "seg-indiranagar-100ft", "100 Feet Road, Indiranagar", "Opposite CMH Metro Corridor Approach, Northbound Shoulder", "Ward 80",
            12.9768, 77.6409,
            json.dumps({"type": "Polygon", "coordinates": [[[77.6408, 12.9771], [77.6410, 12.9771], [77.6410, 12.9765], [77.6408, 12.9765], [77.6408, 12.9771]]]}),
            "OFC Telecom Fiber Duct Laying (10m approved trench)", 10.0, 0.8, 1.2, "2026-12-02", "2026-12-14",
            json.dumps(["BESCOM", "BWSSB"]), "discrepancy_flagged",
            "Approved for 10m manual trenching only. System discrepancy alert triggered after 18m actual length reported.",
            "usr-municipal-01", "2026-12-01T14:00:00Z", None, None,
            "Left lane shoulder work for OFC cable duct near CMH Road approach. Single-lane slowdown during peak hours.", "moderate",
            "2026-11-26T10:15:00Z", now,
        ),
        # App 3: Pending Utility Clearance (So BESCOM & BWSSB officers have live work on login)
        (
            "app-demo-0003", "RS-2026-0003", "usr-contractor-01", "Apex Civic Infra Pvt. Ltd. (Demo)",
            "seg-mg-road", "Mahatma Gandhi (MG) Road", "Between Trinity Circle & Anil Kumble Junction", "Ward 111",
            12.9752, 77.6122,
            json.dumps({"type": "Polygon", "coordinates": [[[77.6119, 12.9754], [77.6126, 12.9754], [77.6126, 12.9750], [77.6119, 12.9750], [77.6119, 12.9754]]]}),
            "11kV Feeder Joint Inspection & Duct Reinforcement", 15.0, 1.0, 1.5, "2026-12-15", "2026-12-22",
            json.dumps(["BESCOM", "BWSSB"]), "pending_utility_clearance",
            None, None, None, None, None,
            "Planned night-time utility duct reinforcement along MG Road service lane.", "high",
            "2026-12-07T09:30:00Z", now,
        ),
        # App 4: Active / In Progress (Koramangala)
        (
            "app-demo-0004", "RS-2026-0004", "usr-contractor-01", "Apex Civic Infra Pvt. Ltd. (Demo)",
            "seg-koramangala-80ft", "80 Feet Road, Koramangala", "Near Sony World Signal, 4th Block", "Ward 151",
            12.9376, 77.6259,
            json.dumps({"type": "Polygon", "coordinates": [[[77.6257, 12.9379], [77.6261, 12.9379], [77.6261, 12.9373], [77.6257, 12.9373], [77.6257, 12.9379]]]}),
            "Water supply valve replacement & leak arrest", 8.0, 1.2, 1.6, "2026-12-06", "2026-12-12",
            json.dumps(["BWSSB"]), "in_progress",
            "Cleared by BWSSB and approved for daytime repair with traffic marshals.",
            "usr-municipal-01", "2026-12-05T15:00:00Z", None, None,
            "Active water valve repair near Sony World Junction; barricaded 1.5m shoulder.", "moderate",
            "2026-12-03T11:00:00Z", now,
        ),
    ]
    conn.executemany(
        """INSERT INTO excavation_applications (
            id, application_number, contractor_id, contractor_name, road_segment_id, road_name,
            location_description, ward_number, latitude, longitude, boundary_geojson, purpose,
            excavation_length_m, excavation_width_m, excavation_depth_m, proposed_start_date,
            proposed_completion_date, utility_departments, status, municipal_remarks,
            approved_by, approved_at, closed_by, closed_at, public_disruption_summary,
            traffic_impact, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        apps,
    )

    # 5. Documents (mix of private contractor docs & public photos)
    docs = [
        ("doc-001", "app-demo-0002", "usr-contractor-01", "work_order", "OFC_Work_Order_Indiranagar.pdf", "/api/uploads/sample-work-order.pdf", "application/pdf", 245120, 0, "2026-11-26T10:16:00Z"),
        ("doc-002", "app-demo-0002", "usr-contractor-01", "traffic_plan", "Traffic_Diversion_Plan_Ward80.pdf", "/api/uploads/sample-traffic-plan.pdf", "application/pdf", 512040, 0, "2026-11-26T10:17:00Z"),
        ("doc-003", "app-demo-0001", "usr-contractor-01", "site_photo_before", "100ft_road_before.jpg", "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800", "image/jpeg", 180400, 1, "2026-08-10T07:00:00Z"),
    ]
    conn.executemany(
        """INSERT INTO application_documents (id, application_id, uploaded_by, document_type, file_name, file_url, mime_type, file_size_bytes, is_public, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        docs,
    )

    # 6. Utility Clearances
    clearances = [
        ("clr-001", "app-demo-0001", "BESCOM", "usr-bescom-01", "cleared", "verified", "Maintain 1.2m lateral clearance from 11kV feeder.", "Verified against GIS cable log.", "2026-08-04T12:00:00Z", "2026-08-01T09:00:00Z", "2026-08-04T12:00:00Z"),
        ("clr-002", "app-demo-0001", "BWSSB", "usr-utility-01", "cleared_with_conditions", "unverified", "Manual trial pit mandatory before mechanical digging.", "Legacy 600mm main nearby; exact depth unverified.", "2026-08-05T14:00:00Z", "2026-08-01T09:00:00Z", "2026-08-05T14:00:00Z"),
        ("clr-003", "app-demo-0002", "BESCOM", "usr-bescom-01", "cleared_with_conditions", "verified", "No JCB within 1.5m of 11kV feeder (BESCOM-HV-104A).", "Cleared subject to hand-excavation near footpath.", "2026-11-28T11:30:00Z", "2026-11-26T10:15:00Z", "2026-11-28T11:30:00Z"),
        ("clr-004", "app-demo-0002", "BWSSB", "usr-utility-01", "cleared", "unverified", "Inform BWSSB zonal engineer if water main exposed.", "Legacy record only — absence of record does not mean safe to dig.", "2026-11-29T16:00:00Z", "2026-11-26T10:15:00Z", "2026-11-29T16:00:00Z"),
        ("clr-005", "app-demo-0003", "BESCOM", None, "pending", "verified", None, None, None, "2026-12-07T09:30:00Z", now),
        ("clr-006", "app-demo-0003", "BWSSB", None, "pending", "unknown", None, None, None, "2026-12-07T09:30:00Z", now),
        ("clr-007", "app-demo-0004", "BWSSB", "usr-utility-01", "cleared", "verified", "Isolate branch valve prior to trenching.", "Cleared for emergency valve replacement.", "2026-12-04T10:00:00Z", "2026-12-03T11:00:00Z", "2026-12-04T10:00:00Z"),
    ]
    conn.executemany(
        """INSERT INTO utility_clearances (id, application_id, department, officer_id, status, utility_data_confidence, conditions, remarks, responded_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        clearances,
    )

    # 7. Excavation Updates (including the 18m reported vs 10m approved update on RS-2026-0002!)
    updates = [
        ("upd-001", "app-demo-0001", "usr-contractor-01", "completion", 100, 12.0, 1.5, 1.8, 12.9729, 77.6411, "2026-08-22T15:00:00Z",
         json.dumps(["https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800"]), "Culvert repair completed and backfilled.", 1, "2026-08-22T15:00:00Z"),
        ("upd-002", "app-demo-0002", "usr-contractor-01", "before", 10, 0.0, 0.0, 0.0, 12.9768, 77.6409, "2026-12-02T08:00:00Z",
         json.dumps(["https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800"]), "Pre-excavation barricading & safety signage installed.", 1, "2026-12-02T08:00:00Z"),
        ("upd-003", "app-demo-0002", "usr-contractor-01", "during", 65, 18.0, 0.85, 1.2, 12.9768, 77.6409, "2026-12-06T14:20:00Z",
         json.dumps(["https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800"]), "Extended trench to bypass unexpected concrete obstruction; reported actual length 18.0m.", 1, "2026-12-06T14:20:00Z"),
    ]
    conn.executemany(
        """INSERT INTO excavation_updates (id, application_id, submitted_by, stage, progress_percent, actual_length_m, actual_width_m, actual_depth_m, gps_latitude, gps_longitude, captured_at, photo_urls, notes, is_public_photo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        updates,
    )

    # 8. Discrepancy Alert / Violation (10m approved vs 18m reported -> +80% variance!)
    conn.execute(
        """INSERT INTO violations (id, alert_code, application_id, excavation_update_id, discrepancy_type, approved_value, reported_value, variance_percent, severity, status, system_note, officer_review_notes, reviewed_by, reviewed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            "vio-001", "DISC-2026-0001", "app-demo-0002", "upd-003", "length_exceeded",
            10.0, 18.0, 80.0, "high", "inspector_assigned",
            "System-generated discrepancy alert: Reported actual excavation length (18.0 m) exceeds approved length (10.0 m) by 80.0%. This alert requires human officer review and field verification; it is not automatic proof of a legal violation.",
            "Assigned Field Inspector Prakash Gowda for physical trench measurement and safety verification.",
            "usr-municipal-01", "2026-12-06T16:00:00Z", "2026-12-06T14:20:05Z", now,
        ),
    )

    # 9. Inspection Assignments & Reports
    assignments = [
        ("asg-001", "app-demo-0001", None, None, "usr-inspector-01", "usr-municipal-01", "restoration_verification", "normal", "completed", "Verify compaction and asphalt finish before closure.", "2026-08-23", "2026-08-22T16:00:00Z", "2026-08-23T14:00:00Z"),
        ("asg-002", "app-demo-0002", "vio-001", None, "usr-inspector-01", "usr-municipal-01", "discrepancy_verification", "high", "assigned", "Measure actual OFC trench length on 100 Feet Road (reported 18m vs 10m approved) and check proximity to 11kV BESCOM cable.", "2026-12-10", "2026-12-06T16:05:00Z", now),
    ]
    conn.executemany(
        """INSERT INTO inspection_assignments (id, application_id, violation_id, complaint_id, inspector_id, assigned_by, inspection_type, priority, status, instructions, due_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        assignments,
    )

    conn.execute(
        """INSERT INTO inspections (id, assignment_id, application_id, inspector_id, measured_length_m, measured_width_m, measured_depth_m, checklist, findings, remarks, restoration_verified, compliance_status, photo_urls, gps_latitude, gps_longitude, submitted_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            "ins-001", "asg-001", "app-demo-0001", "usr-inspector-01", 12.0, 1.5, 1.8,
            json.dumps({"barricading_removed": True, "surface_level_flush": True, "compaction_satisfactory": True, "debris_cleared": True}),
            "Road surface flush with existing carriageway; compaction and hot-mix finish meet municipal standard.",
            "Recommended for closure.", 1, "restoration_passed",
            json.dumps(["https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800"]),
            12.9729, 77.6411, "2026-08-23T14:00:00Z", "2026-08-23T14:00:00Z",
        ),
    )

    # 10. Restoration Record for completed App 1
    conn.execute(
        """INSERT INTO restoration_records (id, application_id, contractor_id, surface_restored_type, compaction_notes, contractor_remarks, contractor_photo_urls, submitted_at, inspector_id, inspector_verified, inspector_comments, inspector_photo_urls, verified_at, corporation_reviewer_id, corporation_status, corporation_remarks, closed_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            "rst-001", "app-demo-0001", "usr-contractor-01", "Bituminous Macadam (Asphalt)",
            "Layered granular sub-base compacted with vibratory plate compactor.",
            "Restoration completed and debris cleared from footpath.",
            json.dumps(["https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800"]),
            "2026-08-22T15:30:00Z", "usr-inspector-01", 1,
            "Verified on site; surface level and compaction satisfactory.",
            json.dumps(["https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=800"]),
            "2026-08-23T14:00:00Z", "usr-municipal-01", "approved_and_closed",
            "Final restoration approved. Permit closed.", "2026-08-24T16:30:00Z", "2026-08-24T16:30:00Z",
        ),
    )

    # 11. Citizen Complaints
    complaints = [
        ("cmp-001", "CMP-2026-0001", "usr-citizen-01", "Meera Krishnan", "+91-98450-60006", "seg-indiranagar-100ft", "app-demo-0002",
         "unsafe_barricading", "Reflective cones near the OFC trench on 100 Feet Road have shifted onto the cycle lane at night.",
         "100 Feet Road, opposite CMH Approach", 12.9767, 77.6409,
         json.dumps(["https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800"]),
         "under_review", None, None, None, "2026-12-07T18:10:00Z", now),
        ("cmp-002", "CMP-2026-0002", "usr-citizen-01", "Meera Krishnan", "+91-98450-60006", "seg-indiranagar-100ft", "app-demo-0001",
         "waterlogging_or_debris", "Loose gravel left near stormwater grate after culvert repair.",
         "100 Feet Road, 12th Main Junction", 12.9729, 77.6411,
         json.dumps([]), "closed", "usr-inspector-01",
         "Contractor cleared remaining gravel and swept shoulder; verified by field inspector.",
         "2026-08-24T15:00:00Z", "2026-08-23T09:00:00Z", "2026-08-24T15:00:00Z"),
    ]
    conn.executemany(
        """INSERT INTO complaints (id, complaint_number, citizen_id, citizen_name, citizen_contact, road_segment_id, application_id, category, description, location_description, latitude, longitude, photo_urls, status, assigned_inspector_id, resolution_notes, resolved_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        complaints,
    )

    # 12. Status History
    history = [
        ("hst-001", "app-demo-0002", None, "pending_utility_clearance", "usr-contractor-01", "contractor", "Application submitted for 10m OFC cable duct.", "2026-11-26T10:15:00Z"),
        ("hst-002", "app-demo-0002", "pending_utility_clearance", "pending_municipal_review", "usr-utility-01", "utility_officer", "All required utility clearances (BESCOM, BWSSB) submitted.", "2026-11-29T16:00:00Z"),
        ("hst-003", "app-demo-0002", "pending_municipal_review", "approved", "usr-municipal-01", "municipal_officer", "Approved for 10m trenching with hand-digging near 11kV feeder.", "2026-12-01T14:00:00Z"),
        ("hst-004", "app-demo-0002", "approved", "discrepancy_flagged", "usr-contractor-01", "contractor", "Discrepancy alert DISC-2026-0001 generated: reported length 18.0m vs approved 10.0m.", "2026-12-06T14:20:05Z"),
    ]
    conn.executemany(
        """INSERT INTO application_status_history (id, application_id, previous_status, new_status, changed_by, changed_by_role, remarks, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        history,
    )

    # 13. Notifications
    notifs = [
        ("ntf-001", "usr-municipal-01", "Discrepancy Alert: RS-2026-0002", "Reported length (18.0m) exceeds approved length (10.0m) by 80%. Human review required.", "discrepancy", "violation", "vio-001", 0, "2026-12-06T14:20:05Z"),
        ("ntf-002", "usr-inspector-01", "New Inspection Assigned", "Discrepancy verification assigned for RS-2026-0002 on 100 Feet Road, Indiranagar.", "inspection", "assignment", "asg-002", 0, "2026-12-06T16:05:00Z"),
        ("ntf-003", "usr-bescom-01", "Pending Clearance Request: RS-2026-0003", "New 11kV duct reinforcement request on MG Road awaits BESCOM clearance.", "warning", "application", "app-demo-0003", 0, "2026-12-07T09:30:00Z"),
        ("ntf-004", "usr-utility-01", "Pending Clearance Request: RS-2026-0003", "New excavation request on MG Road awaits BWSSB clearance.", "warning", "application", "app-demo-0003", 0, "2026-12-07T09:30:00Z"),
    ]
    conn.executemany(
        """INSERT INTO notifications (id, user_id, title, message, category, related_entity_type, related_entity_id, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        notifs,
    )

    # 14. Audit Logs
    audits = [
        ("aud-001", "usr-contractor-01", "contractor", "APPLICATION_SUBMITTED", "excavation_application", "app-demo-0002", json.dumps({"application_number": "RS-2026-0002", "approved_length_m": 10.0}), "2026-11-26T10:15:00Z"),
        ("aud-002", "usr-bescom-01", "bescom_officer", "UTILITY_CLEARANCE_SUBMITTED", "utility_clearance", "clr-003", json.dumps({"department": "BESCOM", "status": "cleared_with_conditions"}), "2026-11-28T11:30:00Z"),
        ("aud-003", "usr-municipal-01", "municipal_officer", "APPLICATION_APPROVED", "excavation_application", "app-demo-0002", json.dumps({"application_number": "RS-2026-0002"}), "2026-12-01T14:00:00Z"),
        ("aud-004", "usr-contractor-01", "contractor", "DISCREPANCY_ALERT_CREATED", "violation", "vio-001", json.dumps({"approved_m": 10.0, "reported_m": 18.0, "variance_pct": 80.0}), "2026-12-06T14:20:05Z"),
    ]
    conn.executemany(
        """INSERT INTO audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, details, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        audits,
    )


# --- Shared Repository Helpers ---
def get_profile_by_id(profile_id: str) -> Optional[dict[str, Any]]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM profiles WHERE id = ?", (profile_id,)).fetchone()
        if not row:
            return None
        d = dict(row)
        d["is_active"] = bool(d["is_active"])
        return d


def get_profile_by_email(email: str) -> Optional[dict[str, Any]]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM profiles WHERE lower(email) = lower(?)", (email,)).fetchone()
        if not row:
            return None
        d = dict(row)
        d["is_active"] = bool(d["is_active"])
        return d


def sanitize_profile(profile: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in profile.items() if k != "password_hash"}


def log_audit(conn: sqlite3.Connection, actor: Optional[dict], action: str, entity_type: str, entity_id: str, details: dict[str, Any]) -> None:
    conn.execute(
        """INSERT INTO audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, details, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            new_id(),
            actor["id"] if actor else None,
            actor["role"] if actor else "system",
            action,
            entity_type,
            entity_id,
            json.dumps(details),
            utc_now(),
        ),
    )


def create_notification(
    conn: sqlite3.Connection,
    user_id: str,
    title: str,
    message: str,
    category: str = "info",
    related_entity_type: Optional[str] = None,
    related_entity_id: Optional[str] = None,
) -> None:
    conn.execute(
        """INSERT INTO notifications (id, user_id, title, message, category, related_entity_type, related_entity_id, is_read, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)""",
        (new_id(), user_id, title, message, category, related_entity_type, related_entity_id, utc_now()),
    )


def notify_role(
    conn: sqlite3.Connection,
    role: str,
    title: str,
    message: str,
    category: str = "info",
    related_entity_type: Optional[str] = None,
    related_entity_id: Optional[str] = None,
    department: Optional[str] = None,
) -> None:
    if department:
        rows = conn.execute(
            "SELECT id FROM profiles WHERE role = ? AND upper(COALESCE(department, '')) = upper(?) AND is_active = 1",
            (role, department),
        ).fetchall()
    else:
        rows = conn.execute("SELECT id FROM profiles WHERE role = ? AND is_active = 1", (role,)).fetchall()
    for r in rows:
        create_notification(conn, r["id"], title, message, category, related_entity_type, related_entity_id)


def hydrate_application(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    app_dict = _row_to_dict(row, ("boundary_geojson", "utility_departments"))
    app_id = app_dict["id"]

    clearances = [
        dict(r)
        for r in conn.execute(
            """SELECT uc.*, p.full_name AS officer_name
               FROM utility_clearances uc
               LEFT JOIN profiles p ON p.id = uc.officer_id
               WHERE uc.application_id = ?
               ORDER BY uc.department""",
            (app_id,),
        ).fetchall()
    ]
    app_dict["utility_clearances"] = clearances
    app_dict["all_utilities_cleared"] = bool(clearances) and all(
        c["status"] in ("cleared", "cleared_with_conditions") for c in clearances
    )

    docs = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM application_documents WHERE application_id = ? ORDER BY created_at DESC",
            (app_id,),
        ).fetchall()
    ]
    for d in docs:
        d["is_public"] = bool(d["is_public"])
    app_dict["documents"] = docs

    updates = [
        _row_to_dict(r, ("photo_urls",))
        for r in conn.execute(
            "SELECT * FROM excavation_updates WHERE application_id = ? ORDER BY created_at DESC",
            (app_id,),
        ).fetchall()
    ]
    for u in updates:
        u["is_public_photo"] = bool(u["is_public_photo"])
    app_dict["updates"] = updates

    violations = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM violations WHERE application_id = ? ORDER BY created_at DESC",
            (app_id,),
        ).fetchall()
    ]
    app_dict["discrepancies"] = violations

    inspections = [
        _row_to_dict(r, ("checklist", "photo_urls"))
        for r in conn.execute(
            """SELECT i.*, p.full_name AS inspector_name, ia.inspection_type, ia.priority
               FROM inspections i
               LEFT JOIN profiles p ON p.id = i.inspector_id
               LEFT JOIN inspection_assignments ia ON ia.id = i.assignment_id
               WHERE i.application_id = ?
               ORDER BY i.submitted_at DESC""",
            (app_id,),
        ).fetchall()
    ]
    for ins in inspections:
        ins["restoration_verified"] = bool(ins["restoration_verified"])
    app_dict["inspections"] = inspections

    assignments = [
        dict(r)
        for r in conn.execute(
            """SELECT ia.*, p.full_name AS inspector_name
               FROM inspection_assignments ia
               LEFT JOIN profiles p ON p.id = ia.inspector_id
               WHERE ia.application_id = ?
               ORDER BY ia.created_at DESC""",
            (app_id,),
        ).fetchall()
    ]
    app_dict["inspection_assignments"] = assignments

    restoration_row = conn.execute(
        "SELECT * FROM restoration_records WHERE application_id = ?", (app_id,)
    ).fetchone()
    if restoration_row:
        rst = _row_to_dict(restoration_row, ("contractor_photo_urls", "inspector_photo_urls"))
        if rst["inspector_verified"] is not None:
            rst["inspector_verified"] = bool(rst["inspector_verified"])
        app_dict["restoration"] = rst
    else:
        app_dict["restoration"] = None

    history = [
        dict(r)
        for r in conn.execute(
            """SELECT h.*, p.full_name AS changed_by_name
               FROM application_status_history h
               LEFT JOIN profiles p ON p.id = h.changed_by
               WHERE h.application_id = ?
               ORDER BY h.created_at DESC""",
            (app_id,),
        ).fetchall()
    ]
    app_dict["status_history"] = history
    return app_dict
