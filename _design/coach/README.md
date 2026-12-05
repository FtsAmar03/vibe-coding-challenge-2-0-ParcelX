# Coach UI Designs (`_design/coach/`)

Place Google Stitch exports for the **Coach Dashboard** and **Trial Squad Management** views in this folder.

## Expected Design Screens & States

- **Trial Squad Configuration:** Sport selector and trial date selector.
- **Eligible Players List:** Ready players filtered by sport and date availability, with average match score column and secondary alphabetical sorting.
- **Automatic Top-Five Selection:** Selected squad list (up to 5 players).
- **Squad Status Indicators:**
  - Complete squad (`5/5 Players Selected`)
  - Short squad (`Squad Short – 4/5 Players Selected` or fewer)
  - Empty squad (`No Ready Players Available – 0/5`)
- **Pre-Lock Management:** Manual add/remove player actions while in `Draft` status.
- **Squad Locking:** `Lock Squad` action and read-only `Locked` state indicator.
