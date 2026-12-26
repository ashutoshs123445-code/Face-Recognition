import secrets
import time
from typing import Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from app.core.security import (
    AuthenticatedUser,
    require_role,
    sign_liveness_token,
    verify_bearer_token,
    verify_liveness_token,
)
from app.models.schemas import (
    AttendanceRecordRequest,
    EnrollmentRequest,
    LivenessVerifyRequest,
    ManualCorrectionRequest,
)
from app.services.attendance_service import record_idempotent_attendance

router = APIRouter(prefix="/api/v1", tags=["Biometric Attendance"])

_CHALLENGES: Dict[str, Dict[str, Any]] = {}


@router.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "engine": "fastapi-opencv-arcface"}


@router.post("/auth/verify-role")
def verify_role(user: AuthenticatedUser = Depends(verify_bearer_token)) -> Dict[str, Any]:
    return {
        "uid": user.uid,
        "email": user.email,
        "role": user.role,
        "permissions": {
            "canManageRoles": user.role == "super_admin",
            "canDeleteBiometrics": user.role in ("super_admin", "admin"),
            "canCorrectAttendance": user.role in ("super_admin", "admin"),
            "canRunScanner": user.role in ("super_admin", "admin", "operator"),
        },
    }


@router.post("/biometric/liveness-challenge")
def create_liveness_challenge(
    user: AuthenticatedUser = Depends(verify_bearer_token),
) -> Dict[str, Any]:
    challenge_id = secrets.token_hex(12)
    nonce = secrets.token_hex(16)
    direction = secrets.choice(["turn_left", "turn_right"])
    steps = [direction, "blink"]
    issued_at = int(time.time() * 1000)
    expires_at = issued_at + 45_000
    _CHALLENGES[challenge_id] = {
        "uid": user.uid,
        "steps": steps,
        "expires_at": expires_at,
    }
    return {
        "challengeId": challenge_id,
        "nonce": nonce,
        "steps": steps,
        "issuedAt": issued_at,
        "expiresAt": expires_at,
    }


@router.post("/biometric/liveness-verify")
def verify_liveness(
    body: LivenessVerifyRequest,
    user: AuthenticatedUser = Depends(verify_bearer_token),
) -> Dict[str, Any]:
    record = _CHALLENGES.get(body.challenge_id)
    if not record or record["uid"] != user.uid:
        raise HTTPException(status_code=400, detail="Unknown liveness challenge")
    if int(time.time() * 1000) > record["expires_at"]:
        _CHALLENGES.pop(body.challenge_id, None)
        raise HTTPException(status_code=400, detail="Liveness challenge expired")
    if not all(s in body.completed_steps for s in record["steps"]) or not body.blink_detected:
        raise HTTPException(status_code=422, detail="Incomplete liveness challenge")
    if body.motion_variance <= 0.0015:
        raise HTTPException(status_code=422, detail="Insufficient natural facial micro-motion")

    _CHALLENGES.pop(body.challenge_id, None)
    token = sign_liveness_token(body.challenge_id, user.uid, ttl_seconds=30)
    return {"verified": True, "token": token}


@router.post("/enrollment")
def enroll_person(
    body: EnrollmentRequest,
    user: AuthenticatedUser = Depends(require_role("operator")),
) -> Dict[str, Any]:
    if not body.consent_granted:
        raise HTTPException(status_code=400, detail="Informed biometric consent is required.")
    return {
        "status": "validated",
        "enrolled_by": user.uid,
        "id_number": body.id_number,
        "samples_received": len(body.images_base64),
    }


@router.post("/attendance/record")
def record_attendance(
    body: AttendanceRecordRequest,
    user: AuthenticatedUser = Depends(require_role("operator")),
) -> Dict[str, Any]:
    if body.liveness_token and not verify_liveness_token(body.liveness_token, user.uid):
        raise HTTPException(status_code=403, detail="Invalid liveness verification token")

    already, payload = record_idempotent_attendance(
        person_uid=body.person_uid,
        person_name=body.person_uid,
        session_id=body.session_id,
        date_key=body.date_key,
        action=body.action,
        late_after_time=body.late_after_time,
    )
    return {"alreadyRecorded": already, **payload}


@router.post("/attendance/correct")
def correct_attendance(
    body: ManualCorrectionRequest,
    user: AuthenticatedUser = Depends(require_role("admin")),
) -> Dict[str, Any]:
    return {
        "updated": True,
        "record_id": body.record_id,
        "new_status": body.new_status,
        "reason": body.reason,
        "actor_uid": user.uid,
    }
