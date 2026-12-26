# Face Recognition System 2.0

A production-oriented AI biometric attendance and identity verification platform designed for colleges, universities, offices, and training institutions.

## Architectural Overview

1. **Frontend (React 19 + TypeScript + Tailwind CSS v4)**
   - Deep navy biometric theme with Dark & Light mode support (`@custom-variant dark`).
   - 12 complete interfaces: Login, Registration (with informed biometric consent), Executive Dashboard, Guided 3-Angle Face Enrollment, Live Recognition Scanner + Attendance Confirmation, Attendance Management (Date-wise, Monthly, Absentee, Manual/Corrections), User Directory, Personal Biometric Profile, Analytics & Reporting (CSV + PDF via `jsPDF`), Settings, Security & RBAC Monitoring, and Immutable Audit Logs.
   - Preserves full compatibility with existing Firebase Authentication (Email/Password, Google Sign-In, Phone OTP) and existing Firestore collections (`users`, `admins`, `people`, `recognitionHistory`).

2. **Browser Biometric Engine (`src/services/faceEngine.ts`)**
   - Multi-face rejection via `detectAllFaces` (rejects any frame where `faceCount !== 1`).
   - Real-time canvas Quality Gates: Brightness (`45–220` luminance), Contrast, Laplacian sharpness/blur estimation, framing ratio, head roll/yaw pose estimation, and Eye Aspect Ratio (`EAR`).
   - Calibrated multi-sample matching (`0.7 * minDistance + 0.3 * meanDistance`) with ambiguity margin rejection so closely scored identities are never guessed.
   - Randomized Challenge-Response Liveness (`turn_left` / `turn_right` + `blink` + micro-motion variance).

3. **Live Preview API Server (`server.ts` — Node.js / Express)**
   - Runs on port `3000` with Vite middleware in development and static `dist/` serving in production.
   - Cryptographically verifies Firebase RS256 ID tokens against Google public X.509 certificates.
   - Enforces Role-Based Access Control (`super_admin`, `admin`, `operator`, `user`), sliding-window rate limiting, HMAC-signed liveness tokens, server-side attendance idempotency (`sessionId:personUid:dateKey:action`), and CSV formula-injection sanitization.

4. **Production AI Backend (`backend/` — Python FastAPI + OpenCV + InsightFace ArcFace)**
   - Modular FastAPI service ready for Cloud Run or Render deployment (`backend/Dockerfile`).
   - OpenCV Laplacian blur & illumination gates, FFT high-frequency passive PAD heuristic, InsightFace ArcFace (`buffalo_l`) 512-d cosine matching, Firebase Admin SDK verification, and `backend/scripts/calibrate_threshold.py` for computing FAR, FRR, Precision, Recall, F1, and latency on genuine vs. impostor datasets.

## Liveness & Anti-Spoofing Disclosure

Browser-only challenge-response liveness (head pose + EAR blink + micro-motion variance) deters casual printed photo attacks, **but does not provide hardware-grade Presentation Attack Detection (PAD)** against high-resolution screen replays or video injection. For high-assurance environments, deploy the `backend/` FastAPI service with a dedicated passive anti-spoofing model (e.g., MiniFASNet / Silent-Face-Anti-Spoofing) and configure its URL under **Settings → External FastAPI Backend URL**.

## Firebase & Database Collections

- `users/{uid}` — Account metadata, role, status, biometric consent timestamp.
- `admins/{uid}` — Role assignments (`super_admin`, `admin`, `operator`).
- `people/{personId}` — Enrolled facial descriptors (`sample1`, `sample2`, `sample3`), quality scores, consent flag.
- `attendance/{sessionId}_{personUid}_{dateKey}` — Idempotent session attendance records (`present`, `late`, `absent`, `excused`, `checked_out`).
- `recognitionHistory/{docId}` — Preserved legacy log stream.
- `recognition_logs/{docId}` — Full recognition & rejection telemetry (unknown, ambiguous, multi-face, liveness).
- `attendance_sessions/{sessionId}` — Configurable check-in/late/end windows.
- `audit_logs/{docId}` — Immutable security & admin audit trail.
- `system_settings/global` — Calibrated thresholds, quality gates, and retention policy.

Deploy the hardened security rules and composite indexes to your Firebase project (`face-recognition-f6d6f`):
```bash
firebase deploy --only firestore:rules,firestore:indexes
```

## Local Development & Verification

```bash
npm install
npm run dev      # Starts Express + Vite on http://0.0.0.0:3000
npm run lint     # TypeScript type-check (tsc --noEmit)
npm test         # Runs Vitest biometric & API security tests
npm run build    # Production frontend bundle -> dist/
```

## Python FastAPI Deployment (Cloud Run / Render)

1. Deploy `backend/` as a container service using `backend/Dockerfile`:
   ```bash
   cd backend
   gcloud run deploy frs-api --source . --region asia-southeast1 --allow-unauthenticated
   ```
2. Set environment variables (`FIREBASE_PROJECT_ID`, `ADMIN_UIDS`, `SUPER_ADMIN_EMAILS`, `BIOMETRIC_HMAC_SECRET`, `ALLOWED_ORIGINS`).
3. Host the static frontend (`npm run build` -> `dist/`) on GitHub Pages or Firebase Hosting and point `VITE_API_BASE_URL` (or **Settings → External FastAPI Backend URL**) to the Cloud Run URL.
4. Run Python unit tests & threshold calibration:
   ```bash
   cd backend
   pytest
   python scripts/calibrate_threshold.py --pairs path/to/validation_pairs.json
   ```
