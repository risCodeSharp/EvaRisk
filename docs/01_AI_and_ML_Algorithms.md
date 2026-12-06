# AI & Machine Learning Algorithms in EvaRisk

> **Audience:** Developers, evaluators, and non-technical founders. Every section pairs the **exact implementation formula and code path** with a **plain-English explanation** of what the algorithm does and why it exists.

---

## Overview: Hybrid Intelligence Design Philosophy

EvaRisk separates **math and statistical risk modeling** (handled by deterministic, repeatable Python kernels) from **structured text generation** (handled by Google Gemini APIs with schema clamping and post-generation verification).

| Algorithm Category | Core Purpose | Primary Source File | Grounded / Deterministic? |
| :--- | :--- | :--- | :--- |
| 1. Hybrid Semantic + TF-IDF ML Judge | Detect hidden competitor feature overlap across synonyms | [`ml_standout.py`](../backend/app/services/ml_standout.py) | Yes (Optional live embeddings) |
| 2. Monte Carlo Cash-Flow Simulator | Quantify 36-month cash variance across 1,000 futures | [`pricing.py`](../backend/app/services/pricing.py) | Yes (Seeded `seed=42`) |
| 3. Bayesian Beta-Binomial Proof Scorer | De-bias friend-skewed survey polls with 95% confidence bounds | [`evidence.py`](../backend/app/services/evidence.py) | Yes (Exact Beta posterior) |
| 4. Open-Text Theme & Polarity Clusterer | Group respondent feedback into recurring themes + sentiment | [`evidence.py`](../backend/app/services/evidence.py) | Yes (Offline lexical axes) |
| 5. Deterministic Multi-Factor Scorers | Score Step 2 potential, Step 3 rivals, Step 4 boost, Step 8 success | [`scoring.py`](../backend/app/services/scoring.py), [`success.py`](../backend/app/services/success.py) | Yes (100% transparent rules) |
| 6. Structured Gemini AI Copilots (7 Helpers) | Generate step-specific market ranges, rivals, tiers, OpEx, surveys | [`gemini_ranges.py`](../backend/app/services/gemini_ranges.py), [`pricing_models.py`](../backend/app/services/pricing_models.py) | Server-clamped + fallbacks |
| 7. Grounded AI Dossier & Validator | Synthesize 5/10/14-chapter PDF reports with zero hallucinated INR | [`fact_pack.py`](../backend/app/services/fact_pack.py), [`ai_report.py`](../backend/app/services/ai_report.py), [`report_validator.py`](../backend/app/services/report_validator.py) | Strict numeric/quote gate |

---

## 1. Hybrid Dense Semantic Concept + Subword TF-IDF Cosine Similarity ML

**Where it runs:** Step 4 (*Stand out*) via `analyze_feature_portfolio()` and Step 8 Summary persistence.

### The Problem It Solves (Plain English)
Suppose a competitor advertises *"30 minute doorstep delivery"* and you propose *"Instant 25-min dispatch"*. A simple word-matching check thinks you have **0% overlap** because none of the exact words match—fooling you into thinking your feature is completely original. EvaRisk solves this by mapping business descriptions into **16 shared business meaning categories** (*semantic concepts*) plus **word-pair frequency statistics** (*TF-IDF*).

### Technical Mechanics
1. **Tokenization & Bigram Expansion (`_tokens`):**
   - Lowercases text and extracts alphanumeric tokens via regex `[a-z0-9]+`.
   - Removes single-character noise and 22 stopwords (`_STOPWORDS`: `"a"`, `"the"`, `"with"`, etc.).
   - Appends adjacent underscore bigrams (e.g., `"doorstep_delivery"`).
2. **Smoothed L2-Normalized TF-IDF (`_tfidf_vectors`):**
   - Computes document frequency across competitor texts + proposed feature texts:
   $$\text{tfidf}(t, d) = \frac{\text{count}(t, d)}{|d|} \cdot \left(\ln\left(\frac{N + 1}{\text{df}(t) + 1}\right) + 1.0\right)$$
   - Normalizes each vector to unit length ($\ell_2$ norm) and computes sparse cosine similarity $S_{\text{tfidf}}$.
