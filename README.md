# EvaRisk — Startup Idea Validation & AI Business Dossier

EvaRisk is a full-stack startup validation platform built for founders to stress-test business ideas across an 8-step workflow and generate verifiable, audit-ready **5–16+ page AI Business Validation Reports** (web dashboard, A4 PDF export, and read-only share links).

---

## Key Features

- **8-Step Guided Validation Workflow**
  1. **Step 1 — Idea Profile:** Target customer, problem, business category, revenue model, location, founder experience, team, budget band, and weekly hours.
  2. **Step 2 — Potential Score:** Deterministic 5-dimension weighted scoring (`Margin`, `Demand`, `Competition`, `Affordability`, `Proof`), reality-check flags, and versioned scoring rules.
  3. **Step 3 — Competitors & Offer:** Side-by-side comparison against up to 5 competitors, pricing benchmarks, and offer parity checks.
  4. **Step 4 — Stand Out Plan:** Seeded differentiation library and custom differentiators with one-time/monthly cost & uniqueness scoring.
  5. **Step 5 — Pricing & Sensitivity:** 8 pricing model templates, unit economics, break-even volume, 36-month cash & payback timeline, and 5 sensitivity scenarios.
  6. **Step 6 — Operating Expenses:** Itemized monthly rent, team payroll, servers/APIs, and other recurring burn with Lean Burn comparison.
  7. **Step 7 — Real-World Customer Tests:** Public shareable validation forms (`/t/:token`), spam & screen-out filtering, friend vs. stranger bias detection, anonymized verbatim quotes, and manual interview/trial/pilot logs.
  8. **Step 8 — Summary & AI Validation Report:** Deterministic feasibility summary plus a structured 10-chapter AI Business Validation Dossier.

- **Verified AI Business Validation Report System**
  - **Deterministic Fact Pack (`fact_pack.py`):** Assigns unique `F_*` IDs to every saved input and derived cross-check (funding gap, Lean Burn runway, 10-seat pre-sale reality check, reconciled demand math, deterministic risks, and `S1–S6` source trail).
  - **Strict Anti-Hallucination Validator (`report_validator.py`):** Verifies numbers, verbatim quotes, verdict consistency, commercial terminology, role attribution, and risk triggers with targeted retries and deterministic fallbacks.
  - **3 Report Depths:** **Brief** (~5 body pages), **Standard** (~8–10 body pages), and **Detailed** (adds 36-point cash curve chart, 36-month milestones, `-20%` to `+20%` price sensitivity, funding-gap levers, Step 7 pass-mark 90-day gates, conditional competitor/survey audits, and validated 1-line AI table takeaways).
  - **Cached A4 PDF & Read-Only Share Links:** Headless Chromium HTML-to-PDF rendering with inline SVG charts, full `[1..N]` traceability appendix, and `/r/:token` investor share links (scrubbing PII & API telemetry).

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS, React Router, Lucide Icons (`frontend/`)
- **Backend:** FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, SlowAPI (`backend/`)
- **Database:** SQLite (`dev.db`) for local development; PostgreSQL (`psycopg2-binary`) for production
- **AI & PDF:** Google Gemini REST API (`gemini-3.5-flash-lite`, `gemini-3.5-flash`), Headless Chromium/Edge PDF rendering (with pure-Python PDF fallback)

---

## Project Structure

```text
.
├── backend/
│   ├── alembic/              # Database migrations
│   ├── app/
│   │   ├── models/           # 23 SQLAlchemy tables (users, ideas, assessments, tests, ai_reports, etc.)
│   │   ├── routers/          # 14 FastAPI routers (/api/*)
│   │   ├── schemas/          # Pydantic request/response schemas
│   │   ├── services/         # Deterministic engines, Fact Pack, AI pipeline, Validator, PDF renderer
│   │   ├── config.py         # Environment settings
│   │   ├── database.py       # SQLAlchemy engine & session
│   │   └── main.py           # FastAPI app, CORS, rate limiter, router registration
│   ├── tests/                # Pytest test suite
│   ├── Dockerfile            # Production Docker image (Python 3.12 + Chromium)
│   └── requirements.txt
├── frontend/
│   ├── wrangler.jsonc        # Cloudflare Workers Static Assets & SPA routing
│   ├── src/
│   │   ├── components/       # Shared UI & AiReportDashboard
│   │   ├── data/             # Pricing model presets & static definitions
│   │   ├── lib/              # API client, pricing & evidence helpers
│   │   └── pages/            # Auth, 8-step wizard pages, Compare, Admin, Public routes
│   └── package.json
└── render.yaml               # Render Blueprint for backend deployment
```

---

## Local Development Setup

### 1. Backend (FastAPI)

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `backend/.env`:

```env
DATABASE_URL=sqlite:///./dev.db
SECRET_KEY=replace-with-a-random-secret
GEMINI_API_KEY=your-google-ai-studio-key
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Run migrations and start the API server:

```powershell
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Set `VITE_API_URL` in `frontend/.env` if your backend runs on a custom URL (defaults to `http://127.0.0.1:8000`).

---

## Testing & Verification

### Backend Tests
```powershell
cd backend
.\venv\Scripts\python.exe -m pytest -q
```

### Frontend Build & Lint
```powershell
cd frontend
npm run build
npm run lint
```

---

## Free Cloud Deployment (Neon + Render + Cloudflare Pages)

1. **Database (Neon):** Create a free PostgreSQL project on [Neon](https://neon.tech) and copy the `postgresql://...` connection URL.
2. **Backend (Render):** Connect this repo on [Render](https://dashboard.render.com) as a Blueprint using [`render.yaml`](render.yaml) (or Docker service pointing to [`backend/Dockerfile`](backend/Dockerfile)) and set `DATABASE_URL`, `GEMINI_API_KEY`, and `CORS_ORIGINS`.
3. **Frontend (Cloudflare Pages):** Connect this repo in Cloudflare Workers & Pages with root directory `frontend`, build command `npm run build`, output directory `dist`, and environment variable `VITE_API_URL=https://<your-render-service>.onrender.com`.
