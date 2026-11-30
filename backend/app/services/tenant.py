from __future__ import annotations

from typing import Any, Optional

from fastapi import Request
from sqlalchemy import or_

from app.config import settings


def parse_int_tg_id(val: Any) -> Optional[int]:
    if val is None:
        return None
    s = str(val).strip()
    if not s or s.lower() in ("null", "undefined", "none"):
        return None
    try:
        return int(s)
    except (ValueError, TypeError):
        return None


def extract_tg_user_id(request: Optional[Request]) -> Optional[int]:
    """Extract Telegram user ID from request headers or query params."""
    if request is None:
        return None
    raw = (
        request.headers.get("x-telegram-user-id")
        or request.headers.get("x-user-id")
        or request.query_params.get("user_id")
    )
    return parse_int_tg_id(raw)


def is_platform_owner(tg_user_id: Optional[int]) -> bool:
    if tg_user_id is None:
        return False
    owner_raw = getattr(settings, "telegram_owner_id", None)
    owner_id = parse_int_tg_id(owner_raw)
    return owner_id is not None and tg_user_id == owner_id


def apply_owner_scope(stmt: Any, column: Any, tg_user_id: Optional[int]) -> Any:
    """Scope a SQLAlchemy select/delete statement to the requesting user.

    - If tg_user_id is None (internal/local tests without auth headers), no filter is applied.
    - Platform owner sees their own rows plus legacy rows with NULL owner_tg_id.
    - Other users strictly see only rows with column == tg_user_id.
    """
    if tg_user_id is None:
        return stmt
    if is_platform_owner(tg_user_id):
        return stmt.where(or_(column == tg_user_id, column.is_(None)))
    return stmt.where(column == tg_user_id)


def can_access_record(record_owner_tg_id: Optional[int], tg_user_id: Optional[int]) -> bool:
    if tg_user_id is None:
        return True
    if record_owner_tg_id is None:
        return is_platform_owner(tg_user_id)
    return record_owner_tg_id == tg_user_id


def normalize_tg_handle(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    val = raw.strip()
    for prefix in ("https://t.me/", "http://t.me/", "t.me/"):
        if val.lower().startswith(prefix):
            val = val[len(prefix):]
    val = val.lstrip("@").split("?")[0].strip("/")
    return val or None