3. **16-Dimensional Dense Semantic Concept Embedding (`_dense_concept_vector`):**
   - Projects every text onto 16 curated axes in `_SEMANTIC_AXES`:
     `Fast delivery`, `Freshness & quality`, `Price & value`, `Hyperlocal`, `Automation & AI`, `Retention & plans`, `Trust & proof`, `WhatsApp & mobile`, `Sustainability`, `Personalization`, `CRM & B2B tools`, `Support & SLA`, `Community moat`, `Exclusive supply`, `Regional language`, and `Convenience UX`.
   - Exact cue word matches score `+1.0`; substring matches ($\ge 4$ chars) score `+0.65`. The 16-element vector is $\ell_2$-normalized before dense dot-product cosine similarity $S_{\text{sem}}$.
4. **Optional Gemini Neural Embeddings (`_try_gemini_embeddings`):**
   - When `GEMINI_API_KEY` is configured and live requests are allowed (`len(texts) <= 20`, not in `pytest` or `DISABLE_LIVE_EMBEDDINGS`), embeds texts with `models/text-embedding-004:batchEmbedContents` (`S_gem`).
5. **Weighted Ensemble Similarity & Defensibility Classification:**
   - **Offline Hybrid Mode:**
     $$\text{Similarity} = \max\left(S_{\text{tfidf}},\; 0.60 \cdot S_{\text{sem}} + 0.40 \cdot S_{\text{tfidf}}\right)$$
   - **Live Neural Hybrid Mode:**
     $$\text{Similarity} = \max\left(S_{\text{tfidf}},\; 0.55 \cdot S_{\text{gem}} + 0.25 \cdot S_{\text{sem}} + 0.20 \cdot S_{\text{tfidf}}\right)$$
   - **Classification Cutoffs:**
     - `< 25%`: `Unique differentiator`
     - `25%–54%`: `Partial overlap`
     - `>= 55%`: `High overlap — commodity`
   - **Portfolio Novelty Score:** Mean `(100 - max_overlap_pct)` across proposed features (defaults to `72` when no competitor texts exist yet).
   - **Copy Risk Heuristic (`_copy_risk`):** Flags `Easy to copy` when overlap $\ge 55\%$, `Hard to copy` when overlap $< 35\%$ AND `hard_to_copy` or a moat cue in `_DEFENSIBLE_CUES` (`"farmer"`, `"patent"`, `"proprietary"`, `"community"`, `"certified"`, `"whatsapp"`, `"bilingual"`, etc.) is present, else `Moderate`.

---

## 2. Stochastic 1,000-Trial Monte Carlo Cash-Flow Simulator

**Where it runs:** Step 5 (*Improve and price*) via `run_monte_carlo_simulation()` and Step 8 Summary.

### The Problem It Solves (Plain English)
A normal financial table assumes every month goes exactly as planned: fixed cost never rises, supplier costs never jump, and customer growth hits target every month. Real startups face good months and bad months. Instead of guessing one future line, **Monte Carlo simulation plays out 1,000 slightly different realistic futures** with random ups and downs in customer demand, unit cost, and monthly overhead, then counts how often you break even or run short on cash.

### Technical Mechanics
- Runs `trials = 1000` over `MAX_MONTHS = 36` using a deterministic PRNG (`random.Random(seed=42)`) so results are reproducible for identical inputs.
- **Guarded Early Exit:** If `final_price <= 0` or `margin = final_price - cost_per_unit <= 0`, returns `impossible=True`, `runway_risk_pct=100.0`, and `risk_label="Unit economics negative"`.
- **Per-Trial Macro Regime Multipliers (Clamped Gaussian):**
  - Demand multiplier: $d_i = \text{clip}(\mathcal{N}(1.0, 0.25),\; 0.35,\; 1.85)$ ($\pm 25\%$ demand regime drift)
  - Unit cost multiplier: $c_i = \text{clip}(\mathcal{N}(1.0, 0.08),\; 0.75,\; 1.35)$ ($\pm 8\%$ variable cost drift)
  - Fixed overhead multiplier: $f_i = \text{clip}(\mathcal{N}(1.0, 0.08),\; 0.80,\; 1.35)$ ($\pm 8\%$ fixed cost drift)
