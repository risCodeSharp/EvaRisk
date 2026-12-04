from typing import Optional

from fastapi import APIRouter, Body, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import User, Competitor, Offer, RealityFlag, Source
from app.routers.ideas import own_idea
from app.schemas.competitor import (
    CompetitorIn,
    OfferIn,
    CompetitorsSaveIn,
    CompareOut,
    CompetitorsStateOut,
    CompetitorReadIn,
    CompetitorReadOut,
)
from app.services.competitor_reader import read_prices
from app.services.compare import (
    CompetitorItem,
    OfferItem,
    CompareResult,
    compare_competitors,
)

router = APIRouter(prefix="/api/ideas", tags=["competitors"])


def _to_compare_out(res: CompareResult) -> CompareOut:
    return CompareOut(
        points=[
            {
                "key": p.key,
                "label": p.label,
                "status": p.status,
                "own_display": p.own_display,
                "competitor_display": p.competitor_display,
            }
            for p in res.points
        ],
        wins=res.wins,
        comparable=res.comparable,
        verdict=res.verdict,
        flags=[{"code": f.code, "message": f.message} for f in res.flags],
        ignored_blank_rows=res.ignored_blank_rows,
        typical_market_price=res.typical_market_price,
    )


def _load_saved(idea_id: int, db: Session) -> tuple[list[CompetitorIn], OfferIn]:
    rows = db.scalars(
        select(Competitor).where(Competitor.idea_id == idea_id).order_by(Competitor.id)
    ).all()
    offer_row = db.scalar(select(Offer).where(Offer.idea_id == idea_id))
    comps = [
        CompetitorIn(
            name=r.name,
            website_url=r.website_url,
            price=r.price,
            freshness_level=r.freshness_level,
            delivery_level=r.delivery_level,
            local_sourcing=r.local_sourcing,
        )
        for r in rows
    ]
    offer = (
        OfferIn(
            price=offer_row.price,
            freshness_level=offer_row.freshness_level,
            delivery_level=offer_row.delivery_level,
            local_sourcing=offer_row.local_sourcing,
        )
        if offer_row
        else OfferIn()
    )
    return comps, offer


def _run_compare(comps: list[CompetitorIn], offer: OfferIn) -> CompareResult:
    items = [CompetitorItem(**c.model_dump()) for c in comps]
    offer_item = OfferItem(**offer.model_dump())
    return compare_competitors(items, offer_item)


def _sync_step3_flags(idea_id: int, res: CompareResult, db: Session) -> None:
    db.query(RealityFlag).filter(
        RealityFlag.idea_id == idea_id,
        RealityFlag.step == 3,
    ).delete(synchronize_session=False)
    for f in res.flags:
        db.add(RealityFlag(
            idea_id=idea_id,
            assessment_id=None,
            step=3,
            code=f.code,
            message=f.message,
            penalty=0,
        ))


@router.get("/{idea_id}/competitors", response_model=CompetitorsStateOut)
def get_competitors(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    own_idea(idea_id, user, db)
    comps, offer = _load_saved(idea_id, db)
    res = _run_compare(comps, offer)
    return CompetitorsStateOut(
        competitors=comps,
        offer=offer,
        comparison=_to_compare_out(res),
    )


@router.put("/{idea_id}/competitors", response_model=CompetitorsStateOut)
def save_competitors(
    idea_id: int,
    data: CompetitorsSaveIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)

    items = [CompetitorItem(**c.model_dump()) for c in data.competitors]
    active_pairs = [(c, it) for c, it in zip(data.competitors, items) if not it.is_blank()]

    db.query(Competitor).filter(Competitor.idea_id == idea.id).delete(synchronize_session=False)
    for c, _ in active_pairs:
        db.add(Competitor(idea_id=idea.id, **c.model_dump()))

    offer_row = db.scalar(select(Offer).where(Offer.idea_id == idea.id))
    if not offer_row:
        offer_row = Offer(idea_id=idea.id)
        db.add(offer_row)
    for key, val in data.offer.model_dump().items():
        setattr(offer_row, key, val)

    res = compare_competitors(items, OfferItem(**data.offer.model_dump()))
    _sync_step3_flags(idea.id, res, db)
    idea.current_step = max(idea.current_step or 1, 3)
    db.commit()

    saved_comps = [c for c, _ in active_pairs]
    return CompetitorsStateOut(
        competitors=saved_comps,
        offer=data.offer,
        comparison=_to_compare_out(res),
    )


@router.post("/{idea_id}/compare", response_model=CompareOut)
def compare(
    idea_id: int,
    data: Optional[CompetitorsSaveIn] = Body(default=None),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    if data is None:
        comps, offer = _load_saved(idea.id, db)
    else:
        comps, offer = data.competitors, data.offer

    res = _run_compare(comps, offer)
    _sync_step3_flags(idea.id, res, db)
    db.commit()
    return _to_compare_out(res)


@router.post("/{idea_id}/competitors/read", response_model=CompetitorReadOut)
def read_competitor_page(
    idea_id: int,
    data: CompetitorReadIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    idea = own_idea(idea_id, user, db)
    res = read_prices(data.url.strip())
    if not res["readable"]:
        return CompetitorReadOut(
            readable=False,
            message=res["message"],
            url=res["url"],
        )

    src = Source(
        idea_id=idea.id,
        kind="competitor website",
        title=(res["title"] or res["url"])[:200],
        url=res["url"],
        retrieved_at=res["retrieved_at"],
        used_for="Step 3 competitor website reading",
    )
    db.add(src)
    db.commit()
    db.refresh(src)

    msg = (
        "Page read. Click a price to use it, or edit by hand."
        if res["prices"]
        else "Page read, but no rupee prices were found. Enter the price by hand."
    )
    return CompetitorReadOut(
        readable=True,
        message=msg,
        url=res["url"],
        title=res["title"],
        retrieved_at=res["retrieved_at"].isoformat() if res["retrieved_at"] else None,
        source_id=src.id,
        prices=res["prices"],
    )
