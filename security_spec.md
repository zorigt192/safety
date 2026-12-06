# Firestore Security Specification

## 1. Data Invariants
1. `cache/latest` is the only writable document in `/cache/{cacheId}` and must contain strictly `{ stations, avgAqi, level, updatedAt }` where `updatedAt == request.time`.
2. `/readings/{readingId}` is append-only; each document must contain strictly `{ avgAqi, level, stationCount, at }` where `at == request.time`.
3. `avgAqi` must be a finite number in `[0, 1000]`, `stationCount` an integer in `[0, 500]`, and `level` a bounded string (`1..64` chars).
4. `stations` is bounded to at most 100 station objects; when non-empty, element 0 must match the station map shape (`uid`, `name`, `lat`, `lon`, `aqi`, `level`, `time`).
5. All other collections and document paths are denied by default (`match /{document=**} { allow read, write: if false; }`).

## 2. Adversarial Test Payloads
1. Shadow field on `cache/latest`: `{ stations: [], avgAqi: 50, level: "Сайн", updatedAt: request.time, admin: true }` -> DENIED (`hasOnly`).
2. Wrong doc ID in `/cache/other` -> DENIED (`cacheId == 'latest'`).
3. Client-forged timestamp in `cache/latest`: `updatedAt: Timestamp.fromDate(...)` -> DENIED (`updatedAt == request.time`).
4. Negative `avgAqi: -10` -> DENIED.
5. Oversized `level` string (`> 64` chars) -> DENIED.
6. Unbounded `stations` array (`> 100` items) -> DENIED.
7. Deleting `cache/latest` -> DENIED.
8. Updating a historical document in `/readings/{id}` -> DENIED (append-only).
9. Deleting a historical document in `/readings/{id}` -> DENIED.
10. Shadow field on `/readings/{id}` (`extra: 1`) -> DENIED (`hasOnly`).
11. Non-integer `stationCount: 4.5` -> DENIED (`is int`).
12. Poisoned document ID (`invalid/id` or `> 128` chars) -> DENIED (`isValidId`).