- **Monthly Execution Shock (`m = 1..36`):**
  - Monthly noise: $\varepsilon_{i,m} = \text{clip}(\mathcal{N}(1.0, 0.14),\; 0.55,\; 1.55)$
  - Monthly units: $u_{i,m} = \max(0,\; \text{monthly\_growth} \cdot m \cdot d_i \cdot \varepsilon_{i,m})$
  - Monthly profit: $\Pi_{i,m} = u_{i,m} \cdot (P - C \cdot c_i) - F \cdot f_i$
  - Cumulative cash starts at $-\text{startup\_total}$ and accumulates $\Pi_{i,m}$.
- **Computed Risk Outputs:**
  - `break_even_prob_12m`: % of trials achieving positive monthly profit by Month 12.
  - `payback_prob_24m` / `payback_prob_36m`: % of trials recovering all initial capital (`cum_cash >= 0`) by Month 24 / Month 36.
  - `runway_risk_pct`: % of trials whose worst negative cash dip exceeds `safe_cap = planned_cash * 1.25`.
  - `p10_cash_24m`, `p50_cash_24m`, `p90_cash_24m`: 10th, 50th (median), and 90th percentiles of Month-24 cumulative cash.
  - `recommended_cash_buffer`: 90th percentile of peak capital drawdown across all 1,000 runs.
  - `risk_label` classification: `"High financial risk"` if `runway_risk_pct >= 50` or `payback_prob_24m < 35`; `"Moderate financial risk"` if `>= 25` or `< 60`; else `"Low financial risk"`.

---

## 3. Bayesian Beta-Binomial Friend-De-Biased Survey Proof Scorer

**Where it runs:** Step 7 (*Customer Tests*) and Step 8 Summary via `compute_bayesian_proof()`.

### The Problem It Solves (Plain English)
If you ask 10 friends whether they would buy your product, 9 of them may say *"Yes!"* just to be polite—or a tiny poll of 4 strangers might show 75% purely by luck. **Bayesian updating** starts from a healthy dose of skepticism (40% baseline expectation), treats every friend's answer as counting only **35% as much** as an unbiased stranger's answer, and prints an honest **95% range** showing how sure you can actually be.

### Technical Mechanics
- **Prior Distribution:** Skeptical conjugate prior $\text{Beta}(\alpha_0 = 2.0,\; \beta_0 = 3.0)$, whose prior mean is $\frac{2}{2+3} = 40\%$.
- **Friend De-Biasing (`0.35` weight):**
  Given total answers $T$, positive answers $K$, friend answers $T_f$, and friend positives $K_f$:
  $$n_{\text{strangers}} = T - T_f, \qquad k_{\text{strangers}} = K - K_f$$
  $$n_{\text{eff}} = n_{\text{strangers}} + 0.35\, T_f, \qquad k_{\text{eff}} = k_{\text{strangers}} + 0.35\, K_f$$
- **Closed-Form Conjugate Posterior:**
  $$\alpha = 2.0 + k_{\text{eff}}, \qquad \beta = 3.0 + (n_{\text{eff}} - k_{\text{eff}})$$
  $$\mu_{\text{post}} = \frac{\alpha}{\alpha + \beta}, \qquad \sigma = \sqrt{\frac{\alpha\beta}{(\alpha+\beta)^2(\alpha+\beta+1)}}$$
- **95% Credible Bounds & Certainty Tiers:**
  - `ci_low_pct = max(0, (mu - 1.96 * sigma) * 100)`
  - `ci_high_pct = min(100, (mu + 1.96 * sigma) * 100)`
  - `certainty_label`: `"Low sample — noisy"` ($n_{\text{eff}} < 5$), `"Directional signal"` ($5 \le n_{\text{eff}} < 20$), or `"Statistically solid"` ($n_{\text{eff}} \ge 20$).

---

## 4. Open-Text Survey Theme Clustering & Sentiment Polarity

**Where it runs:** Step 7 (*Customer Tests*) and Step 8 Summary via `cluster_open_text_responses()` and `summarize_open_answers()`.

- **Plain English:** Automatically groups free-form customer comments into up to 5 recurring complaint/praise topics and tells you whether the mood in each topic is Positive, Neutral, or a Concern—so you don't miss objections buried in text replies.
- **Technical Mechanics (`evidence.py`):**
  - Scores each open-text answer against 5 keyword axes in `_TEXT_THEME_AXES`: `Price & Value`, `Delivery & Speed`, `Trust & Quality`, `Features & Workflow`, and `Switching & Current Habit` (unmatched responses map to `General Feedback`).
  - Evaluates token intersections against `_POS_WORDS` (e.g., `"love"`, `"great"`, `"fresh"`, `"worth"`) and `_NEG_WORDS` (e.g., `"expensive"`, `"slow"`, `"delay"`, `"issue"`) to tag sentiment `Positive`, `Concern`, or `Neutral`, selecting a representative sanitized quote ($\le 180$ chars).
  - On Step 7 button action (`POST /api/ideas/{id}/tests/ai-summarize`), `summarize_open_answers()` tries structured Gemini clustering first across up to 60 answers and falls back deterministically to keyword bucketing if Gemini is unavailable or geo-blocked.

