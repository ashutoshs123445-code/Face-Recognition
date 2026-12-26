from datetime import datetime, timezone
from typing import Dict, Any, Tuple

_IDEMPOTENCY_MEMORY: Dict[str, Dict[str, Any]] = {}


def record_idempotent_attendance(
    person_uid: str,
    person_name: str,
    session_id: str,
    date_key: str,
    action: str,
    late_after_time: str = "09:15",
) -> Tuple[bool, Dict[str, Any]]:
    """
    Records attendance idempotently per (session_id, person_uid, date_key, action).
    Returns (already_recorded, payload).
    """
    key = f"{session_id}:{person_uid}:{date_key}:{action}"
    if key in _IDEMPOTENCY_MEMORY:
        return True, _IDEMPOTENCY_MEMORY[key]

    now = datetime.now(timezone.utc)
    hhmm = now.strftime("%H:%M")
    status = "checked_out" if action == "check_out" else ("late" if hhmm > late_after_time else "present")

    payload = {
        "idempotency_key": key,
        "person_uid": person_uid,
        "name": person_name,
        "session_id": session_id,
        "date_key": date_key,
        "status": status,
        "check_in_at": now.isoformat(),
    }
    _IDEMPOTENCY_MEMORY[key] = payload
    return False, payload
