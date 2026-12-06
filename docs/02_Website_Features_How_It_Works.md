# EvaRisk Website Features & How Every Screen Works

> **Frontend Stack:** React 19.3, React Router DOM 7.18, Vite 8.4, Tailwind CSS 4.3, Lucide Icons, `i18next`, `qrcode` ([`package.json`](../frontend/package.json)).  
> **UI Theme & Accessibility:** CSS custom properties (`--brand: #DC2626`, `--success: #0F766E`, `--danger: #B91C1C`, `--accent: #5B21B6`) defined in [`index.css`](../frontend/src/index.css) and [`semanticTokens.js`](../frontend/src/lib/semanticTokens.js) with WCAG 2.1 AA contrast ($\ge 4.5:1$), non-color state icons (`✓`, `⚠`, `★`), and 2px focus rings.

---

## 1. Global Navigation, Auth & Account Features

| Route | Component | Who Can Access | What It Does |
| :--- | :--- | :--- | :--- |
| `/` | [`Home.jsx`](../frontend/src/pages/Home.jsx) | Public | Landing page showcasing live backend API health status (`GET /api/health`), 3 feature cards (*Rule-based core*, *Reality checks*, *Real customer proof*), and a demo validation preview. |
| `/guide` | [`Guide.jsx`](../frontend/src/pages/Guide.jsx) | Public | Interactive platform user guide explaining all 8 validation steps, scoring weights, and terminology. |
| `/register`, `/login`, `/forgot-password` | [`Register.jsx`](../frontend/src/pages/Register.jsx), [`Login.jsx`](../frontend/src/pages/Login.jsx), [`ForgotPassword.jsx`](../frontend/src/pages/ForgotPassword.jsx) | Public | Account signup (`bcrypt` hashed password), 7-day JWT login (`POST /api/auth/login`), and token-based password reset flow. |
| `/ideas` | [`Dashboard.jsx`](../frontend/src/pages/Dashboard.jsx) | Signed-in Founder | Lists all saved ventures with current step badge, latest Step 2 Potential Score (`score_change` delta), and Step 8 Success Rate; supports **Create**, **Duplicate** (`POST /duplicate`), and **Delete**. |
| `/compare` | [`Compare.jsx`](../frontend/src/pages/Compare.jsx) | Signed-in Founder | Side-by-side comparison of any two saved ventures across 6 scored areas (`margin`, `demand`, `competition`, `affordability`, `proof`, `evidence`) via `GET /api/compare?a=...&b=...`. |
| `/settings` | [`Settings.jsx`](../frontend/src/pages/Settings.jsx) | Signed-in User | Update profile name/language, verify email via token, change password, download complete GDPR JSON archive (`GET /api/auth/export`), or permanently delete account (`DELETE /api/auth/account`). |
| `/admin` | [`Admin.jsx`](../frontend/src/pages/Admin.jsx) | Admin Role Only | Inspect live platform counts (`users`, `ideas`, `assessments`, `public_responses`), manage versioned scoring rule weights (`GET/PUT /api/admin/rules`), moderate survey responses, and audit AI token/INR costs (`GET /api/admin/ai-costs`). |

---

## 2. The 8-Step Idea Validation Workflow

Every venture progresses through an interactive stepper (`StepBar.jsx`) bound to `/ideas/:id/*`. Progress (`current_step`) and draft data persist cleanly across sessions.

### Step 1 — Your Idea ([`Idea.jsx`](../frontend/src/pages/Idea.jsx))
- **Structured Option Chips:** Accessible buttons (`aria-pressed`) for *Business Type* (e.g., Food and grocery, App or software), *Revenue Model*, *Customer Reach*, *Experience*, *Team*, *Money you can put in*, *Hours per week*, and *Where are you now?*. Selected chips switch to solid `--brand` (`#DC2626`) with white text and a `✓` icon.
- **Required Details & Idea Clarity Panels:** Real-time sticky sidebar showing `Required details X of 5` in Deep Teal (`--success`) once core inputs (`title`, `who_for`, `problem`, `city`, `revenue_model`) are filled, plus clarity checks and example business hints.
- **Auto-Saved Drafts & Attachments:** Saves WIP JSON snapshots (`PUT /api/ideas/{id}/draft`) and lets founders upload up to 10 pitch/reference files up to 5 MB each (`.jpg`, `.png`, `.webp`, `.pdf`, `.txt`, `.doc`, `.docx` via `POST /api/ideas/{id}/files`).
- **Contextual Input Placeholders:** Concrete examples across description, rough price, and city fields help non-technical founders avoid vague entries.