---

## 5. Deterministic Rule-Based Scoring Engines (Transparent White-Box Algorithms)

Every headline number on EvaRisk is computed by inspectable formulas rather than an opaque black box:

1. **Step 2 Weighted Potential Score (`scoring.py`):**
   - Domain-calibrates startup capital baseline via `is_lean_digital_idea()`: `₹35,000 + ₹25/customer` for lean digital/software ventures vs. `₹1,00,000 + ₹60/customer` for physical businesses.
   - Computes 5 sub-scores (`margin` weight `0.30`, `demand` `0.15`, `competition` `0.15`, `affordability` `0.20`, `proof` `0.20`).
   - Triggers Reality Check flags (`-8` penalty per flag, capped at `30`) for cases like `price <= cost`, `buy_share > 60%`, or unrealistic demand vs. low marketing capital.
2. **Step 3 Competitor Comparison (`compare.py`):**
   - Compares owner price against competitor `median_price()` and evaluates `freshness_level` (1–3), `delivery_level` (1–3), and `local_sourcing` (boolean) against rival averages (`win` / `equal` / `loss`).
3. **Step 4 Standout Booster (`standout.py`):**
   - Sums proven differentiator points (capped at `15`), adding `round(points * 0.5)` to potential score (capped at `95`) and computing rule uniqueness (`35 + 4*points + 2*hard_to_copy_count`).
4. **Step 7 & Step 8 Combined Scores (`evidence.py`, `success.py`):**
   - Combines channel proof (`interviews 20%`, `survey 30%`, `waitlist 30%`, `price_test 20%`) with bias/sample flags (`-12` penalty).
   - Final Success Rate = `min(95, round(0.60 * potential_score + 0.40 * evidence_score))` (or `0.80 * potential_score` if no customer test exists yet).

---

## 6. Gemini Structured-JSON Assistant Helpers & Safety Clamping

Seven focused AI copilot helpers live in [`gemini_ranges.py`](../backend/app/services/gemini_ranges.py). Every call requests strict JSON schemas via `_call_gemini_json()` using automatic model fallback across:
`gemini-flash-lite-latest` -> `gemini-3.1-flash-lite` -> `gemini-flash-latest` -> `gemini-3.5-flash-lite`.

| Step | Function & Endpoint | What It Generates | Deterministic Guard / Fallback |
| :--- | :--- | :--- | :--- |
| Step 2 | `suggest_potential_ranges` (`POST /ai-ranges`) | Realistic `min / max / suggested` INR slider ranges | `_fallback_potential_ranges()` uses budget-band midpoint & digital/physical heuristic if API unavailable |
| Step 2 | `suggest_market_prices` (`POST /ai-market-prices`) | 5–6 Local + Online benchmarks with typical price | Sanitizes channels (`Local` / `Online` / `Local & Online`) and cleans URLs |
| Step 3 | `discover_competitors_with_features`, `analyze_competitor_features`, `suggest_competitor_criteria` | Real rival names, URLs, INR prices, feature lists & criteria levels | Strips invalid entries cleanly via `_sanitize_ai_competitor` |
| Step 4 | `suggest_standout_features`, `judge_standout_estimates` | 4 industry differentiators + realism critique (`realism_score`) | Quantitative ML analyzer always runs alongside even without API key |
| Step 5 | `suggest_pricing_setup` (`POST /pricing/ai-suggest`) | Tailored offers & CapEx items across 8 pricing models (`MODEL_GUIDE`) | `clamp_response()` enforces `cost < price * 0.8`, license cost `< 10%`, commission `5%–30%` |
| Step 6 | `suggest_operating_expenses` (`POST /expenses/ai-suggest`) | Categorized rent, team, server, and marketing monthly burn items | Constrained cleanly to Step 1 budget band & city tier |
| Step 7 | `suggest_test_questions`, `regenerate_single_question`, `summarize_open_answers` | Multi-purpose survey/screening questions & top 5 feedback themes | `build_starter_questions_for_idea()` + keyword theme grouping fallback |

