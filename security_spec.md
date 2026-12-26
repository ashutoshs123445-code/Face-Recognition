# Security Specification & Red-Team Threat Model

## 1. Core Data Invariants
1. **Default Deny**: Unauthenticated or unverified requests are rejected at the root catch-all.
2. **Identity Integrity**: Users can only create or update their own `/users/{uid}` document with `role == 'user'` and `status == 'active'`; privilege escalation fields (`role`, `status`) cannot be modified by standard users.
3. **Biometric Privacy**: `/people/{personId}` (containing facial descriptors and PII) is never readable by unrelated standard users; only the profile owner or authorized operators/admins can read it, and creation requires `consentGranted == true`.
4. **Immutable Audit Trail**: `/audit_logs/{logId}` enforces `actorUid == request.auth.uid`, `timestamp == request.time`, and strictly forbids `update` and `delete`.
5. **Strict Schema & Bounds**: Every string validates `.size()`, every document enforces `keys().hasAll(...)` / `keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update, and document IDs validate `isValidId()`.

## 2. Dirty Dozen Payloads (Verified Denied)
1. Self-assigning `role: "super_admin"` during `/users/{uid}` create -> **DENIED**
2. Updating `role: "admin"` on own `/users/{uid}` document -> **DENIED**
3. Creating `/users/{uid}` with unverified email (`email_verified: false`) -> **DENIED**
4. Reading another user's `/people/{otherId}` biometric descriptors as a standard user -> **DENIED**
5. Enrolling `/people/{uid}` with `consentGranted: false` -> **DENIED**
6. Injecting shadow field `isVerified: true` into `/users/{uid}` or `/people/{uid}` -> **DENIED**
7. Poisoning a document ID with >128 chars or invalid characters (`/users/../../evil`) -> **DENIED**
8. Modifying or deleting an existing `/audit_logs/{logId}` entry -> **DENIED**
9. Spoofing `actorUid` of another user when writing `/audit_logs/{logId}` -> **DENIED**
10. Writing client-forged `timestamp` instead of `request.time` -> **DENIED**
11. Recording `/attendance/{id}` or `/recognition_logs/{id}` as a standard user (`role: 'user'`) -> **DENIED**
12. Modifying `/system_settings/global` or `/admins/{uid}` without admin/super_admin privilege -> **DENIED**
