# EvaRisk System Architecture

> **Architecture Pattern:** Decoupled 3-tier web architecture uniting a token-themed React 19 SPA (`47` frontend source files), a modular FastAPI REST & async background synthesis server (`60` backend app files across `14` routers and `16` pure service modules), and a normalized 26-table relational store (`SQLite` / `PostgreSQL`).

---

## 1. High-Level Layered Component Architecture

```mermaid
flowchart TB
    subgraph Client["Presentation Tier — React 19 SPA (Vite 8.4 + Tailwind CSS v4)"]
        UI[8-Step Wizard Pages + Compare + Admin + Guide]
        PUB[Public Mobile Portals: /t/:token Survey, /s/:token & /r/:token Reports]
        TOK[Semantic Design Tokens index.css & semanticTokens.js]
    end

    subgraph API["Application Tier — FastAPI 0.165 (Uvicorn ASGI)"]
        MW[CORS Regex Middleware + SlowAPI Rate Limiter + Error Handler]
        RTR[14 FastAPI Routers — 81 REST Endpoints]
        AUTH[JWT HS256 & Bcrypt Security Layer]
        BG[Background Report Worker Threads]
    end

    subgraph Core["Analytical & AI Services Tier (16 Python Modules)"]
        DET[Deterministic Engines: scoring.py, compare.py, standout.py, pricing.py, success.py]
        ML[ML / Risk Kernels: ml_standout.py TF-IDF/Semantic, Monte Carlo 1k, Bayesian Beta-Binomial]
        FP[Grounded AI Orchestrator: fact_pack.py, gemini_ranges.py, ai_report.py]
        VAL[Anti-Hallucination Gate & Chrome PDF Exporter: report_validator.py, report_pdf.py]
    end

    subgraph Data["Data & External Integrations Tier"]
        DB[(SQLite Local / PostgreSQL Production — 26 Tables)]
        DISK[(Local/Mounted Upload Storage — /uploads + Cached PDFs)]
        EXT1[Google Gemini LLM & Embedding APIs]
        EXT2[Public Competitor Web Pages via SSRF-Guarded HTTP]
        CHR[Headless Google Chrome PDF Engine]
    end

    UI -->|JWT Bearer REST JSON| MW
    PUB -->|Public Tokenized REST| MW
    MW --> AUTH --> RTR
    RTR --> DET & ML & FP
    RTR --> BG --> FP --> VAL
    DET & ML & VAL --> DB
    RTR --> DISK
    FP -->|Structured JSON Prompts| EXT1
    RTR -->|competitor_reader.py| EXT2
    VAL -->|Print-to-PDF| CHR
```

---

## 2. Repository Structure & Separation of Concerns

| Directory | Files / Scale | Architectural Responsibility |
| :--- | :--- | :--- |
| [`backend/app/routers/`](../backend/app/routers) | 14 router modules (`81` `@router` endpoints) | HTTP request parsing, JWT ownership checks (`own_idea`), rate limiting, and serialization. Contains zero raw business math. |
| [`backend/app/services/`](../backend/app/services) | 16 Python modules | Pure functional mathematical engines (`scoring.py`, `pricing.py`, `evidence.py`, `ml_standout.py`, `standout.py`, `compare.py`, `success.py`), Gemini AI orchestrators, SSRF web reader, Fact-Pack builder, validator, and PDF renderer. |
| [`backend/app/models/`](../backend/app/models) | 10 ORM modules (`26` tables) | SQLAlchemy 2.1 declarative entities supporting SQLite and PostgreSQL parity. |
| [`backend/app/schemas/`](../backend/app/schemas) | Pydantic v2 models | Strict runtime request/response validation and serialization contracts. |
| [`backend/alembic/`](../backend/alembic) | 16 versioned migrations | Schema evolution pipeline (`b84097a2fa82` -> `e5f6a7b8c9d0`). |
| [`backend/tests/`](../backend/tests) | 18 test files (`3,219` LOC) | Unit, API, SSRF, ML, Monte Carlo, Bayesian proof, Fact-Pack, and anti-hallucination regression suites. |
| [`frontend/src/`](../frontend/src) | 47 `.js`/`.jsx`/`.css` files | React 19 UI routes (`App.jsx`), CSS custom design tokens (`index.css`, `semanticTokens.js`), shared API client (`api.js`), and reusable components (`StepBar`, `AiReportDashboard`, `ConfirmRemoveButton`). |

---

## 3. Complete FastAPI Endpoint Catalog (14 Routers / 81 Endpoints)

