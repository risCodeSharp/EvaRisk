# End-to-End Walkthrough Example: From Raw Idea to Grounded AI Dossier

This walkthrough traces a realistic Indian venture—**"Millet Lunch Box Pune"** (a local healthy weekly meal subscription)—step by step across all eight screens of EvaRisk, showing **user inputs**, **HTTP API requests**, **database writes**, and **exact computed outputs** verified against our production Python engines.

---

## Step 1 — Idea Intake (`/ideas/15/idea`)

1. **What the user enters in UI:**
   - **Title:** `Millet Lunch Box Pune`
   - **Option Chips (`aria-pressed="true"`, brand red with `✓`):** Business Type = `Food and grocery`, Revenue Model = `Weekly subscription`, Reach = `One city or town`, Money = `50,000 to 5 lakh`, Hours = `Full time`, Stage = `Talked to customers`
   - **Narrative Fields:** Who = `Working professionals in Pune`, Problem = `Oily restaurant tiffins with inconsistent nutrition`, City = `Pune`, State = `Maharashtra`, Rough Price = `₹250`
2. **How the website saves it:**
   - While typing, background auto-save calls `PUT /api/ideas/15/draft` storing a snapshot in `drafts`.
   - Clicking **Save & Next** calls `PUT /api/ideas/15`, updating the `ideas` row and checking `is_lean_digital_idea()` -> `False` (`Food and grocery` uses physical venture capital calibration: `₹1,00,000` base + `₹60/customer`).

---

## Step 2 — Potential Assessment (`/ideas/15/potential`)

1. **Optional AI Slider Calibration (`Suggest ranges with AI`):**
   - Calls `POST /api/ideas/15/ai-ranges`. Gemini suggests realistic `min / suggested / max` INR bounds (`_sanitize_range` clamps step increments and prevents `max <= min`).
   - Clicking **Find AI prices** (`POST /api/ideas/15/ai-market-prices`) lists 5–6 Local + Online Pune tiffin benchmarks.
2. **Founder sets sliders & submits (`POST /api/ideas/15/assess`):**
   - Inputs: `price = 250`, `cost_per_unit = 140`, `budget = 180000`, `customers_per_month = 350`, `buy_share = 20%`, `competition = "few"`, `proof = "talked"`.
   - **Database Writes:** Inserts row in `assessments` (`rule_version`), 5 dimension rows in `assessment_dimensions`, and clears/updates `reality_flags`.
   - **Exact Computed Output (`scoring.py`):**
     - `margin` (`30%` wt): `88.0/100`
     - `demand` (`15%` wt): `80.0/100`
     - `competition` (`15%` wt): `75/100`
     - `affordability` (`20%` wt): `90/100`
     - `proof` (`20%` wt): `55/100`
     - **Total Potential Score:** **`79 / 100`** (**Band:** `Strong`, **Confidence:** `High`, **Reality Penalty:** `0`)

---

## Step 3 — Competitor Analysis (`/ideas/15/competitors`)

1. **How rivals are captured:**
   - Founder scrapes a public competitor URL (`POST /api/ideas/15/competitors/read` -> `competitor_reader.py` validates DNS/IP against SSRF, checks `robots.txt`, and extracts up to 8 INR values) or clicks AI Discover (`POST /api/ideas/15/competitors/ai-discover`).
   - Saved in `competitors` + founder's baseline in `offers`:
     - **QuickBox Kitchen:** `₹280`, Freshness `2/3`, Delivery `3/3`, Local `False`, Features: `["30 minute doorstep delivery", "Weekly subscription menu", "FSSAI certified kitchen"]`
     - **City Tiffin:** `₹210`, Freshness `2/3`, Delivery `2/3`, Local `True`, Features: `["Budget lunch combo", "Local neighborhood kitchen"]`
     - **Founder's Offer (`offers`):** `₹250`, Freshness `3/3` (Harvested today), Delivery `2/3` (Fixed slot), Local `True`
