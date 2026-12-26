from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class QualityMetrics(BaseModel):
    face_count: int
    single_face_ok: bool
    brightness: float
    sharpness: float
    passive_pad_score: float
    passed: bool
    issues: List[str] = Field(default_factory=list)


class EnrollmentRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    id_number: str = Field(min_length=1, max_length=64)
    department: str = ""
    college: str = ""
    consent_granted: bool
    images_base64: List[str] = Field(min_length=3, max_length=3)


class RecognitionRequest(BaseModel):
    image_base64: str
    session_id: str = "morning-check-in"
    action: Literal["check_in", "check_out"] = "check_in"
    liveness_token: Optional[str] = None


class RecognitionResponse(BaseModel):
    matched: bool
    person_uid: Optional[str] = None
    name: Optional[str] = None
    cosine_similarity: float = 0.0
    margin: float = 0.0
    reason: str
    quality: QualityMetrics


class LivenessVerifyRequest(BaseModel):
    challenge_id: str
    completed_steps: List[str]
    blink_detected: bool
    motion_variance: float


class AttendanceRecordRequest(BaseModel):
    person_uid: str
    session_id: str
    date_key: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    action: Literal["check_in", "check_out"] = "check_in"
    late_after_time: str = "09:15"
    liveness_token: Optional[str] = None


class ManualCorrectionRequest(BaseModel):
    record_id: str
    new_status: Literal["present", "late", "absent", "excused", "checked_out"]
    reason: str = Field(min_length=5, max_length=500)
