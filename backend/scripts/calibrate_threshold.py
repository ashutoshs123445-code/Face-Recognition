"""
Threshold Calibration Utility for Face Recognition System 2.0
Evaluates FAR, FRR, Precision, Recall, F1, and Latency across candidate thresholds
on a genuine vs. impostor embedding pair validation dataset.
"""
import argparse
import json
import time
import numpy as np


def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    return float(np.dot(a, b) / denom) if denom > 0 else 0.0


def evaluate_thresholds(pairs_json_path: str) -> None:
    with open(pairs_json_path, "r", encoding="utf-8") as f:
        pairs = json.load(f)

    t0 = time.perf_counter()
    scored = []
    for item in pairs:
        sim = cosine_sim(
            np.asarray(item["emb_a"], dtype=np.float32),
            np.asarray(item["emb_b"], dtype=np.float32),
        )
        scored.append((sim, bool(item["same_person"])))
    latency_ms = ((time.perf_counter() - t0) * 1000) / max(1, len(pairs))

    print(f"Evaluated {len(pairs)} pairs (avg {latency_ms:.4f} ms/pair)")
    print("Threshold | FAR     | FRR     | Precision | Recall  | F1")
    for thresh in np.arange(0.25, 0.75, 0.05):
        tp = sum(1 for sim, same in scored if sim >= thresh and same)
        fp = sum(1 for sim, same in scored if sim >= thresh and not same)
        fn = sum(1 for sim, same in scored if sim < thresh and same)
        tn = sum(1 for sim, same in scored if sim < thresh and not same)

        far = fp / max(1, fp + tn)
        frr = fn / max(1, tp + fn)
        prec = tp / max(1, tp + fp)
        rec = tp / max(1, tp + fn)
        f1 = (2 * prec * rec) / max(1e-9, prec + rec)
        print(f"{thresh:9.2f} | {far:7.4f} | {frr:7.4f} | {prec:9.4f} | {rec:7.4f} | {f1:6.4f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--pairs", required=True, help="Path to validation pairs JSON")
    args = parser.parse_args()
    evaluate_thresholds(args.pairs)
