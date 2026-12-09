from fastapi import APIRouter, Depends, HTTPException

from app.auth.security import get_current_user
from app.db.database import get_db

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
def list_notifications(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
            (user["id"],),
        ).fetchall()
        items = []
        for r in rows:
            d = dict(r)
            d["is_read"] = bool(d["is_read"])
            items.append(d)
    unread_count = sum(1 for i in items if not i["is_read"])
    return {"notifications": items, "unread_count": unread_count}


@router.patch("/{notification_id}/read")
def mark_notification_read(notification_id: str, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM notifications WHERE id = ? AND user_id = ?",
            (notification_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Notification not found")
        conn.execute("UPDATE notifications SET is_read = 1 WHERE id = ?", (notification_id,))
    return {"message": "Notification marked as read"}


@router.post("/read-all")
def mark_all_read(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        conn.execute("UPDATE notifications SET is_read = 1 WHERE user_id = ?", (user["id"],))
    return {"message": "All notifications marked as read"}
