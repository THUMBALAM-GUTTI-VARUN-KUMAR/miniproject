# RoadSync – Road Excavation Management System

> **Academic Prototype Notice:** RoadSync is a college-level full-stack civic-tech prototype built for demonstration purposes. It is **not** an officially deployed government portal and does not connect to live municipal or utility agency databases.

RoadSync coordinates urban road excavations across **Municipal Corporation Officers**, **Contractors**, **Utility Department Officers (BWSSB/Gas/Telecom)**, **BESCOM Power Officers**, **Field Inspectors**, and **Citizens** on a single auditable, role-based platform.

---

## 1. Architecture & Folder Structure

```text
c:\excavation
├── .env.example                      # Root environment variable template
├── .gitignore
├── README.md
├── database/
│   └── schema.sql                    # Normalized 15-table PostgreSQL schema + Supabase RLS policies
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                   # FastAPI entrypoint, CORS, static uploads, router registration
│   │   ├── config.py                 # Env config + explicit DEMO_MODE detection
│   │   ├── auth/
│   │   │   └── security.py           # PBKDF2 password hashing, JWT auth, backend RBAC dependencies
│   │   ├── db/
│   │   │   └── database.py           # SQLite demo store mirroring the 15-table schema + demo seed
│   │   ├── models/
│   │   │   └── schemas.py            # Pydantic v2 request/validation schemas
│   │   └── routers/
│   │       ├── auth.py               # Login, register, forgot password, profile, demo accounts
│   │       ├── applications.py       # Contractor application CRUD & document uploads
│   │       ├── municipal.py          # KPIs, gated approvals, closure, audit logs
│   │       ├── utilities.py          # BESCOM & utility clearances + underground asset registry
│   │       ├── gis.py                # Role-aware GIS map layers & filters
│   │       ├── monitoring.py         # Progress updates + automatic discrepancy detection
│   │       ├── inspections.py        # Inspector assignments & field inspection reports
│   │       ├── restoration.py        # Contractor restoration submission & inspector verification
│   │       ├── complaints.py         # Citizen complaint submission, tracking & resolution
│   │       ├── notifications.py      # Role & user notifications
│   │       └── public.py             # Sanitized Citizen Portal & Digital Excavation Passport
│   └── tests/
│       └── test_end_to_end.py        # Automated 14-step lifecycle + RBAC + privacy test suite
└── frontend/
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.js
    └── src/
        ├── App.tsx                   # React Router + Role-protected routes
        ├── context/AuthContext.tsx   # Auth state & role redirection
        ├── lib/api.ts                # Typed API client & file upload helper
        ├── types/index.ts            # TypeScript domain interfaces
        ├── components/
        │   ├── AppLayout.tsx         # Dark navy sidebar, top bar, notifications, demo banner
        │   ├── InteractiveMap.tsx    # Mapbox GL JS map + interactive SVG fallback canvas
        │   └── StatusBadge.tsx       # Standardized civic status badges
        └── pages/
            ├── LoginPage.tsx
            ├── ProfilePage.tsx
            ├── ContractorDashboard.tsx
            ├── NewApplicationPage.tsx
            ├── MunicipalDashboard.tsx
            ├── UtilityDashboard.tsx
            ├── InspectorDashboard.tsx
            ├── GisMapPage.tsx
            ├── CitizenPortalPage.tsx
            └── ExcavationPassportPage.tsx
```

---

## 2. Database Schema & Supabase Setup Instructions

The complete normalized PostgreSQL schema with all **15 tables**, primary/foreign keys, check constraints, indexes, `updated_at` triggers, and **Supabase Row Level Security (RLS)** policies is located in [`database/schema.sql`](database/schema.sql):

- `profiles`, `road_segments`, `excavation_applications`, `application_documents`, `application_status_history`, `utility_assets`, `utility_clearances`, `excavation_updates`, `violations`, `inspection_assignments`, `inspections`, `restoration_records`, `complaints`, `notifications`, `audit_logs`.

