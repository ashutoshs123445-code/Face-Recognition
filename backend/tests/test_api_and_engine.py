import numpy as np
from fastapi.testclient import TestClient

from app.main import app
from app.services.attendance_service import record_idempotent_attendance
from app.services.face_engine import evaluate_image_quality, match_arcface_embedding

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_protected_routes_require_auth():
    resp = client.post("/api/v1/auth/verify-role")
    assert resp.status_code == 401


def test_multi_face_rejected_in_quality_gate():
    dummy_img = np.full((240, 240, 3), 128, dtype=np.uint8)
    metrics = evaluate_image_quality(dummy_img, [(10, 10, 80, 80), (120, 20, 200, 100)])
    assert metrics.passed is False
    assert metrics.face_count == 2


def test_low_lighting_rejected_in_quality_gate():
    dark_img = np.full((240, 240, 3), 10, dtype=np.uint8)
    metrics = evaluate_image_quality(dark_img, [(20, 20, 180, 180)])
    assert metrics.passed is False
    assert any("Low illumination" in issue for issue in metrics.issues)


def test_arcface_matching_and_ambiguity_rejection():
    emb_a = np.zeros(512, dtype=np.float32)
    emb_a[0] = 1.0
    emb_b = np.zeros(512, dtype=np.float32)
    emb_b[0] = 0.99
    emb_b[1] = 0.14

    enrolled = [
        {"uid": "user-a", "name": "Alice", "embeddings": [emb_a.tolist()]},
        {"uid": "user-b", "name": "Bob", "embeddings": [emb_b.tolist()]},
    ]
    # Clear match when only Alice is close
    rec, sim, _margin, reason = match_arcface_embedding(emb_a, [enrolled[0]])
    assert rec is not None and rec["uid"] == "user-a"
    assert reason == "verified"

    # Ambiguous match when Alice and Bob are within ambiguity_margin
    rec2, _sim2, _margin2, reason2 = match_arcface_embedding(emb_a, enrolled, margin_min=0.05)
    assert rec2 is None
    assert reason2 == "ambiguous"


def test_attendance_idempotency():
    already1, rec1 = record_idempotent_attendance("p1", "Alice", "morning", "2026-12-26", "check_in")
    already2, rec2 = record_idempotent_attendance("p1", "Alice", "morning", "2026-12-26", "check_in")
    assert already1 is False
    assert already2 is True
    assert rec1["idempotency_key"] == rec2["idempotency_key"]
