from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import auth, ideas, assess, prices, competitors, standout
app = FastAPI(title="AI Startup Analyzer")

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