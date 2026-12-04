from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from app.limiter import limiter
from app.routers import auth, ideas, assess, prices, competitors, standout, pricing, tests, public, summary, compare, admin
app = FastAPI(title="AI Startup Analyzer")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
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
app.include_router(tests.router)
app.include_router(public.router)
app.include_router(summary.router)
app.include_router(compare.router)
app.include_router(admin.router)