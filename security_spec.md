# Soukak Security Specification (Phase 0)

## Data Invariants
1. User profiles (`/users/{userId}`) contain PII (`phone`) and are strictly readable and writable only by `userId == request.auth.uid` or verified admin (`ahmadbabbrahim@gmail.com`).
2. Users cannot self-assign a paid `activePackage` or modify `packageActivatedAt` during creation or profile update; initial `activePackage` must be `"مجانية"`.
3. Marketplace ads (`/ads/{adId}`) must have `ownerId == request.auth.uid` on create, `ownerId` and `createdAt` are immutable, and only the owner or verified admin can update or delete an ad.
4. Marketplace list queries on `/ads` must enforce `resource.data.isPublic == true || resource.data.ownerId == request.auth.uid || isAdmin()`.
5. Orders and support requests (`/orders/{orderId}`) must start with `status == "pending"`, cannot include `adminReply` on create, and can only be read by `resource.data.userId == request.auth.uid` or verified admin.
6. Only verified admin can update order `status` (`approved`, `rejected`, `replied`) and `adminReply`. Once an order reaches terminal state (`approved` or `rejected`), non-admin updates are strictly denied.
7. All document IDs (`userId`, `adId`, `orderId`) must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, length <= 128).
8. All timestamps (`createdAt`, `updatedAt`, `trialStartAt`) must match `request.time`.

## The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Ad Create**: `{ "ownerId": "other_uid", ... }` -> Denied (`ownerId != request.auth.uid`).
2. **Self-Upgrade Privilege Escalation**: User creates `/users/{uid}` with `{ "activePackage": "سنة - 2500 MRU", ... }` -> Denied (`activePackage != 'مجانية'`).
3. **Ghost Field / Shadow Update**: Updating `/ads/{adId}` with extra field `{ "verifiedBadge": true }` -> Denied (`hasOnly` check rejects extra keys).
4. **Admin Reply Spoofing**: Non-admin user creates `/orders/{id}` with `{ "status": "approved", "adminReply": "ok" }` -> Denied.
5. **PII Blanket Read**: Non-owner user attempts `get(/users/victimUid)` or `list(/users)` -> Denied.
6. **Order Scraping**: Non-admin user attempts `list(/orders)` without `userId == request.auth.uid` -> Denied.
7. **ID Poisoning**: Document ID of 500 characters or containing `/` or spaces -> Denied (`isValidId` fails).
8. **Payload Size / DoW Attack**: Ad `description` > 1500 chars or `mediaUrl` > 650000 chars -> Denied.
9. **Immutable Field Tampering**: Updating `/ads/{adId}` to change `ownerId` or `createdAt` -> Denied.
10. **Fake Server Timestamp**: Creating `/ads/{adId}` with backdated `createdAt` != `request.time` -> Denied.
11. **Invalid Phone Format**: Setting `sellerPhone: "1234"` (non-Mauritanian format) -> Denied (`^[234][0-9]{7}$` fails).
12. **Terminal State Mutation**: Non-admin updating `/orders/{id}` after `status == "approved"` -> Denied.
13. **Cross-App Ecosystem Isolation**: `/ecosystemConfig/companion` is owner-write-only (`isAdmin()`); `/ecosystemLinks/{userId}` is strictly isolated to `isOwner(userId)` or `isAdmin()`, validating safe `http://` / `https://` URLs and immutable `uid` / `linkedAt`.
14. **Location Privacy (`الوضع الخاص`)**: User/seller/ad city and wilaya UI displays and filters are disabled and stored as `'وضع خاص'` / `'موقع محمي'`.
