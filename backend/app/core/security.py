import base64
import hashlib
import hmac
import secrets
import time
from typing import Literal, Optional

from fastapi import Depends, Header, HTTPException, status
from pydantic import BaseModel

from app.core.config import get_settings

Role = Literal["super_admin", "admin", "operator", "user"]
ROLE_WEIGHT = {"user": 1, "operator": 2, "admin": 3, "super_admin": 4}

_EPHEMERAL_SECRET = secrets.token_hex(32)


def get_hmac_secret() -> str:
    cfg = get_settings()
    return cfg.biometric_hmac_secret or _EPHEMERAL_SECRET


class AuthenticatedUser(BaseModel):
    uid: str
    email: str = ""
    role: Role = "user"


def resolve_role(uid: str, email: str, firestore_role: Optional[str] = None) -> Role:
    cfg = get_settings()
    super_emails = {
        e.strip().lower() for e in cfg.super_admin_emails.split(",") if e.strip()
    }
    admin_uids = {u.strip() for u in cfg.admin_uids.split(",") if u.strip()}

    if email.lower() in super_emails:
        return "super_admin"
    if uid in admin_uids:
        return "admin"
    if firestore_role in ("super_admin", "admin", "operator"):
        return firestore_role  # type: ignore[return-value]
    return "user"


def verify_bearer_token(authorization: str = Header(default="")) -> AuthenticatedUser:
    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or malformed Bearer token",
        )
    token = authorization[7:].strip()
    try:
        import firebase_admin
        from firebase_admin import auth as fb_auth

        if not firebase_admin._apps:
            firebase_admin.initialize_app()
        decoded = fb_auth.verify_id_token(token, check_revoked=True)
        uid = decoded["uid"]
        email = decoded.get("email", "")
        claim_role = decoded.get("role")
        return AuthenticatedUser(
            uid=uid,
            email=email,
            role=resolve_role(uid, email, claim_role),
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid authentication token: {exc}",
        ) from exc


def require_role(min_role: Role):
    def _dependency(
        current_user: AuthenticatedUser = Depends(verify_bearer_token),
    ) -> AuthenticatedUser:
        if ROLE_WEIGHT[current_user.role] < ROLE_WEIGHT[min_role]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires {min_role} privilege",
            )
        return current_user

    return _dependency


def sign_liveness_token(challenge_id: str, uid: str, ttl_seconds: int = 30) -> str:
    expires_at = int(time.time()) + ttl_seconds
    payload = f"{challenge_id}:{uid}:{expires_at}"
    sig = hmac.new(
        get_hmac_secret().encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return base64.urlsafe_b64encode(f"{payload}:{sig}".encode("utf-8")).decode("utf-8")


def verify_liveness_token(token: str, expected_uid: str) -> bool:
    try:
        raw = base64.urlsafe_b64decode(token.encode("utf-8")).decode("utf-8")
        challenge_id, uid, exp_str, sig = raw.split(":")
        if uid != expected_uid:
            return False
        if int(time.time()) > int(exp_str):
            return False
        expected_sig = hmac.new(
            get_hmac_secret().encode("utf-8"),
            f"{challenge_id}:{uid}:{exp_str}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(sig, expected_sig)
    except Exception:
        return False
