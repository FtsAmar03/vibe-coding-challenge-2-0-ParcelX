# Phase 2 UI Designs (Google Stitch Exports)

## Purpose

This `_design/` directory stores exported Google Stitch UI designs and visual reference assets for **Phase 2: Trial Squad Selection System** of the **Apex Academy – Sports Academy Management System**.

It is kept at the root of the existing `vibe-coding-challenge-2-0-ParcelX` project (alongside `client/` and `server/`) as a dedicated reference location so design assets stay separate from application source code.

## Where to Place Google Stitch Exports

Place exported Google Stitch files (HTML/CSS exports, screenshots, design tokens, or asset bundles) into the corresponding subfolder based on user role or shared usage:

- `coach/` — Exports for the **Coach Dashboard** and **Trial Squad Management** workflows.
- `scout/` — Exports for the **Scout Dashboard** and **Trial Squads** (read-only) views.
- `player/` — Exports for the **Player Dashboard** and **My Trial Result** views.
- `shared-components/` — Common UI components, design references, typography, colors, and reusable design elements.

## Subfolder Overview

| Folder | Contents |
| --- | --- |
| [`coach/`](./coach/README.md) | Coach Trial Squad section: sport & date selectors, eligible Ready players list, average scores, auto-selected top 5, short-squad indicator (`Squad Short – 4/5 Players Selected`, `No Ready Players Available – 0/5`), manual add/remove controls, and Lock Squad / locked status states. |
| [`scout/`](./scout/README.md) | Scout Trial Squads section: read-only views showing sport, trial date, selected Ready players, average match scores, and complete/short squad status. |
| [`player/`](./player/README.md) | Player My Trial Result section: player-scoped view displaying trial date, sport, `Selected (In)` or `Not Selected (Out)` status, and the player's own average match score. |
| [`shared-components/`](./shared-components/README.md) | Shared layout primitives, status badges, tables, cards, typography, color palette, spacing tokens, and reusable UI states across roles. |

## How These Designs Will Be Used During Frontend Implementation

1. Once all Google Stitch exports are placed in the subfolders above, they will serve as the visual and structural blueprint for Phase 2 UI updates in the existing frontend (`client/src/` and `client/style.css`).
2. Components will be adapted into the existing React/Parcel frontend architecture while preserving Phase 1 functionality, authentication, and role-based access rules.
3. No production code or dependencies are modified inside `_design/`; implementation files belong exclusively in `client/` and `server/`.