### Step 2 — Potential ([`Potential.jsx`](../frontend/src/pages/Potential.jsx))
- **Weighted 5-Factor Scoring Panel:** Evaluates *Profit Margin* (`30%`), *Demand* (`15%`), *Competition* (`15%`), *Affordability* (`20%`), and *Proof So Far* (`20%`) on a 0–100 scale with Score Band (`Impossible` -> `Max success`) and Confidence level.
- **Reality Flags:** Automatically triggers penalty warnings (`-8` pts each, max `-30`) if price $\le$ cost, conversion expectations exceed `60%`, or capital falls below lean-digital/physical domain baselines.
- **AI Input Range Helper (`Suggest ranges with AI`):** Calls `POST /api/ideas/{id}/assess` / `ai-ranges` to populate city-calibrated `min / suggested / max` sliders for price, unit cost, budget, monthly customers, and buy share—strictly advisory (never directly overrides deterministic rules).
- **Market Price Discovery (`Find AI prices`):** Calls `POST /api/ideas/{id}/ai-market-prices` (plus URL benchmark lookup via `/price-lookup`) to display 5–6 Local and Online competitor benchmarks with typical market prices.

### Step 3 — Competitors ([`Competitors.jsx`](../frontend/src/pages/Competitors.jsx))
- **Flexible Button Bar & Rival Editor:** Supports adding up to 5 competitors (`competitors` table), comparing your own min/max price and qualitative offer metrics (*Freshness*, *Delivery speed*, *Local sourcing*) via `POST /api/ideas/{id}/compare`.
- **SSRF-Safe Live Web Price Scraper:** Paste any public competitor URL and click read (`POST /api/ideas/{id}/competitors/read`); backend validates DNS/IP safety, obeys `robots.txt`, and extracts up to 8 INR price figures found on the page (`PRICE_RE`).
- **AI Competitor Discovery & Feature Analysis:** `POST /competitors/ai-discover` populates rival cards with URLs, pricing, serving area, and feature bullets; `/competitors/ai-criteria` adapts qualitative scoring criteria to the venture's industry.

### Step 4 — Stand Out ([`Standout.jsx`](../frontend/src/pages/Standout.jsx))
- **System Library + Custom Feature Builder:** Displays curated differentiator cards ordered so weak areas from Step 3 (*Loss* or *Equal*) surface first. Includes teal `Hard to copy` badges, `Effort` indicators, one-time/monthly INR cost inputs, and `"I can prove this"` verification checkboxes (unproven claims add zero points).
- **Proposed Features Cascade:** Chosen and custom features marked with violet **`★ Stand out`** badges automatically hand off their setup costs and monthly recurring costs into Step 5 Pricing & Startup Costs.
- **ML & AI Judge (`Judge estimates`):** Triggers `POST /api/ideas/{id}/standout/ai-judge`, executing the **16-Axis Semantic Concept + Bigram TF-IDF ML engine** (`ml_novelty_score`, per-item competitor similarity %) alongside optional Gemini critique (`ai_verdict`, `realism_score`, suggested realistic costs).
- **Safe Item Deletion:** Removing non-empty items uses `ConfirmRemoveButton` (`Confirm` / `Cancel`) to prevent accidental loss.

