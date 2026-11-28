# Security Specification — Summativ Yoxla (Phase 0 TDD)

## 1. Data Invariants
1. A teacher profile (`TeacherPublicProfile` and `TeacherPrivateInfo`) can only be created, read, or updated by the authenticated, email-verified user whose `request.auth.uid` matches `{userId}` and the document's `uid` field.
2. PII (`email`) is strictly isolated in `/users/{userId}/private/info` and never placed in `/users/{userId}/public/profile`.
3. `createdAt` and `uid` are immutable after document creation.
4. All timestamps (`createdAt`, `lastLoginAt`, `updatedAt`) must equal `request.time` (server timestamps).
5. Unknown/shadow fields (e.g., `role`, `isAdmin`, `isVerified`) are rejected via strict `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)` allowlists.
6. All unmapped collections and operations default to deny (`allow read, write: if false;`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` on `/users/u1/public/profile`.
2. Unauthenticated `create` on `/users/u1/public/profile`.
3. Authenticated user `u2` reading `/users/u1/private/info` (cross-user PII read).
4. Authenticated user `u1` with `email_verified: false` creating `/users/u1/private/info` (email spoofing).
5. Authenticated user `u1` creating `/users/u1/public/profile` with `uid: "u2"` (identity spoofing).
6. Authenticated user `u1` creating `/users/u1/public/profile` with shadow field `isAdmin: true` (shadow field injection).
7. Authenticated user `u1` creating `/users/u1/public/profile` with `displayName` > 120 chars (resource poisoning).
8. Authenticated user `u1` creating `/users/invalid$id/public/profile` (path ID poisoning).
9. Authenticated user `u1` creating `/users/u1/public/profile` with client-forged `createdAt` (`!= request.time`).
10. Authenticated user `u1` updating `/users/u1/public/profile` to mutate `createdAt` or `uid` (immutability violation).
11. Authenticated user `u1` updating `/users/u1/private/info` with `email` > 254 chars or non-string type (value poisoning).
12. Authenticated user `u1` listing `/users/u1/private` or writing to `/unlisted/doc` (catch-all deny).