2. **Exact Computed Output (`POST /api/ideas/15/compare` -> `compare.py`):**
   - **Market Median / Typical Price:** `₹245.0`
   - **Scoreboard (`2 of 4 wins — Even match`):** Freshness (`win`), Local sourcing (`win`), Price (`equal`), Delivery (`loss`).

---

## Step 4 — Stand Out & Hybrid Semantic ML Judge (`/ideas/15/standout`)

Because Step 3 flagged **Delivery** as a `loss`, `order_suggestions()` promotes convenience/delivery ideas to the top of the library catalog (`improvement_ideas`).

1. **Founder Plan (`PUT /api/ideas/15/standout/plan`):**
   - Selects **`Harvest-to-door promise`** (`4 pts`, `₹5,000` one-time, `₹0/mo`, *Hard to copy*, ticks `"I can prove this"` -> `proven = True`)
   - Selects **`Apartment society partnerships`** (`4 pts`, `₹0` cost, *Hard to copy*)
   - Adds custom feature (**`★ Stand out`**): **`Instant 25-min dispatch`** (`₹5,000` one-time, `₹1,500/mo`)
   - **Rule-Based Result (`standout.py`):** `points_counted = 8`, Projected Score rises **`79 -> 83`**, Uniqueness = **`71/95`**, Total Standout Cost = **`₹10,000` one-time + `₹1,500/mo`** (within `₹30,000` / `₹5,000` budget caps).
2. **Hybrid ML & AI Judge (`POST /api/ideas/15/standout/ai-judge`):**
   - **`ml_standout.py` catches the synonym!** Comparing 3 proposed differentiators against the 5 competitor features from Step 3:

| Proposed Feature | Matched Competitor | Concept Axis Matched | Hybrid ML Similarity | Verdict & Copy Risk |
| :--- | :--- | :--- | :---: | :--- |
| `"Instant 25-min dispatch"` | `QuickBox Kitchen` | `Fast delivery` | **44%** | `Partial overlap` (`Moderate`) |
| `"Direct farmer millet supply chain"` | `City Tiffin` | `Freshness & quality`, `Hyperlocal` | **19%** | `Unique differentiator` (`Hard to copy`) |
| `"Reusable zero-plastic glass tiffins"` | `QuickBox Kitchen` | `Retention & plans` | **5%** | `Unique differentiator` (`Hard to copy`) |

   - **Aggregate Portfolio ML Novelty:** **`77%`** distinctness in `Hybrid 16-dim Semantic Concept + Subword TF-IDF` mode.

---

## Step 5 & Step 6 — Pricing, Operating Burn & Monte Carlo Simulation (`/ideas/15/pricing`, `/expenses`)

1. **Cross-Step Expense Cascade:**
   - `_step3b_handoff()` carries Step 4 one-time items into `startup_costs` (joining base `Equipment`, `Packaging`, `Website`, `First stock`, `Marketing` totaling `₹1,30,000` CapEx).
   - Step 6 saves categorized `operating_expenses` (`rent`, `team`, `server`, `other`) and updates `PricingPlan.fixed_monthly_cost = ₹40,000`.
2. **Deterministic Unit Economics (`calculate_pricing` in `pricing.py`):**
   - Selling price `₹250`, direct unit cost `₹140` -> **Profit per unit = `₹110`**
   - **Break-even volume:** `ceil(40,000 / 110)` = **`364 units/month`**
   - With `45` new monthly customers added per month (`units_m = 45 * m`):
     - **First profit month:** **`Month 9`**
     - **Deterministic payback month:** **`Month 19`**
     - **Deterministic cash needed before profit:** **`₹2,71,800`**
3. **5-Scenario Sensitivity Stress Table (`calculate_sensitivity`):**

| Scenario | Growth / Fixed Assumption | Break-Even Units | First Profit | Payback Month | Cash Needed |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Best case** | `+25% growth, -10% fixed` | `328` | `M6` | `M14` | `₹2,17,187.50` |
| **Realistic (yours)** | Current plan | `364` | `M9` | `M19` | `₹2,71,800.00` |
| **50% lower growth** | Customer growth halved | `364` | `M17` | `M35` | `₹4,33,400.00` |
| **20% higher fixed cost** | Overhead `+20%` | `437` | `M10` | `M21` | `₹3,39,250.00` |
| **Worst case** (`⚠`) | `-50% growth & +20% fixed` | `437` | `M20` | `> 36 months` | `₹5,71,750.00` |