### Setting Up Supabase
1. Create a free project at [supabase.com](https://supabase.com) (verify current free-tier limits on Supabase's pricing page).
2. Open **SQL Editor** in your Supabase dashboard, paste the contents of `database/schema.sql`, and click **Run**.
3. Create a Storage bucket named `roadsync-uploads` (set private for contractor documents, public-read for public site photos).
4. Copy your Project URL, `anon` key, and `service_role` key into `backend/.env` (set `DEMO_MODE=false`) and copy only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` into `frontend/.env`.
5. **Security Rule:** Never expose `SUPABASE_SERVICE_ROLE_KEY` in `frontend/.env` or client-side code.

> **Local Demo Mode:** If Supabase credentials are not configured, the backend automatically starts in a clearly labeled **Prototype Demo Mode** backed by local SQLite (`backend/roadsync_demo.db`) so all 6 roles and the full 14-step workflow can be demonstrated immediately.

---

## 3. Installation & Running Locally

### Prerequisites
- **Node.js** 18+ and **npm**
- **Python** 3.11+

### Backend (FastAPI)
```powershell
cd c:\excavation\backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```
- Interactive OpenAPI / Swagger docs: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/health`

### Frontend (React + Vite + TypeScript)
```powershell
cd c:\excavation\frontend
npm install
npm run dev
```
- Web application: `http://localhost:5173`
- Optional Mapbox token: copy `.env.example` to `frontend/.env` and set `VITE_MAPBOX_TOKEN=<your_token>`. Without a token, RoadSync automatically renders an interactive Bengaluru Corridor GIS fallback canvas without crashing.

---

## 4. Demo Login Accounts (Local Testing Only)

All local demo accounts use password: **`RoadSync@2026`**

| Role | Email | Dashboard Route |
| :--- | :--- | :--- |
| **Municipal Corporation Officer** | `municipal@roadsync.demo` | `/municipal` |
| **Contractor** | `contractor@roadsync.demo` | `/contractor` |
| **Utility Department Officer (BWSSB)** | `utility@roadsync.demo` | `/utility` |
| **BESCOM Officer** | `bescom@roadsync.demo` | `/utility` |
| **Field Inspector** | `inspector@roadsync.demo` | `/inspector` |
| **Citizen** | `citizen@roadsync.demo` | `/citizen` |

Public routes accessible without signing in: `/citizen`, `/map`, `/passport`.

---

## 5. Key API Endpoints

| Module | Method & Path | Role Authorization |
| :--- | :--- | :--- |
| **Auth** | `POST /api/auth/login`, `/register`, `/forgot-password`, `GET/PATCH /api/auth/me` | Public / Authenticated |
| **Applications** | `GET/POST /api/applications`, `GET /api/applications/{id}`, `POST /api/applications/{id}/documents` | Contractor / Officers |
| **Municipal** | `GET /api/municipal/dashboard`, `POST /api/municipal/applications/{id}/decision`, `POST .../close`, `GET /api/municipal/audit-logs` | `municipal_officer` |
| **Utilities** | `GET /api/utilities/clearances`, `POST /api/utilities/clearances/{id}/respond`, `GET/POST/PATCH /api/utilities/assets` | `utility_officer`, `bescom_officer`, `municipal_officer` |
| **Monitoring** | `POST /api/monitoring/applications/{id}/updates`, `GET /api/monitoring/discrepancies`, `POST /api/monitoring/discrepancies/{id}/review` | `contractor` / `municipal_officer` |
| **Inspections** | `GET/POST /api/inspections/assignments`, `GET/POST /api/inspections/reports` | `municipal_officer`, `field_inspector` |
| **Restoration** | `POST /api/restoration/applications/{id}/submit`, `POST /api/restoration/applications/{id}/verify` | `contractor` / `field_inspector` |
| **Complaints** | `POST /api/complaints`, `GET /api/complaints/track/{num}`, `GET/PATCH /api/complaints` | Public / Citizen / Municipal / Inspector |
| **GIS & Public** | `GET /api/gis/layers`, `GET /api/public/excavations`, `GET /api/public/road-segments`, `GET /api/public/passport/{segment_id}` | Public (Sanitized) / Officers |

---

## 6. Automated End-to-End Testing

Run the 14-step lifecycle, discrepancy detection, RBAC, and citizen privacy test suite:

```powershell
cd c:\excavation\backend
python -m pytest -v
```

---

## 7. Deployment Instructions

- **Frontend (Vercel):** Import the repository in Vercel, set Root Directory to `frontend`, Build Command `npm run build`, Output Directory `dist`, and configure `VITE_API_BASE_URL` (your deployed FastAPI URL + `/api`) and `VITE_MAPBOX_TOKEN`.
- **Backend (Render / Railway / Fly.io):** Set Root Directory to `backend`, Build Command `pip install -r requirements.txt`, Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, and configure `JWT_SECRET`, `CORS_ORIGINS`, and Supabase environment variables.

---

## 8. Known Limitations

1. **Prototype Persistence in Demo Mode:** Without Supabase credentials configured, data is stored in a local SQLite database (`backend/roadsync_demo.db`) and uploaded files are stored on local disk (`backend/uploads`).
2. **Subsurface Utility Data Completeness:** Underground utility records are manually entered for demonstration; absence of a mapped asset never guarantees an area is safe to dig.
3. **Discrepancy Alerts vs. Legal Violations:** Automated dimension discrepancy alerts are strictly flags for human officer review and field measurement, not automated legal determinations.
4. **Email / SMS Delivery:** Forgot-password and notification events are logged in-app rather than dispatched through a live SMTP/SMS gateway in prototype mode.