| Router Module | Base Prefix | Endpoint Count | Core Capabilities |
| :--- | :--- | :---: | :--- |
| `auth.py` | `/api/auth` | 11 | Register, login, profile `/me`, settings, change/forgot/reset password, email verify, GDPR JSON export, cascade account deletion |
| `ideas.py` | `/api/ideas` | 11 | Venture CRUD, list with score deltas, duplicate, draft autosave, multi-file upload/download/delete (`5 MB` cap, max `10` files) |
| `assess.py` | `/api/ideas` | 4 | Compute/save Step 2 5-dim assessment, read latest & history, Gemini advisory ranges (`/ai-ranges`) |
| `prices.py` | `/api/ideas` | 2 | Market benchmark URL lookup (`/price-lookup`), Gemini Local & Online benchmark discovery (`/ai-market-prices`) |
| `competitors.py` | `/api/ideas` | 7 | Save/read rivals, evaluate qualitative comparison, SSRF-safe page read (`/competitors/read`), AI discovery/features/criteria |
| `standout.py` | `/api/ideas` | 5 | Read curated differentiator library, save/read Step 4 plan, AI feature suggestions, Hybrid ML + AI judge (`/standout/ai-judge`) |
| `pricing.py` | `/api/ideas` | 3 | Read/save 8-model pricing & CapEx timeline + 1,000-run Monte Carlo (`/pricing`), AI pricing setup (`/pricing/ai-suggest`) |
| `expenses.py` | `/api/ideas` | 3 | Read/save categorized OpEx burn synced back into Step 5, AI burn estimator (`/expenses/ai-suggest`) |
| `tests.py` | `/api/ideas` | 12 | Customer survey builder, AI question generator/swapper, open-text clustering, close/duplicate/skip, spam flag, CSV export |
| `public.py` | `/api/public/tests` | 2 | Anonymous mobile survey fetch and response submission (`share_token` / `seller_token`) |
| `summary.py` | explicit `/api/*` | 4 | Build Step 8 combined summary + `ml_insights_json`, deterministic PDF export, sources audit list, public `/api/public/summary/{token}` |
| `reports.py` | explicit `/api/*` | 12 | Async multi-call Gemini dossier job generation, polling `/status`, section/report regenerate, Chrome PDF stream, share token CRUD, public report/PDF endpoints |
| `compare.py` | `/api` | 1 | Side-by-side 6-area comparative analytics (`GET /api/compare?a=...&b=...`) |
| `admin.py` | `/api/admin` | 4 | Versioned scoring rule reads/updates, response moderation, daily AI cost telemetry (`ai-costs`) |

---

## 4. Async Grounded Report Pipeline & Cross-Step Data Flow

### 4.1 Cross-Step Dependency Graph
Inputs cascade forward automatically instead of sitting in disconnected screens:
- **Step 1 -> Step 2 & Prompts:** Business type and revenue model select lean-digital vs. physical capital curves (`scoring.py`), while full venture context grounds every Gemini prompt (`_idea_context_lines`).
- **Step 3 -> Step 4:** Dimensions marked `loss` or `equal` reorder the curated differentiator catalog (`order_suggestions`), while rival `features_json` supplies the NLP corpus for `ml_standout.py`.
- **Step 4 -> Step 5 -> Step 6:** `_step3b_handoff()` pushes `PlanItem.one_time_cost` (`source="Stand out"`) into `startup_costs` and adds `PlanItem.monthly_cost` into `PricingPlan.fixed_monthly_cost`. Saving Step 6 `operating_expenses` updates Step 5's `fixed_monthly_cost` directly.
- **Step 5 + Step 7 -> Step 8:** Both quick summaries and AI reports pull live deterministic math, Monte Carlo variance, semantic ML distinctness, Bayesian proof bounds, and sanitized survey quotes.

### 4.2 Asynchronous Grounded Report Sequence
1. Founder clicks **Generate AI Report** (`Brief 5 ch` / `Standard 10 ch` / `Detailed 14 ch`; `Flash` / `Pro`).
2. `reports.py` computes `prepare_report_fact_pack(idea, db)` and `data_hash` (SHA-256), validates daily per-user AI cost caps (`MAX_AI_DAILY_COST_INR=500.0`), creates an `AiReport` row (`status="processing"`), spawns a daemon worker thread, and returns immediately so the UI polls `GET /status` cleanly.
3. Worker executes chunked Gemini JSON calls (`3` calls for Brief, `5` for Standard/Detailed), tracking exact `input_tokens`, `output_tokens`, `thinking_tokens`, `estimated_cost_usd`, and `estimated_cost_inr`.
4. Each section runs through `report_validator.validate_generated_section()` (checking allowed numeric sets, quote substring verification, verdict consistency, and cliché suppression). Any invalid section receives one targeted retry (`CRITICAL_FIX_REQUIRED`) before deterministic fallback if still non-compliant.
5. Clicking **Download Full PDF** invokes `render_ai_report_pdf()` using Headless Chrome on an embedded-SVG HTML layout (dimension bars, 5-scenario sensitivity bars, Monte Carlo risk callouts) and caches `pdf_path` on disk.

---

## 5. Security, Resilience & Deployment Stack

- **Authentication & Privacy:** `bcrypt` salted hashes, HS256 JWT (`7-day` expiry), `SlowAPI` throttling, regex PII scrubbing (`_EMAIL_RE`, `_PHONE_RE`) before Fact-Pack creation, and strict owner verification (`own_idea`).
- **SSRF Defense ([`competitor_reader.py`](../backend/app/services/competitor_reader.py)):** Resolves DNS hostnames via `socket.getaddrinfo()`, rejects private, loopback, link-local, reserved, multicast, and unspecified IPs (including on HTTP redirects up to `MAX_REDIRECTS=3`), verifies `robots.txt`, caps payload bytes at `1.5 MB`, and enforces `TIMEOUT=8s`.
- **Cloud Deployment Target:** Static SPA built with Vite (`dist/`) deployed to Cloudflare Workers/Pages (`CORS_ORIGIN_REGEX: https://.*\.(pages|workers)\.dev`) backed by FastAPI + Uvicorn + PostgreSQL + Chromium PDF worker.
