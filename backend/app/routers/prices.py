import time
from collections import defaultdict, deque

from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import User, Idea
from app.schemas.assessment import (
    AiMarketPriceLookupIn,
    AiMarketPricesOut,
    PriceLookupIn,
    PriceLookupOut,
)
from app.services.competitor_reader import read_prices
from app.services.gemini_ranges import suggest_market_prices

router = APIRouter(prefix="/api/ideas", tags=["prices"])

# Small guard so one account cannot use the server to read pages without limit
LOOKUPS_PER_HOUR = 20
_recent: dict[int, deque] = defaultdict(deque)


@router.post("/{idea_id}/price-lookup", response_model=PriceLookupOut)
def price_lookup(
    idea_id: int,
    data: PriceLookupIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = db.get(Idea, idea_id)
    if not idea or idea.user_id != user.id:
        raise HTTPException(404, "Idea not found")

    now = time.time()
    q = _recent[user.id]
    while q and now - q[0] > 3600:
        q.popleft()
    if len(q) >= LOOKUPS_PER_HOUR:
        raise HTTPException(429, "Too many page reads. Try again in an hour or type the price yourself.")
    q.append(now)

    return read_prices(data.url)


@router.post("/{idea_id}/ai-market-prices", response_model=AiMarketPricesOut)
def ai_market_prices(
    idea_id: int,
    data: Optional[AiMarketPriceLookupIn] = Body(default=None),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = db.get(Idea, idea_id)
    if not idea or idea.user_id != user.id:
        raise HTTPException(404, "Idea not found")
    return suggest_market_prices(idea, area=(data.area if data else ""))