---

## 7. Multi-Call Grounded AI Validation Report & Anti-Hallucination Engine

**Where it runs:** Step 8 (*Summary*) via `POST /api/ideas/{id}/reports/generate`.

### Why Traditional AI Reports Fail — and How EvaRisk Stops Hallucinations
Asking an LLM *"Write a business plan for my startup"* causes it to invent profit numbers, fake market statistics, and hallucinated customer quotes. EvaRisk prevents this using a **4-stage grounded synthesis architecture**:

```mermaid
flowchart LR
    A[Verified SQLite/Postgres Rows Steps 1-7] --> B[prepare_report_fact_pack<br/>+ SHA-256 data_hash]
    B --> C[Chunked Gemini Calls<br/>Brief: 3 calls / Std+Det: 5 calls]
    C --> D[validate_generated_section<br/>Numbers + Quotes + Verdict Gate]
    D -->|Pass| E[Persist AiReportSection & Cached PDF]
    D -->|Fail| F[Single Targeted Retry<br/>CRITICAL_FIX_REQUIRED]
    F -->|Pass| E
    F -->|Fail| G[Deterministic Fallback Builder]
    G --> E
```

1. **Deterministic Fact-Pack Construction ([`fact_pack.py`](../backend/app/services/fact_pack.py)):**
   - Pulls every Step 1–7 database record, computes derived cross-checks (required reach pool, 10-seat presale coverage, lean runway vs. full burn, sensitivity table, ML/Monte Carlo/Bayesian stats), scrubs emails/phones from quotes (`_sanitize_quote`), and hashes the Fact-Pack (`v2026-12-05.v1`) via SHA-256 (`data_hash`).
2. **Depth Calibration ([`ai_report.py`](../backend/app/services/ai_report.py) `DEPTH_SPECS`):**
   - **Brief:** 5 chapters (~5 body pages), 3 Gemini calls, target ~1,700 words.
   - **Standard:** 10 chapters (8–10 body pages), 5 Gemini calls, target ~3,500 words.
   - **Detailed:** 14 chapters (12–16 body pages, including Validation Gate Scorecard, Monte Carlo & ML Chapter 13, and Plain-English AI/ML Guide Chapter 14), 5 Gemini calls, target ~5,400 words.
3. **Model Tiers & INR Telemetry (`MODEL_RATES_USD_PER_1M`):**
   - `Gemini Flash` (`gemini-3.5-flash-lite`, `$0.10/1M` input, `$0.40/1M` output) or `Gemini Pro` (`gemini-3.5-flash`, `$0.30/1M` input, `$2.50/1M` output), tracked with `USD_TO_INR_RATE = 93.0` and enforced daily limits (`MAX_AI_REPORTS_PER_USER_DAY = 15`, `MAX_AI_DAILY_COST_INR = ₹500`).
4. **Programmatic Anti-Hallucination Gate ([`report_validator.py`](../backend/app/services/report_validator.py)):**
   - `_collect_allowed_numbers()` indexes every verified number in the Fact-Pack (supporting Indian digit grouping like `2,10,000`).
   - `_extract_numbers_from_str()` extracts every number generated by Gemini inside each chapter and rejects any unsupported numeric claim, banned filler cliché (`"game-changer"`, `"revolutionize"`), mismatched verdict (`Go` / `Conditional Go` / `Pivot`), or unverified quote outside `_collect_allowed_quote_corpus()`.
   - Failed sections get **one targeted correction retry** (`CRITICAL_FIX_REQUIRED`) and otherwise cleanly use `build_fallback_section()`.

---

## 8. Unified Persistence (`ml_insights_json`)

On every visit to Step 8 (`GET /api/ideas/{id}/summary`), [`report.py`](../backend/app/services/report.py) executes Monte Carlo (`pricing.py`), Hybrid Semantic ML (`ml_standout.py`), Bayesian Proof (`evidence.py`), and Open-Text Clustering (`evidence.py`), serializes all four dictionaries into `final_summaries.ml_insights_json`, and renders them in both the **Quick Deterministic Summary** UI cards and the downloadable deterministic PDF (`render_summary_pdf`).