4. **1,000-Trial Monte Carlo Cash-Flow Simulation (`run_monte_carlo_simulation` with `seed=42`):**
   - **12-Month Profit Probability:** **`88.5%`** (teal `Healthy`)
   - **24-Month / 36-Month Payback Probabilities:** **`82.8%`** (`24m`) / **`97.7%`** (`36m`)
   - **Budget Overrun Risk (`> 1.25x` planned cash):** **`17.0%`** -> Label: **`Low financial risk`**
   - **Month-24 Net Cash Spread:** Downside `P10 = -₹1,49,741.02` | Median `P50 = +₹3,72,678.64` | Upside `P90 = +₹9,04,010.81`
   - **Recommended P90 Safe Cash Buffer:** **`₹3,68,082.30`** (Founder can click one secondary button on UI to reserve this safety buffer!)

---

## Step 7 — Live Customer Tests & Bayesian Proof (`/ideas/15/tests` & `/t/:token`)

1. **Data Collected (`tests`, `test_responses`, `test_answers`):**
   - Founder runs `12` customer interviews (`9` positive -> `passed = True`) and shares `/t/:token` QR survey capturing **`40` non-spam responses** (`24` selected *"Would pay ₹250"*, including `4` tagged `is_friend = True` of whom `2` said yes).
2. **Evidence & Bayesian Output (`evidence.py`):**
   - **Weighted Channel Proof Score:** **`100 / 100`** (`Strong proof`, raising validation sub-score `+27` points from `55 -> 82`).
   - **Bayesian Beta(2,3) Friend-De-Biased Estimate (`0.35` friend weight):**
     - Raw yes rate: `60.0%` (`24/40`)
     - Effective de-biased sample size: `n_eff = 37.4` (`(40 - 4) + 0.35 * 4`)
     - **Posterior Conversion Mean:** **`58.3%`** (**95% Credible Interval:** **`43.6% – 72.9%`**, Certainty: **`Statistically solid`**)
   - **Open-Text Clustering (`cluster_open_text_responses`):** Groups comments neatly under `Price & Value` (*Positive*), `Delivery & Speed` (*Neutral*), and `Trust & Quality` (*Positive*).

---

## Step 8 — Summary, ML Persistence & Grounded AI Report (`/ideas/15/summary`)

1. **Quick Deterministic Summary (`GET /api/ideas/15/summary`):**
   - Computes combined headline score (`success.py`):
     $$\text{Success Rate} = \min\Big(95,\; \text{round}(0.60 \times 79 + 0.40 \times 100)\Big) = \mathbf{87\%} \quad (\text{Medium Confidence})$$
   - Serializes Monte Carlo (`88.5%` / `₹3,68,082.30`), Semantic ML (`77%`), Bayesian Proof (`58.3%`), and Text Clusters into `final_summaries.ml_insights_json`.
   - Exposes public summary URL `/s/:token` and deterministic PDF (`GET /api/ideas/15/summary.pdf`).
2. **Grounded Multi-Chapter AI Report (`POST /api/ideas/15/reports/generate`):**
   - Founder selects **`Detailed`** (`14 chapters · 12–16 body pages`) and **`Gemini Flash`**.
   - `prepare_report_fact_pack()` locks all verified rupee values above behind SHA-256 `data_hash`.
   - 5 sequential Gemini JSON calls draft Chapters 1–14 (with live UI progress chips turning green/teal `✓` per chapter).
   - `report_validator.py` confirms every quoted INR amount, percentage, customer quote, and verdict (`Go` / `Conditional Go` / `Pivot`) matches the Fact-Pack—guaranteeing a hallucination-free **Full PDF Dossier** download (`GET /api/ideas/15/reports/{report_id}/pdf`) and investor share page (`/r/:token`).
