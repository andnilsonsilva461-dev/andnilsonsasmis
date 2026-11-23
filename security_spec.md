# CadenceZap Firestore Security Specification

## 1. Data Invariants
1. Every document in `users` is strictly owned by `request.auth.uid == userId`, and `uid` inside the payload must match `request.auth.uid`.
2. Every document in `instances`, `leads`, `campaigns`, and `messages` must carry `ownerId == request.auth.uid` on creation, and `ownerId` is immutable on update.
3. All write operations require a verified Google/Firebase user (`request.auth != null && request.auth.token.email_verified == true`).
4. Every string field has strict `.size()` bounds matching `firebase-blueprint.json` to prevent resource poisoning.
5. Every `create` and `update` enforces `request.time` on `createdAt` / `updatedAt` and preserves `createdAt` immutably.
6. Every `allow list` evaluates `resource.data.ownerId == request.auth.uid` (no blanket `isSignedIn()` list queries).
7. Updates use explicit action branches with `incoming().diff(existing()).affectedKeys().hasOnly(...)` and validate the full incoming document via `isValid[Entity](incoming())`.
8. Campaigns enforce existence of the referenced `instanceId` and verify the caller owns that instance via `get()`.
9. Messages enforce existence of the referenced `instanceId` and `leadId` and verify ownership via `get()`.
10. Document IDs are strictly validated via `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Lead Read**: `GET /leads/lead_1` with `auth: null`.
2. **Unverified Email Create**: `CREATE /leads/lead_1` with `auth.token.email_verified: false`.
3. **Identity Spoofing on Instance**: `CREATE /instances/inst_1` with `ownerId: "victim_uid"` while signed in as `"attacker_uid"`.
4. **Shadow Field Injection**: `CREATE /leads/lead_1` containing valid fields plus `"isAdmin": true`.
5. **OwnerId Mutation on Update**: `UPDATE /leads/lead_1` attempting to reassign `ownerId` to another user.
6. **Timestamp Forgery**: `CREATE /leads/lead_1` with client-backdated `createdAt`.
7. **Oversized Payload (Denial of Wallet)**: `CREATE /leads/lead_1` with a 10,000-character `notes` field.
8. **Malformed Document ID**: `CREATE /leads/invalid.id$123` violating `^[a-zA-Z0-9_\-]+$`.
9. **Blanket List Query**: `LIST /leads` without `where('ownerId', '==', auth.uid)`.
10. **Cross-Tenant Instance Hijack in Campaign**: `CREATE /campaigns/camp_1` referencing `instanceId` owned by another user.
11. **Terminal State Mutation on Message**: `UPDATE /messages/msg_1` when `status` is already `'delivered'` or `'received'`.
12. **PII Cross-User Read**: `GET /users/victim_uid` while signed in as `"attacker_uid"`.
