# Database Working & Normalized Relational Schema (26 Tables)

> **ORM & Engines:** SQLAlchemy 2.1.9 (`DeclarativeBase`), Alembic 1.20.1 (`16` migrations in [`backend/alembic/versions/`](../backend/alembic/versions)), supporting **SQLite** (`sqlite:///./dev.db`) for zero-config local execution and **PostgreSQL** (`psycopg >= 3.2`) for production deployment ([`database.py`](../backend/app/database.py), [`config.py`](../backend/app/config.py)).

---

## 1. How the Database Layer Works

### 1.1 Dual-Engine Session Lifecycle
1. [`config.py`](../backend/app/config.py) reads `DATABASE_URL` from `.env`, automatically normalizing legacy `postgres://` URIs into `postgresql://` for SQLAlchemy 2.x compatibility and falling back to `sqlite:///./dev.db`.
2. [`database.py`](../backend/app/database.py) constructs the SQLAlchemy `engine` (`check_same_thread: False` for SQLite) and provides scoped `SessionLocal` sessions via FastAPI dependency injection (`get_db()`), guaranteeing deterministic `db.close()` cleanup on every HTTP response.

### 1.2 Schema Evolution: Alembic Migrations + Startup SQLite Guard
- **PostgreSQL / Production Upgrades:** Managed cleanly through **16 sequential Alembic migrations** (from `b84097a2fa82_users_ideas_drafts.py` through `e5f6a7b8c9d0_add_ml_insights_to_final_summary.py`).
- **Local Developer Convenience Guard ([`main.py`](../backend/app/main.py)):** When running on SQLite, application startup runs `Base.metadata.create_all(bind=engine)` and inspects `PRAGMA table_info(...)` on `offers`, `pricing_plans`, `tests`, `test_questions`, `test_responses`, and `final_summaries`, issuing safe `ALTER TABLE ... ADD COLUMN` statements if an older local `.db` file lacks newer columns.

### 1.3 Ownership Cascade & JSON Persistence Patterns
- **Cascade Deletion (`_delete_idea_cascade` in [`auth.py`](../backend/app/routers/auth.py) & `delete_idea` in [`ideas.py`](../backend/app/routers/ideas.py)):** Deleting a venture removes uploaded files from disk (`Path(f.file_path).unlink(missing_ok=True)`) and cascades cleanly across child assessments, dimensions, reality flags, competitors, offers, plan items, standout configs, pricing plans, startup costs, operating expenses, tests, questions, responses, answers, sources, insights, summaries, and AI reports.
- **Hybrid Relational + Bounded JSON Storage:** Core scalar metrics remain indexed SQL columns for fast queries (`total_score`, `success_rate`, `payback_month`), while variable-length analytics (`final_summaries.ml_insights_json`, `ai_reports.fact_pack_json`, `ai_reports.report_json`, `pricing_plans.model_extras`, `competitors.features_json`, `rule_versions.parameters_json`) serialize cleanly into `TEXT`/`JSON` columns.
- **Content-Addressed AI Deduplication:** `ai_reports.data_hash` stores the SHA-256 hash of the canonical Fact-Pack so unmodified ventures do not silently regenerate redundant LLM passes unless requested, and generated PDF paths cache directly in `ai_reports.pdf_path`.

---