### Step 5 — Improve & Price ([`Pricing.jsx`](../frontend/src/pages/Pricing.jsx))
- **8 Pricing Models:** Supports selecting `tiers`, `products`, `license`, `projects`, `services`, `usage`, `rental`, or `commission` with AI preset setup (`POST /api/ideas/{id}/pricing/ai-suggest`) and `clamp_response` safety guardrails.
- **Start-Up CapEx Sync:** Tracks upfront items (`Equipment`, `Packaging`, `Website`, `First stock`, `Marketing`) plus synchronized `★ Stand out` one-time costs.
- **KPI Cards, 5-Scenario Sensitivity & Monte Carlo Card:**
  - Displays Break-even units, First profit month, Payback month, and Money needed.
  - Shows a 5-row **Cash runway sensitivity** comparison (*Best case*, *Realistic*, *50% lower growth*, *20% higher fixed cost*, *Worst case* with `⚠` badge).
  - Displays **Monte Carlo cash-flow risk (1,000 runs)** with deep teal Healthy badges, Watch badges, Downside/Median/Upside Month-24 net cash spread (`P10`/`P50`/`P90`), and P90 safe buffer action button (`Set ₹... to stay afloat`).
- **Month-by-Month 36-Month Cash Timeline:** Displays Unit volume, Monthly Profit, and Cumulative Net Position cleanly color-coded (`--success` teal `+` gains vs. `--danger` red `-` losses).

### Step 6 — Operating Expenses ([`Expenses.jsx`](../frontend/src/pages/Expenses.jsx))
- **Categorized Monthly Overhead:** Groups monthly recurring burn across `rent`, `team`, `server`, and `other` (`operating_expenses` table), including explicit staff role/skill requirements.
- **AI Burn Estimator:** Generates localized Indian startup overhead suggestions tailored to the selected pricing model (`POST /api/ideas/{id}/expenses/ai-suggest`). Fixed costs flow automatically into Step 5 & Step 8 lean-burn runway math.

### Step 7 — Customer Tests ([`Tests.jsx`](../frontend/src/pages/Tests.jsx) & Public [`PublicTest.jsx`](../frontend/src/pages/PublicTest.jsx))
- **Survey Builder & AI Question Studio:** Create shareable buyer/seller customer validation campaigns with target response limits, closing dates, optional screening rules (`screen_out`), `allow_other`, and positive-intent option tagging. Includes full-set AI generation (`/tests/ai-questions`), single-question swap (`/tests/ai-regenerate-question`), and starter templates.
- **Mobile-First Public Form (`/t/:token`) + QR Code:** Generates a live QR code (via `qrcode`) and clean standalone survey page with anonymous consent notice, friend/stranger tagging (`is_friend`), submission timing (`duration_seconds`), spam quarantine toggle (`PATCH /responses/{id}/spam`), and CSV export (`GET /tests/export.csv`).
- **Evidence Analytics & AI Open-Text Themes:** Live results panel computes weighted channel score (`interviews`, `survey`, `waitlist`, `price_test`), **Bayesian Beta(2,3) friend-de-biased rate & 95% confidence interval**, and 5 recurring feedback themes (`/tests/ai-summarize`).

### Step 8 — Summary & Grounded AI Report ([`Summary.jsx`](../frontend/src/pages/Summary.jsx), [`Sources.jsx`](../frontend/src/pages/Sources.jsx), [`PublicAiReport.jsx`](../frontend/src/pages/PublicAiReport.jsx))
- **Two-Tab Integrated View:**
  1. **AI Validation Report (5–15 Pages):** Selects **Report Depth** (`Brief` 5 ch, `Standard` 10 ch, `Detailed` 14 ch with Monte Carlo, validation gate matrix, and plain-English AI/ML guide) and **Model Tier** (`Gemini Flash` / `Gemini Pro`). Displays a clean live synthesis progress card with completed teal `✓` chapter chips, active red pill, gray pending chips, and per-chapter `⚠ Retry` actions on error. Supports version history dropdown, section regeneration, Headless Chrome **Full PDF Export** (`GET /reports/{id}/pdf`), and public sharing (`/r/:token`).
  2. **Quick Deterministic Summary:** Shows headline Success Rate (`%`), Start-up Cost, Cash Needed, Payback Month, **AI & ML Algorithm Results** cards (*Monte Carlo Risk*, *Semantic Feature ML*, *Bayesian Proof & Themes*), Strengths/Weaknesses/Actions lists, public share link (`/s/:token`), and deterministic PDF export (`GET /summary.pdf`).
- **Audit Trail (`/ideas/:id/sources`):** Transparently lists every scraped URL, manual benchmark, and scoring rule version cited in the summary.
