# 🏆 Apex Academy — Sports Academy Management System

A full-stack sports academy management platform built with **React + Parcel** (`client/`) and **Express + MongoDB/Mongoose** (`server/`), supporting Phase 1 (Authentication, Attendance, Match Sheets, Ready Engine) and Phase 2 (**Trial Squad Selection System**).

---

## 1. Project Architecture

```text
vibe-coding-challenge-2-0-ParcelX/
├── .gitignore
├── README.md
├── MISSING_BACKEND_APIS.md
├── _design/                 # Google Stitch UI design references
├── client/                  # React 19 + Parcel 2 frontend application
│   ├── index.html
│   ├── main.js
│   ├── style.css
│   ├── package.json
│   ├── vercel.json
│   ├── .env.example
│   └── src/
└── server/                  # Express 5 + Mongoose 9 backend API
    ├── package.json
    ├── vercel.json
    ├── .env.example
    ├── src/
    │   ├── config/db.js     # Serverless-safe cached MongoDB connection
    │   ├── controllers/
    │   ├── middleware/
    │   ├── models/
    │   ├── routes/
    │   ├── utils/
    │   └── server.js        # Express app export + local listener
    └── tests/
```

---

## 2. Core Features (Phase 1 & Phase 2)

- **Role-Based Access Control:** `coach`, `scout`, and `player` roles via JWT authentication.
- **Attendance & Match Sheets:** Open/mark/close sessions; absent players on a match day are automatically refused from the match scoring sheet.
- **Ready Eligibility Engine:** `>= 75%` closed-session attendance AND `>= 2` matches played (match scores never override Ready status).
- **Phase 2 Trial Squad Selection System (`/api/squads`):**
  - Auto-ranks eligible Ready players by sport-specific average match score (unscored ranked last, alphabetical tie-breaker) and selects top 5.
  - Supports Short (`1–4/5`) and Empty (`0/5`) squad status, pre-lock manual adjustments, one-player-per-date atomic enforcement across sports, and permanent backend-enforced locking.
  - Read-only Scout visibility (Ready players only) and strictly private Player `Selected (In)` / `Not Selected (Out)` results.

---

## 3. Environment Variables

Never commit `.env` files. Copy each `.env.example` to `.env` for local development.

### Client (`client/.env`)

| Variable | Local Development | Production (Vercel) |
|---|---|---|
| `API_URL` | `http://localhost:5000/api` | `https://<your-server-domain>/api` |

> Never place `MONGODB_URI`, `JWT_SECRET`, or private credentials in `client/.env`.

### Server (`server/.env`)

| Variable | Local Development | Production (Vercel) |
|---|---|---|
| `PORT` | `5000` | Managed by Vercel |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/apex-academy` | Your production MongoDB Atlas URI (`MONGO_URI` also supported) |
| `JWT_SECRET` | Local random secret | Strong production secret |
| `CLIENT_URL` | `http://localhost:1234` | `https://<your-client-domain>` (comma-separated if multiple) |
| `NODE_ENV` | `development` | `production` |

---

## 4. Local Development Setup

### A. Start the Backend (`server/`)
```bash
cd server
cp .env.example .env
# Edit server/.env with your local or Atlas MONGODB_URI and JWT_SECRET
npm install
npm run dev
```
- Runs on `http://localhost:5000` (health check: `GET http://localhost:5000/api/health`).

### B. Start the Frontend (`client/`)
```bash
cd client
cp .env.example .env
# Ensure API_URL=http://localhost:5000/api
npm install
npm run dev
```
- Parcel dev server runs on `http://localhost:1234`.

---

## 5. Build & Testing Commands

### Frontend Production Build
```bash
cd client
npm install
npm run build
```
Outputs bundled static assets into `client/dist/`.

### Backend Integration Tests
Run against an isolated test database (`TEST_MONGO_URI` prevents touching your `server/.env` database):
```bash
cd server
npm install
TEST_MONGO_URI="mongodb://127.0.0.1:27017/apex_test" npm test
```

---

## 6. Independent Vercel Deployment

Deploy `client/` and `server/` as **two separate Vercel projects** from the same Git repository.

### Project 1: Backend (`server/`)
1. Import repository in Vercel → set **Root Directory** to `server`.
2. **Framework Preset:** `Other`.
3. Routing is handled by [server/vercel.json](server/vercel.json) (`src/server.js` via `@vercel/node`).
4. Add **Environment Variables**:
   - `MONGODB_URI` = your production MongoDB Atlas connection string
   - `JWT_SECRET` = your production JWT secret
   - `CLIENT_URL` = `https://<your-frontend-domain>` (add after deploying frontend if needed, then redeploy)
   - `NODE_ENV` = `production`
5. Deploy and verify `GET https://<your-server-domain>/api/health` returns `200 OK` with `"status": "ok"`.

### Project 2: Frontend (`client/`)
1. Import repository in Vercel → set **Root Directory** to `client`.
2. **Framework Preset:** `Other`.
3. **Build Command:** `npm run build`
4. **Output Directory:** `dist` (SPA rewrites configured in [client/vercel.json](client/vercel.json)).
5. Add **Environment Variable**:
   - `API_URL` = `https://<your-server-domain>/api`
6. Deploy, then ensure `CLIENT_URL` on the Backend Vercel project matches the deployed frontend origin (without a trailing slash, or comma-separated for preview/custom domains) and redeploy the backend if updated.

---

## 7. Troubleshooting Common Deployment Errors

- **CORS blocked in production (`403 CORS origin not allowed`):**
  - Ensure `CLIENT_URL` in the Backend Vercel project matches the exact frontend origin (`https://your-app.vercel.app`). Avoid wildcard `*`. Multiple origins can be comma-separated (`https://prod.example.com,https://staging.example.com`).
- **Frontend login/requests fail with `Unexpected non-JSON response from API`:**
  - `API_URL` was missing or misconfigured during the Parcel build, causing requests to hit the frontend SPA rewrite (`index.html`). Set `API_URL=https://<your-server-domain>/api` in Frontend Vercel Environment Variables and trigger a rebuild.
- **`500 Database connection failed` on `/api/players` or `/api/squads`:**
  - Verify `MONGODB_URI` (or `MONGO_URI`) is set in Backend Vercel Environment Variables and MongoDB Atlas Network Access allows connections (`0.0.0.0/0` for Vercel serverless IPs).
- **`JWT_SECRET is not configured` on login:**
  - Ensure `JWT_SECRET` is set in Backend Vercel Environment Variables for the active environment (Production / Preview).
