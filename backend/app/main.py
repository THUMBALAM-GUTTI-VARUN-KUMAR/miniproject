from pathlib import Path
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.db.database import init_db, new_id
from app.routers import (
    applications,
    auth,
    complaints,
    gis,
    inspections,
    monitoring,
    municipal,
    notifications,
    public,
    restoration,
    utilities,
)

init_db()

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Role-based civic-tech API for coordinating urban road excavations, utility clearances, discrepancy alerts, field inspections, restoration verification, and citizen transparency.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS + ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded files (in Supabase mode, Supabase Storage URLs can be used directly)
app.mount("/api/uploads", StaticFiles(directory=str(settings.UPLOAD_DIR)), name="uploads")

# Register modular routers
API_PREFIX = "/api"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(applications.router, prefix=API_PREFIX)
app.include_router(municipal.router, prefix=API_PREFIX)
app.include_router(utilities.router, prefix=API_PREFIX)
app.include_router(gis.router, prefix=API_PREFIX)
app.include_router(monitoring.router, prefix=API_PREFIX)
app.include_router(inspections.router, prefix=API_PREFIX)
app.include_router(restoration.router, prefix=API_PREFIX)
app.include_router(complaints.router, prefix=API_PREFIX)
app.include_router(notifications.router, prefix=API_PREFIX)
app.include_router(public.router, prefix=API_PREFIX)


@app.post("/api/upload", tags=["File Uploads"])
async def upload_generic_file(file: UploadFile = File(...)):
    """Upload a site photo or supporting document for demo/local mode."""
    safe_ext = Path(file.filename or "upload.bin").suffix[:10]
    stored_name = f"{new_id()}{safe_ext}"
    dest = settings.UPLOAD_DIR / stored_name
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 10MB limit")
    dest.write_bytes(content)
    return {
        "file_name": file.filename or stored_name,
        "file_url": f"/api/uploads/{stored_name}",
        "mime_type": file.content_type or "application/octet-stream",
        "file_size_bytes": len(content),
    }


@app.get("/api/health", tags=["System"])
def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "demo_mode": settings.is_demo_mode,
        "storage_mode": "local_sqlite_demo" if settings.is_demo_mode else "supabase_postgresql",
        "notice": (
            "Running in clearly labeled Local Demo Mode (SQLite). Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for Supabase PostgreSQL persistence."
            if settings.is_demo_mode
            else "Connected to Supabase PostgreSQL."
        ),
    }
