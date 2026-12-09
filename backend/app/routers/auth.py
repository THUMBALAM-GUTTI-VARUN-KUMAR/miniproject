from fastapi import APIRouter, Depends, HTTPException, status

from app.auth.security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from app.config import settings
from app.db.database import (
    get_db,
    get_profile_by_email,
    get_profile_by_id,
    log_audit,
    new_id,
    sanitize_profile,
    utc_now,
)
from app.models.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
)

router = APIRouter(prefix="/auth", tags=["Authentication & Profiles"])


@router.post("/login")
def login(payload: LoginRequest):
    profile = get_profile_by_email(payload.email.strip())
    if not profile or not verify_password(payload.password, profile["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not profile.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )
    token = create_access_token(profile)
    with get_db() as conn:
        log_audit(conn, profile, "USER_LOGIN", "profile", profile["id"], {"email": profile["email"]})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": sanitize_profile(profile),
        "demo_mode": settings.is_demo_mode,
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest):
    existing = get_profile_by_email(payload.email.strip())
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )
    now = utc_now()
    uid = new_id()
    dept = payload.department
    if payload.role == "bescom_officer" and not dept:
        dept = "BESCOM"
    elif payload.role == "utility_officer" and not dept:
        dept = "BWSSB"

    with get_db() as conn:
        conn.execute(
            """INSERT INTO profiles (id, email, password_hash, full_name, role, organization, department, phone, license_number, is_active, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)""",
            (
                uid,
                payload.email.strip().lower(),
                hash_password(payload.password),
                payload.full_name.strip(),
                payload.role,
                payload.organization,
                dept,
                payload.phone,
                payload.license_number,
                now,
                now,
            ),
        )
        profile = get_profile_by_id(uid)
        log_audit(conn, profile, "USER_REGISTERED", "profile", uid, {"role": payload.role})

    token = create_access_token(profile)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": sanitize_profile(profile),
        "demo_mode": settings.is_demo_mode,
    }


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    # Intentionally returns a generic message to avoid user enumeration
    return {
        "message": (
            f"If an account exists for {payload.email}, password reset instructions have been queued. "
            + ("(Demo Mode: no real email is sent; use demo credentials or register a test account.)" if settings.is_demo_mode else "")
        )
    }


@router.post("/logout")
def logout(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        log_audit(conn, user, "USER_LOGOUT", "profile", user["id"], {})
    return {"message": "Logged out successfully"}


@router.get("/me")
def get_me(user: dict = Depends(get_current_user)):
    return {"user": sanitize_profile(user), "demo_mode": settings.is_demo_mode}


@router.patch("/me")
def update_me(payload: ProfileUpdateRequest, user: dict = Depends(get_current_user)):
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    if not updates:
        return {"user": sanitize_profile(user)}
    updates["updated_at"] = utc_now()
    set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
    values = list(updates.values()) + [user["id"]]
    with get_db() as conn:
        conn.execute(f"UPDATE profiles SET {set_clause} WHERE id = ?", values)
        log_audit(conn, user, "PROFILE_UPDATED", "profile", user["id"], {"fields": list(updates.keys())})
    refreshed = get_profile_by_id(user["id"])
    return {"user": sanitize_profile(refreshed)}


@router.get("/inspectors")
def list_inspectors(user: dict = Depends(require_roles("municipal_officer", "utility_officer", "bescom_officer"))):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, full_name, email, organization, department, phone, license_number FROM profiles WHERE role = 'field_inspector' AND is_active = 1 ORDER BY full_name"
        ).fetchall()
    return {"inspectors": [dict(r) for r in rows]}


@router.get("/demo-accounts")
def get_demo_accounts():
    if not settings.is_demo_mode:
        return {"demo_mode": False, "accounts": []}
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, email, full_name, role, organization, department FROM profiles WHERE email LIKE '%@roadsync.demo' ORDER BY id"
        ).fetchall()
    return {
        "demo_mode": True,
        "demo_password_hint": "RoadSync@2026",
        "accounts": [dict(r) for r in rows],
    }
