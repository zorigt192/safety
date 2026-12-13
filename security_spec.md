# Firestore Security Specification

## 1. Data Invariants
1. `cache/latest` is the only writable document in `/cache/{cacheId}` and must contain strictly `{ stations, avgAqi, level, updatedAt }` plus an optional validated `{ weather }` map (`tempC`, `feelsLikeC`, `highC`, `lowC`, `humid`, `windKmh`, `windDir`, `cond`, `uv`, `sunrise`, `sunset`, `theme`) where `updatedAt == request.time`.
2. `/readings/{readingId}` is append-only; each document must contain strictly `{ avgAqi, level, stationCount, at }` where `at == request.time`. Unauthenticated `list` queries are capped to `limit <= 1`; authenticated admins may run count/list queries.
3. `/ai_cache/latest` stores the latest grounded AI air quality explanation `{ aqi, level, explanation, model, updatedAt }` readable and writable only by verified admins with `updatedAt == request.time`.
4. `/ads/{adId}` stores partner advertisements `{ partner, title, imageUrl, link, levels, active, views, clicks, createdAt, updatedAt }`.
   - Creation is restricted to admins and must initialize `views == 0`, `clicks == 0`, `createdAt == request.time`, and `updatedAt == request.time`.
   - Admin updates may modify only `{ partner, title, imageUrl, link, levels, active, updatedAt }`; `views`, `clicks`, and `createdAt` are strictly immutable on admin edits.
   - Deletion of `/ads/{adId}` documents is strictly denied (`allow delete: if false;`); ads are deactivated via `active = false`.
   - `imageUrl` and `link` must be bounded `http://` or `https://` URLs (`<= 500` chars). `levels` must be a non-empty allowlisted array (`<= 6` items).
5. `/admins/{adminId}` allows signed-in users to check only their own admin document (`request.auth.uid == adminId`) and forbids all client writes.
6. All other paths are denied by default (`match /{document=**} { allow read, write: if false; }`).

## 2. Adversarial Test Payloads
1. Shadow field on `cache/latest`: `{ ..., admin: true }` -> DENIED (`hasOnly`).
2. Unauthenticated `list` on `/readings` with `limit(50)` -> DENIED (`limit <= 1` unless `isAdmin()`).
3. Unverified email spoof claiming admin (`email: "madmewmew92@gmail.com"`, `email_verified: false`) -> DENIED (`email_verified == true` required).
4. Creating an ad with forged metrics (`views: 5000, clicks: 400`) -> DENIED (`views == 0 && clicks == 0`).
5. Admin updating `views` or `clicks` manually on an existing ad -> DENIED (`incoming().views == existing().views && incoming().clicks == existing().clicks`).
6. Deleting an ad document in `/ads/{adId}` -> DENIED (`allow delete: if false`).
7. XSS payload in ad `link` or `imageUrl` (`"javascript:alert(1)"`) -> DENIED (`^https?://.+`).
8. Unbounded or arbitrary `levels` array (`["evil"]` or `> 6` items) -> DENIED (`hasOnly` allowlist + `size() <= 6`).
9. Client-forged `updatedAt` or `createdAt` timestamp on `/ads` or `/ai_cache/latest` -> DENIED (`== request.time`).
10. Non-admin reading inactive ad (`active: false`) -> DENIED (`isAdmin() || existing().active == true`).
11. Self-escalation write to `/admins/{uid}` -> DENIED (`allow write: if false`).
12. Poisoned document ID (`invalid/id` or `> 128` chars) -> DENIED (`isValidId`).
