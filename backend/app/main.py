import os
import re
import logging
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from app.database import Base, engine
from app.limiter import limiter
from app.routers import auth, ideas, assess, prices, competitors, standout, pricing, expenses, tests, public, summary, compare, admin, reports
import app.models  # noqa: F401
app = FastAPI(title="AI Startup Analyzer")

if str(engine.url).startswith("sqlite"):
    Base.metadata.create_all(bind=engine)

if str(engine.url).startswith("sqlite"):
    with engine.begin() as conn:
        cols = [row[1] for row in conn.execute(text("PRAGMA table_info(offers)")).fetchall()]
        if cols and "price_max" not in cols:
            conn.execute(text("ALTER TABLE offers ADD COLUMN price_max FLOAT"))
        pcols = [row[1] for row in conn.execute(text("PRAGMA table_info(pricing_plans)")).fetchall()]
        if pcols:
            if "pricing_model" not in pcols:
                conn.execute(text("ALTER TABLE pricing_plans ADD COLUMN pricing_model VARCHAR(32)"))
            if "model_extras" not in pcols:
                conn.execute(text("ALTER TABLE pricing_plans ADD COLUMN model_extras JSON"))
        tcols = [row[1] for row in conn.execute(text("PRAGMA table_info(tests)")).fetchall()]
        if tcols:
            for col_name, col_def in [
                ("version", "INTEGER DEFAULT 1"),
                ("seller_token", "VARCHAR(64)"),
                ("language", "VARCHAR(40) DEFAULT 'English'"),
                ("target_responses", "INTEGER DEFAULT 30"),
            ]:
                if col_name not in tcols:
                    conn.execute(text(f"ALTER TABLE tests ADD COLUMN {col_name} {col_def}"))
        qcols = [row[1] for row in conn.execute(text("PRAGMA table_info(test_questions)")).fetchall()]
        if qcols:
            for col_name, col_def in [
                ("required", "BOOLEAN DEFAULT 1"),
                ("purpose", "VARCHAR(30) DEFAULT 'survey'"),
                ("positive_options_json", "TEXT DEFAULT '[]'"),
                ("screen_out", "BOOLEAN DEFAULT 0"),
                ("allow_other", "BOOLEAN DEFAULT 0"),
                ("helper_text", "VARCHAR(240)"),
            ]:
                if col_name not in qcols:
                    conn.execute(text(f"ALTER TABLE test_questions ADD COLUMN {col_name} {col_def}"))
        rcols = [row[1] for row in conn.execute(text("PRAGMA table_info(test_responses)")).fetchall()]
        if rcols:
            for col_name, col_def in [
                ("contact", "VARCHAR(200)"),
                ("source", "VARCHAR(40) DEFAULT 'direct'"),
                ("side", "VARCHAR(20) DEFAULT 'buyer'"),
                ("is_friend", "BOOLEAN DEFAULT 0"),
                ("screened_out", "BOOLEAN DEFAULT 0"),
                ("duration_seconds", "INTEGER"),
                ("is_spam", "BOOLEAN DEFAULT 0"),
            ]:
                if col_name not in rcols:
                    conn.execute(text(f"ALTER TABLE test_responses ADD COLUMN {col_name} {col_def}"))
        fcols = [row[1] for row in conn.execute(text("PRAGMA table_info(final_summaries)")).fetchall()]
        if fcols and "ml_insights_json" not in fcols:
            conn.execute(text("ALTER TABLE final_summaries ADD COLUMN ml_insights_json TEXT"))
app.state.limiter = limiter

logger = logging.getLogger("evarisk")

# CORS configuration
_cors_raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
_cors_origins = [o.strip().rstrip("/") for o in _cors_raw.split(",") if o.strip()]
_cors_regex = os.getenv("CORS_ORIGIN_REGEX", r"https://.*\.(pages|workers)\.dev").strip() or None
_cors_regex_compiled = re.compile(_cors_regex) if _cors_regex else None


def _cors_headers_for(request: Request) -> dict[str, str]:
    """Attach CORS headers manually when an error bypasses CORSMiddleware."""
    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if not origin:
        return {}
    allowed = origin in _cors_origins or bool(_cors_regex_compiled and _cors_regex_compiled.fullmatch(origin))
    if not allowed:
        return {}
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Vary": "Origin",
    }


@app.exception_handler(RateLimitExceeded)
async def _rate_limit_handler(request: Request, exc: RateLimitExceeded):
    res = _rate_limit_exceeded_handler(request, exc)
    for key, val in _cors_headers_for(request).items():
        res.headers[key] = val
    return res


@app.exception_handler(Exception)
async def _unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
        headers=_cors_headers_for(request),
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    return {"status": "ok"}

app.include_router(auth.router)
app.include_router(ideas.router)
app.include_router(assess.router)
app.include_router(prices.router)
app.include_router(competitors.router)
app.include_router(standout.router)
app.include_router(pricing.router)
app.include_router(expenses.router)
app.include_router(tests.router)
app.include_router(public.router)
app.include_router(summary.router)
app.include_router(reports.router)
app.include_router(compare.router)
app.include_router(admin.router)