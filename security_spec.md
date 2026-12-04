# Security Specification — Firestore Line Targets & Realtime MP Sync

## 1. Data Invariants
1. `line_targets/{lineId}` may ONLY exist for the 8 canonical production line document IDs (`ACCESSORIES`, `CAT`, `CRIMPING`, `CUTTING`, `JOINTING`, `MVVS`, `SMV`, `WIRE_COLLECT`).
2. Every `line_targets` document MUST include `line`, `main`, `matrix`, `updatedAt`, and `version`, with no unallowlisted shadow fields.
3. `line` MUST match the canonical line name corresponding to `{lineId}` and is immutable after creation.
4. `app_sync/master_mp` MUST only accept keys `signalId` (string 3..80), `reason` (string 1..160), `updatedBy` (string 1..80), `version` (number >= 1), and `updatedAt` (`request.time`).
5. `app_sync/unassigned_alerts` MUST only accept keys `alerts` (map with `.size() <= 200`), `updatedBy` (string 1..80), `version` (number >= 1), and `updatedAt` (`request.time`).
6. `updatedAt` MUST equal `request.time` (server timestamp) on both `create` and `update` across all writable collections.
7. All maps (`main`, `matrix`, `alerts`) are strictly bounded in size to prevent oversized writes / Denial of Wallet.
8. Collection-wide `list` queries and `delete` operations on `line_targets` and `app_sync` are explicitly denied (`allow list: if false; allow delete: if false;`).
9. `/test/connection` supports single-document `get` only for startup connectivity validation.

## 2. "Dirty Dozen" Rejection Payloads
1. Invalid `lineId` (e.g. `UNKNOWN_LINE` or 1.5KB junk string) -> `PERMISSION_DENIED`.
2. Shadow/ghost field injection (`{ ..., isAdmin: true }`) on `line_targets` or `app_sync` -> `PERMISSION_DENIED`.
3. Spoofed `line` mismatch (`lineId = 'CUTTING'`, `line = 'SMV'`) -> `PERMISSION_DENIED`.
4. Mutating `line` field during `update` on `line_targets` -> `PERMISSION_DENIED`.
5. Client-forged `updatedAt` timestamp (`new Date('2020-01-01')` instead of `serverTimestamp()`) -> `PERMISSION_DENIED`.
6. Wrong type for `main`, `matrix`, or `alerts` (array/string instead of map) -> `PERMISSION_DENIED`.
7. Oversized `alerts` map (> 200 entries) on `app_sync/unassigned_alerts` -> `PERMISSION_DENIED`.
8. Oversized `updatedBy` (> 80 chars), `signalId` (> 80 chars), or `reason` (> 160 chars) -> `PERMISSION_DENIED`.
9. Invalid `version` (`0`, negative, or string) -> `PERMISSION_DENIED`.
10. Arbitrary document ID under `/app_sync/{otherId}` (not `master_mp` or `unassigned_alerts`) -> `PERMISSION_DENIED`.
11. Collection-wide `list` query on `/line_targets` or `/app_sync` -> `PERMISSION_DENIED`.
12. `delete` attempt on `/line_targets/CUTTING` or `/app_sync/master_mp` -> `PERMISSION_DENIED`.
