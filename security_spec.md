# WardGuard Security Specification (Payload-First TDD)

## 1. Data Invariants
1. All writes require verified Google authentication (`request.auth != null && request.auth.token.email_verified == true`).
2. Personal email PII is strictly isolated in `/usersPrivate/{uid}` and readable only by the owning user or bootstrapped admin (`krijutom3@gmail.com` with `email_verified == true`).
3. Every subcollection under `/wards/{wardId}/` enforces the **Master Gate**: the requesting UID must exist as an active member in `/wards/{wardId}/members/{request.auth.uid}` (or be an admin).
4. `auditEvents` and `incidentReviews` are strictly append-only (`allow update, delete: if false`).
5. Accepted handovers (`status == 'accepted'`) and closed alerts (`status == 'closed'`) are terminally locked from further mutation.
6. Every `create` enforces `createdAt == request.time`, `ownerId == request.auth.uid`, and exact `hasAll`/`hasOnly` keys.
7. Every `update` invokes `isValid[Entity](incoming())` first, preserves `ownerId` and `createdAt`, sets `updatedAt == request.time`, and restricts mutated keys with `affectedKeys().hasOnly(...)`.
8. Document IDs are validated with `^[a-zA-Z0-9_\-]+$` and bounded to 128 characters.

## 2. The Dirty Dozen Rejected Payloads
1. Unauthenticated read on `/wards/ward-4b/patients`.
2. Verified user who is NOT a member of `ward-4b` listing `/wards/ward-4b/patients`.
3. Non-owner reading `/usersPrivate/other-uid`.
4. Spoofed admin email where `request.auth.token.email_verified == false`.
5. Shadow field injection on patient create (`isAdmin: true`).
6. Updating an `accepted` handover's `recommendation` field.
7. Updating a `closed` alert's `actionTaken` field.
8. Modifying or deleting an `auditEvents` document.
9. Injecting a client-supplied `createdAt` timestamp not equal to `request.time`.
10. Setting `ownerId` to another clinician's UID on create.
11. Injecting a 1.5KB junk string as a `patientId` path parameter.
12. Value poisoning: updating `news2Score` to a string or exceeding 20, or adding >20 entries to `timelineHighlights`.
