# Missing Backend APIs — Phase 2 Trial Squad Selection System

During Phase 2 frontend implementation, inspection of `backend/src/server.js` and `backend/src/routes/` confirmed that the Trial Squad endpoints specified in `PRD.md` Section 8 are **not yet implemented** in the backend.

The frontend has been integrated against the real `/api/squads` routes via `src/api.js` and handles `404` / missing-endpoint responses gracefully without faking API responses or replacing backend validation with hardcoded data.

## Missing Endpoints & Expected Contracts

### 1. `POST /api/squads` (Coach only)
Create a trial squad for a sport and normalized date, automatically ranking eligible Ready players by sport-specific average match score and selecting up to 5 players.

- **Request Body:**
  ```json
  {
    "sport": "Cricket",
    "trialDate": "2026-12-12"
  }
  ```
- **Expected Success Response (`201 Created`):**
  ```json
  {
    "_id": "675...",
    "sport": "Cricket",
    "trialDate": "2026-12-12",
    "status": "Draft",
    "isShort": false,
    "selectedPlayers": [
      {
        "playerId": "674...",
        "name": "Aarav Sharma",
        "sport": "Cricket",
        "rank": 1,
        "averageScore": 92.4,
        "ready": true
      }
    ],
    "lockedAt": null,
    "createdAt": "2026-12-05T06:00:00.000Z",
    "updatedAt": "2026-12-05T06:00:00.000Z"
  }
  ```
- **Validation Errors (`400` / `409`):**
  - Duplicate squad for same sport + normalized date.
  - Player already assigned to another squad on the same date.

---

### 2. `GET /api/squads` (Coach, Scout)
List trial squads visible to the authenticated role. Supports optional `?sport=` and `?trialDate=` query parameters.

- **Expected Success Response (`200 OK`):** Array of squad objects (or `{ squads: [...] }`).
- **Role Rules:**
  - **Coach:** Sees Draft and Locked squads.
  - **Scout:** Sees squad rosters with **only Ready players** (`ready: true`); read-only.
  - **Player:** Should receive `403 Forbidden` (players must only use `/api/squads/my-result`).

---

### 3. `GET /api/squads/:id` (Coach, Scout)
Fetch a single trial squad by ID according to role permissions.

- **Expected Success Response (`200 OK`):** Single squad object matching the structure above.

---

### 4. `PUT /api/squads/:id/players` (Coach only, Draft squads only)
Update squad membership before locking.

- **Request Body:**
  ```json
  {
    "selectedPlayers": ["playerId1", "playerId2"]
  }
  ```
- **Backend Validation Required:**
  - Reject if squad is `Locked` (`400` / `409`).
  - Reject if more than 5 players (`400`).
  - Reject if any player is not `Ready` (`attendance >= 75%` and `matches >= 2`) (`400`).
  - Reject if any player belongs to a different sport (`400`).
  - Reject if any player is already assigned to another squad on the same `trialDate` (`409`).
- **Expected Success Response (`200 OK`):** Updated squad object.

---

### 5. `PATCH /api/squads/:id/lock` (Coach only)
Permanently lock a trial squad. Repeated lock requests must not alter the squad.

- **Request Body:** None required.
- **Expected Success Response (`200 OK`):** Updated squad object with `status: "Locked"` and `lockedAt` timestamp.

---

### 6. `GET /api/squads/my-result` (Player only)
Return **only** the authenticated player's own trial squad selection status and sport-specific average match score. Never expose other players' names, scores, or results.

- **Expected Success Response (`200 OK`):** Single result object or `{ results: [...] }`:
  ```json
  {
    "results": [
      {
        "squadId": "675...",
        "sport": "Cricket",
        "trialDate": "2026-12-12",
        "selected": true,
        "result": "Selected (In)",
        "averageScore": 92.4,
        "squadStatus": "Locked"
      }
    ]
  }
  ```