## 2. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o{ ideas : owns
    ideas ||--o{ drafts : autosaves
    ideas ||--o{ idea_files : attaches
    ideas ||--o{ assessments : scored_by
    assessments ||--o{ assessment_dimensions : has
    ideas ||--o{ reality_flags : warns
    ideas ||--o{ competitors : benchmarks
    ideas ||--|| offers : own_offer
    ideas ||--o{ plan_items : chooses
    improvement_ideas ||--o{ plan_items : seeds
    ideas ||--|| standout_configs : budgets
    ideas ||--o{ pricing_plans : models
    pricing_plans ||--o{ startup_costs : itemizes
    ideas ||--o{ operating_expenses : burns
    ideas ||--o{ tests : runs
    tests ||--o{ test_questions : contains
    tests ||--o{ test_responses : collects
    test_responses ||--o{ test_answers : records
    ideas ||--o{ final_summaries : summarizes
    ideas ||--o{ sources : cites
    ideas ||--o{ ai_reports : synthesizes
    ai_reports ||--o{ ai_report_sections : verifies
```

---

## 3. Complete Table Structures (All 26 Tables)

Every column, data type, primary key (`PK`), foreign key (`FK`), uniqueness constraint (`UQ`), and nullability rule below reflects SQLAlchemy `Base.metadata`.

### Domain A: Users, Ideas & Attachments

#### 1. `users` (10 columns) — Founder & Admin accounts
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `name` | `VARCHAR(60)` | `NOT NULL` |
| `email` | `VARCHAR(255)` | `UQ, NOT NULL` |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` |
| `language` | `VARCHAR(10)` | `NOT NULL` |
| `role` | `VARCHAR(10)` | `NOT NULL` |
| `email_verified` | `BOOLEAN` | `NOT NULL` |
| `verify_token` | `VARCHAR(64)` | `NULL` |
| `reset_token` | `VARCHAR(64)` | `NULL` |
| `created_at` | `DATETIME` | `NOT NULL` |

#### 2. `ideas` (24 columns) — Core Step 1 business profiles & progress state
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `user_id` | `INTEGER` | `FK -> users.id, NOT NULL` |
| `title` | `VARCHAR(120)` | `NOT NULL` |
| `business_type` | `VARCHAR(40)` | `NULL` |
| `idea_text` | `TEXT` | `NULL` |
| `who_for` | `TEXT` | `NULL` |
| `problem` | `TEXT` | `NULL` |
| `revenue_model` | `VARCHAR(60)` | `NULL` |
| `product_description` | `TEXT` | `NULL` |
| `rough_price` | `FLOAT` | `NULL` |
| `city` | `VARCHAR(80)` | `NULL` |
| `state` | `VARCHAR(80)` | `NULL` |
| `area_type` | `VARCHAR(20)` | `NULL` |
| `reach` | `VARCHAR(40)` | `NULL` |
| `experience` | `VARCHAR(20)` | `NULL` |
| `team` | `VARCHAR(20)` | `NULL` |
| `budget_band` | `VARCHAR(40)` | `NULL` |
| `hours_band` | `VARCHAR(20)` | `NULL` |
| `stage` | `VARCHAR(20)` | `NULL` |
| `report_language` | `VARCHAR(10)` | `NULL` |
| `current_step` | `INTEGER` | `NOT NULL` |
| `status` | `VARCHAR(20)` | `NOT NULL` |
| `created_at` | `DATETIME` | `NOT NULL` |
| `updated_at` | `DATETIME` | `NOT NULL` |

#### 3. `drafts` (4 columns) — Auto-saved Step 1 form JSON snapshots
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `idea_id` | `INTEGER` | `FK -> ideas.id, NOT NULL` |
| `snapshot_json` | `TEXT` | `NOT NULL` |
| `saved_at` | `DATETIME` | `NOT NULL` |

#### 4. `idea_files` (6 columns) — Uploaded pitch docs & images
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `idea_id` | `INTEGER` | `FK -> ideas.id, NOT NULL` |
| `file_name` | `VARCHAR(255)` | `NOT NULL` |
| `file_path` | `VARCHAR(500)` | `NOT NULL` |
| `mime_type` | `VARCHAR(100)` | `NOT NULL` |
| `size_bytes` | `INTEGER` | `NOT NULL` |

---

### Domain B: Step 2 Potential Assessment & Reality Checks

#### 5. `assessments` (18 columns) — Step 2 scored snapshots
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `idea_id` | `INTEGER` | `FK -> ideas.id, NOT NULL` |
| `rule_version` | `VARCHAR(40)` | `NOT NULL` |
| `price`, `cost_per_unit`, `budget`, `customers_per_month`, `buy_share`, `market_price` | `FLOAT` | `NULL` |
| `competition`, `proof` | `VARCHAR(10)` | `NULL` |
| `market_source` | `VARCHAR(500)` | `NULL` |
| `total_score` | `INTEGER` | `NOT NULL` |
| `band` | `VARCHAR(20)` | `NOT NULL` |
| `confidence` | `VARCHAR(10)` | `NOT NULL` |
| `penalty` | `INTEGER` | `NOT NULL` |
| `unfilled_csv` | `VARCHAR(200)` | `NOT NULL` |
| `created_at` | `DATETIME` | `NOT NULL` |

#### 6. `assessment_dimensions` (5 columns) — Sub-scores (`margin`, `demand`, `competition`, `affordability`, `proof`)
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `assessment_id` | `INTEGER` | `FK -> assessments.id, NOT NULL` |
| `name` | `VARCHAR(30)` | `NOT NULL` |
| `value` | `FLOAT` | `NOT NULL` |
| `weight` | `FLOAT` | `NOT NULL` |

#### 7. `reality_flags` (7 columns) — Deterministic sanity-check warnings
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `idea_id` | `INTEGER` | `FK -> ideas.id, NOT NULL` |
| `assessment_id` | `INTEGER` | `FK -> assessments.id, NULL` |
| `step` | `INTEGER` | `NOT NULL` |
| `code` | `VARCHAR(40)` | `NOT NULL` |
| `message` | `VARCHAR(255)` | `NOT NULL` |
| `penalty` | `INTEGER` | `NOT NULL` |

---

### Domain C: Steps 3–4 Competitors & Differentiation

#### 8. `competitors` (11 columns) — Scraped & manually added rivals
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `idea_id` | `INTEGER` | `FK -> ideas.id, NOT NULL` |
| `name` | `VARCHAR(120)` | `NULL` |
| `website_url` | `VARCHAR(500)` | `NULL` |
| `price` | `FLOAT` | `NULL` |
| `freshness_level` | `INTEGER` | `NULL` |
| `delivery_level` | `INTEGER` | `NULL` |
| `local_sourcing` | `BOOLEAN` | `NULL` |
| `source_id` | `INTEGER` | `NULL` |
| `features_json` | `TEXT` | `NULL` |
| `notes` | `VARCHAR(500)` | `NULL` |

#### 9. `offers` (7 columns) — Founder's comparable offer baseline
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `idea_id` | `INTEGER` | `UQ, FK -> ideas.id, NOT NULL` |
| `price`, `price_max` | `FLOAT` | `NULL` |
| `freshness_level`, `delivery_level` | `INTEGER` | `NULL` |
| `local_sourcing` | `BOOLEAN` | `NULL` |

#### 10. `improvement_ideas` (14 columns) — Curated differentiator templates
`id` (`PK`), `business_type` (`VARCHAR(60)`), `goal` (`VARCHAR(30)`), `title` (`VARCHAR(120)`), `what_to_do` (`VARCHAR(300)`), `why_text` (`VARCHAR(400)`), `source_id` (`INTEGER, NULL`), `effort` (`INTEGER`), `one_time_cost` (`FLOAT`), `monthly_cost` (`FLOAT`), `points` (`INTEGER`), `needs_proof` (`BOOLEAN`), `hard_to_copy` (`BOOLEAN`), `active` (`BOOLEAN`).

#### 11. `plan_items` (9 columns) — Chosen library & custom differentiators
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `library_idea_id` (`FK -> improvement_ideas.id, NULL`), `custom_name` (`VARCHAR(120), NULL`), `one_time_cost` (`FLOAT`), `monthly_cost` (`FLOAT`), `proven` (`BOOLEAN`), `points_counted` (`INTEGER`), `created_at` (`DATETIME`).

#### 12. `standout_configs` (4 columns) — Step 4 capital budgets
`id` (`PK`), `idea_id` (`UQ, FK -> ideas.id`), `one_time_budget` (`FLOAT`), `monthly_budget` (`FLOAT`).

---

### Domain D: Steps 5–6 Pricing, CapEx & Operating Burn

#### 13. `pricing_plans` (14 columns) — Unit economics & cash-flow results
| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PK, NOT NULL` |
| `idea_id` | `INTEGER` | `FK -> ideas.id, NOT NULL` |
| `quality_option` | `VARCHAR(20)` | `NOT NULL` |
| `pricing_model` | `VARCHAR(32)` | `NULL` |
| `model_extras` | `JSON` | `NULL` |
| `final_price`, `cost_per_unit`, `fixed_monthly_cost`, `monthly_growth` | `FLOAT` | `NOT NULL` |
| `break_even_units`, `first_profit_month`, `payback_month` | `INTEGER` | `NULL` |
| `cash_needed` | `FLOAT` | `NULL` |
| `created_at` | `DATETIME` | `NOT NULL` |

#### 14. `startup_costs` (5 columns) — Upfront CapEx line items
`id` (`PK`), `pricing_plan_id` (`FK -> pricing_plans.id`), `item` (`VARCHAR(120)`), `amount` (`FLOAT`), `source` (`VARCHAR(40)`).

#### 15. `operating_expenses` (7 columns) — Categorized recurring OpEx
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `category` (`VARCHAR(32)`), `name` (`VARCHAR(120)`), `quantity` (`INTEGER`), `unit_cost` (`FLOAT`), `requirement` (`VARCHAR(240), NULL`).

---

### Domain E: Step 7 Validation Campaigns & Public Survey Data

#### 16. `tests` (13 columns) — Live shareable customer tests
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `version` (`INTEGER`), `type` (`VARCHAR(40)`), `title` (`VARCHAR(200)`), `share_token` (`VARCHAR(64), UQ`), `seller_token` (`VARCHAR(64), UQ, NULL`), `language` (`VARCHAR(40)`), `target_responses` (`INTEGER`), `status` (`VARCHAR(20)`), `closes_at` (`DATETIME, NULL`), `target_json` (`TEXT`), `created_at` (`DATETIME`).

#### 17. `test_questions` (12 columns) — Structured questions & screening rules
`id` (`PK`), `test_id` (`FK -> tests.id`), `position` (`INTEGER`), `text` (`VARCHAR(300)`), `question_type` (`VARCHAR(30)`), `options_json` (`TEXT`), `required` (`BOOLEAN`), `purpose` (`VARCHAR(30)`), `positive_options_json` (`TEXT`), `screen_out` (`BOOLEAN`), `allow_other` (`BOOLEAN`), `helper_text` (`VARCHAR(240), NULL`).

#### 18. `test_responses` (13 columns) — Public respondent submissions
`id` (`PK`), `test_id` (`FK -> tests.id`), `submitted_at` (`DATETIME`), `device_hash` (`VARCHAR(64)`), `consent` (`BOOLEAN`), `email` (`VARCHAR(200), NULL`), `contact` (`VARCHAR(200), NULL`), `source` (`VARCHAR(40)`), `side` (`VARCHAR(20)`), `is_friend` (`BOOLEAN`), `screened_out` (`BOOLEAN`), `duration_seconds` (`INTEGER, NULL`), `is_spam` (`BOOLEAN`).

#### 19. `test_answers` (4 columns) — Normalized question answers
`id` (`PK`), `response_id` (`FK -> test_responses.id`), `question_id` (`FK -> test_questions.id`), `answer_text` (`VARCHAR(1000)`).

#### 20. `test_results` (8 columns) — Channel aggregates (`interviews`, `survey`, `waitlist`, `price_test`)
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `test_type` (`VARCHAR(30)`), `sample_size` (`INTEGER`), `positive_count` (`INTEGER`), `target_met` (`BOOLEAN`), `notes` (`VARCHAR(300), NULL`), `evidence_credit` (`FLOAT`).

---

### Domain F: Step 8 Summaries, Sources, Admin Rules & AI Reports

#### 21. `sources` (7 columns) — Cited evidence & scraped benchmark URLs
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `kind` (`VARCHAR(40)`), `title` (`VARCHAR(200)`), `url` (`VARCHAR(500), NULL`), `retrieved_at` (`DATETIME`), `used_for` (`VARCHAR(250)`).

#### 22. `insights` (6 columns) — Persisted summary takeaways
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `step` (`INTEGER`), `text` (`TEXT`), `rule_code` (`VARCHAR(50), NULL`), `source_id` (`FK -> sources.id, NULL`).

#### 23. `final_summaries` (11 columns) — Headline score & persisted ML analytics JSON
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `success_rate` (`INTEGER`), `cost_to_start` (`FLOAT`), `cash_needed` (`FLOAT, NULL`), `first_profit_month` (`INTEGER, NULL`), `payback_month` (`INTEGER, NULL`), `confidence` (`VARCHAR(20)`), `share_token` (`VARCHAR(64), UQ, NULL`), `ml_insights_json` (`TEXT, NULL`), `created_at` (`DATETIME`).

#### 24. `rule_versions` (5 columns) — Admin scoring parameter snapshots
`id` (`PK`), `name` (`VARCHAR(80)`), `parameters_json` (`TEXT`), `is_active` (`BOOLEAN`), `created_at` (`DATETIME`).

#### 25. `ai_reports` (25 columns) — Async grounded LLM dossiers & INR billing telemetry
`id` (`PK`), `idea_id` (`FK -> ideas.id`), `user_id` (`FK -> users.id`), `report_version` (`INTEGER`), `prompt_version` (`VARCHAR(40)`), `model_name` (`VARCHAR(80)`), `language` (`VARCHAR(40)`), `depth` (`VARCHAR(20)`), `data_hash` (`VARCHAR(128)`), `fact_pack_json` (`TEXT`), `report_json` (`TEXT`), `status` (`VARCHAR(32)`), `input_tokens` (`INTEGER`), `output_tokens` (`INTEGER`), `thinking_tokens` (`INTEGER`), `estimated_cost_usd` (`FLOAT`), `estimated_cost_inr` (`FLOAT`), `duration_ms` (`INTEGER`), `retries` (`INTEGER`), `pdf_path` (`VARCHAR(500), NULL`), `error` (`TEXT, NULL`), `share_token` (`VARCHAR(64), UQ, NULL`), `is_shared` (`BOOLEAN`), `generated_at` (`DATETIME`), `updated_at` (`DATETIME`).

#### 26. `ai_report_sections` (19 columns) — Per-chapter verified payloads & retry logs
`id` (`PK`), `ai_report_id` (`FK -> ai_reports.id`), `section_id` (`VARCHAR(64)`), `chapter_number` (`INTEGER`), `call_index` (`INTEGER`), `status` (`VARCHAR(32)`), `section_json` (`TEXT, NULL`), `validation_errors_json` (`TEXT`), `is_fallback` (`BOOLEAN`), `model_name` (`VARCHAR(80), NULL`), `input_tokens` (`INTEGER`), `output_tokens` (`INTEGER`), `thinking_tokens` (`INTEGER`), `estimated_cost_usd` (`FLOAT`), `estimated_cost_inr` (`FLOAT`), `duration_ms` (`INTEGER`), `retries` (`INTEGER`), `fact_deps_json` (`TEXT`), `updated_at` (`DATETIME`).
