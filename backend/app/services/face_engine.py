import base64
from typing import List, Optional, Tuple
import numpy as np

from app.core.config import get_settings
from app.models.schemas import QualityMetrics

try:
    import cv2  # type: ignore
except ImportError:
    cv2 = None

_FACE_APP = None


def get_arcface_app():
    global _FACE_APP
    if _FACE_APP is None:
        from insightface.app import FaceAnalysis  # type: ignore

        _FACE_APP = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
        _FACE_APP.prepare(ctx_id=0, det_size=(640, 640))
    return _FACE_APP


def decode_base64_image(data_uri_or_b64: str) -> np.ndarray:
    if cv2 is None:
        raise RuntimeError("OpenCV (cv2) is not installed in this environment.")
    payload = data_uri_or_b64.split(",", 1)[-1]
    raw = base64.b64decode(payload)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Invalid or corrupted image payload.")
    return img


def compute_passive_pad_score(gray_crop: np.ndarray) -> float:
    """
    Lightweight frequency-domain texture score (FFT high-frequency energy ratio).
    Printed photos and low-DPI screen replays tend to show attenuated high-frequency
    skin micro-texture or periodic moire spikes. Should be paired with a dedicated
    MiniFASNet / Silent-Face-Anti-Spoofing ONNX model in high-security deployments.
    """
    if gray_crop.size == 0:
        return 0.0
    f = np.fft.fft2(gray_crop.astype(np.float32))
    fshift = np.fft.fftshift(f)
    mag = np.abs(fshift)
    h, w = gray_crop.shape
    cy, cx = h // 2, w // 2
    r = max(4, min(h, w) // 8)
    total_energy = float(np.sum(mag)) + 1e-6
    low_energy = float(np.sum(mag[cy - r : cy + r, cx - r : cx + r]))
    high_ratio = max(0.0, min(1.0, (total_energy - low_energy) / total_energy))
    return round(high_ratio, 4)


def evaluate_image_quality(img: np.ndarray, face_boxes: List[Tuple[int, int, int, int]]) -> QualityMetrics:
    cfg = get_settings()
    face_count = len(face_boxes)
    if face_count != 1:
        return QualityMetrics(
            face_count=face_count,
            single_face_ok=False,
            brightness=0.0,
            sharpness=0.0,
            passive_pad_score=0.0,
            passed=False,
            issues=[
                "No face detected." if face_count == 0 else f"Multiple faces ({face_count}) rejected."
            ],
        )

    x1, y1, x2, y2 = face_boxes[0]
    h, w = img.shape[:2]
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w, x2), min(h, y2)
    crop = img[y1:y2, x1:x2]
    if cv2 is None:
        gray = np.mean(crop, axis=2).astype(np.uint8)
        sharpness = float(np.var(np.diff(gray.astype(np.float32), axis=0)))
    else:
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    brightness = float(np.mean(gray)) if gray.size else 0.0
    pad_score = compute_passive_pad_score(gray)

    issues: List[str] = []
    if brightness < cfg.min_brightness:
        issues.append("Low illumination detected.")
    elif brightness > cfg.max_brightness:
        issues.append("Overexposed face region.")
    if sharpness < cfg.min_laplacian_sharpness:
        issues.append("Image too blurry.")
    if pad_score < 0.12:
        issues.append("Low skin texture frequency (possible replay/photo).")

    return QualityMetrics(
        face_count=1,
        single_face_ok=True,
        brightness=round(brightness, 2),
        sharpness=round(sharpness, 2),
        passive_pad_score=pad_score,
        passed=len(issues) == 0,
        issues=issues,
    )


def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom == 0.0:
        return 0.0
    return float(np.dot(a, b) / denom)


def match_arcface_embedding(
    probe: np.ndarray,
    enrolled_records: List[dict],
    threshold: Optional[float] = None,
    margin_min: Optional[float] = None,
) -> Tuple[Optional[dict], float, float, str]:
    cfg = get_settings()
    thresh = threshold if threshold is not None else cfg.arcface_cosine_threshold
    min_gap = margin_min if margin_min is not None else cfg.ambiguity_margin

    if not enrolled_records:
        return None, 0.0, 0.0, "no_enrolled_people"

    best_rec = None
    best_sim = -1.0
    second_sim = -1.0

    for rec in enrolled_records:
        if rec.get("active") is False:
            continue
        samples = rec.get("embeddings") or []
        if not samples:
            continue
        sims = [cosine_similarity(probe, np.asarray(s, dtype=np.float32)) for s in samples]
        agg_sim = 0.7 * max(sims) + 0.3 * float(np.mean(sims))
        if agg_sim > best_sim:
            second_sim = best_sim
            best_sim = agg_sim
            best_rec = rec
        elif agg_sim > second_sim:
            second_sim = agg_sim

    margin = best_sim - second_sim if second_sim > -1.0 else 1.0
    if best_rec is None or best_sim < thresh:
        return None, max(0.0, best_sim), margin, "below_threshold"
    if second_sim > -1.0 and margin <= min_gap:
        return None, best_sim, margin, "ambiguous"

    return best_rec, best_sim, margin, "verified"
