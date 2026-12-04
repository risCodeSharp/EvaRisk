"""Idempotent demo seed for presentation (requirements section 16 & 20.6)."""
from sqlalchemy import select

from app.database import SessionLocal
from app.models import (
    Assessment, AssessmentDimension, Competitor, Idea, ImprovementIdea,
    Offer, PlanItem, PricingPlan, StandoutConfig, StartupCost, TestResult, User,
)
from app.security import hash_password
from app.services.compare import CompetitorItem, OfferItem, compare_competitors
from app.services.pricing import DEFAULT_STARTUP_ITEMS, calculate_pricing
from app.services.report import build_summary_and_sources
from app.services.scoring import RULES, PotentialInput, score_potential
from app.services.standout import ensure_seeded


def seed_demo():
    db = SessionLocal()
    try:
        ensure_seeded(db)

        demo = db.scalar(select(User).where(User.email == "demo@example.com"))
        if not demo:
            demo = User(
                name="Asha (Demo)",
                email="demo@example.com",
                password_hash=hash_password("demo1234"),
                role="owner",
                email_verified=True,
            )
            db.add(demo)
            db.commit()
            db.refresh(demo)

        admin = db.scalar(select(User).where(User.email == "admin@example.com"))
        if not admin:
            admin = User(
                name="Admin User",
                email="admin@example.com",
                password_hash=hash_password("admin1234"),
                role="admin",
                email_verified=True,
            )
            db.add(admin)
            db.commit()

        existing = db.scalars(select(Idea).where(Idea.user_id == demo.id)).all()
        if existing:
            print(f"Demo user already has {len(existing)} ideas.")
            return

        # Idea 1: Section 20.6 Vegetable Delivery Sample (76 potential, 82 evidence -> 78% success rate)
        veg = Idea(
            user_id=demo.id,
            title="Weekly local vegetable box",
            business_type="Food and grocery",
            idea_text="Deliver fresh vegetables from local farms to apartment families every week at 250 rupees.",
            who_for="Working families in apartments",
            problem="No time to shop and cannot find fresh local produce",
            revenue_model="Weekly subscription",
            product_description="A weekly box of 8 to 10 local vegetables at about 250 rupees",
            rough_price=250,
            city="Pune",
            state="Maharashtra",
            area_type="City",
            reach="One city or town",
            experience="Some",
            team="Alone",
            budget_band="50,000 to 5 lakh",
            hours_band="10 to 20",
            stage="Just an idea",
            report_language="English",
            current_step=6,
            status="finished",
        )
        db.add(veg)
        db.flush()

        pot1 = score_potential(PotentialInput(250, 150, 130000, 400, 20, "few", "talked"))
        a1 = Assessment(
            idea_id=veg.id, rule_version="starting-values",
            price=250, cost_per_unit=150, budget=130000, customers_per_month=400,
            buy_share=20, competition="few", proof="talked",
            total_score=pot1.total_score, band=pot1.band, confidence=pot1.confidence,
        )
        db.add(a1)
        db.flush()
        for k, v in pot1.dimensions.items():
            db.add(AssessmentDimension(assessment_id=a1.id, name=k, value=v, weight=RULES["weights"][k]))

        for c in [
            Competitor(idea_id=veg.id, name="Market stalls", price=120, freshness_level=2, delivery_level=1, local_sourcing=True),
            Competitor(idea_id=veg.id, name="Grocery apps", price=200, freshness_level=1, delivery_level=3, local_sourcing=False),
            Competitor(idea_id=veg.id, name="Farm vendors", price=180, freshness_level=2, delivery_level=1, local_sourcing=True),
        ]:
            db.add(c)
        db.add(Offer(idea_id=veg.id, price=250, freshness_level=3, delivery_level=2, local_sourcing=True))

        harvest = db.scalar(select(ImprovementIdea).where(ImprovementIdea.title == "Harvest-to-door promise"))
        apt = db.scalar(select(ImprovementIdea).where(ImprovementIdea.title == "Apartment society partnerships"))
        if harvest and apt:
            db.add(PlanItem(idea_id=veg.id, library_idea_id=harvest.id, one_time_cost=5000, monthly_cost=0, proven=False, points_counted=0))
            db.add(PlanItem(idea_id=veg.id, library_idea_id=apt.id, one_time_cost=0, monthly_cost=0, proven=False, points_counted=4))
            db.add(StandoutConfig(idea_id=veg.id, one_time_budget=30000, monthly_budget=5000))

        pr1 = calculate_pricing(250, 150, 40000, 80, 130000)
        p1 = PricingPlan(
            idea_id=veg.id, quality_option="standard", final_price=250, cost_per_unit=150,
            fixed_monthly_cost=40000, monthly_growth=80, break_even_units=pr1.break_even_units,
            first_profit_month=pr1.first_profit_month, payback_month=pr1.payback_month, cash_needed=pr1.cash_needed,
        )
        db.add(p1)
        db.flush()
        for row in DEFAULT_STARTUP_ITEMS:
            db.add(StartupCost(pricing_plan_id=p1.id, **row))

        for ttype, ssize, pcount, met, cred in [
            ("interviews", 10, 8, True, 1.0),
            ("survey", 34, 16, True, 1.0),
            ("waitlist", 20, 9, False, 0.4),
            ("price_test", 100, 47, True, 1.0),
        ]:
            db.add(TestResult(idea_id=veg.id, test_type=ttype, sample_size=ssize, positive_count=pcount, target_met=met, evidence_credit=cred))
        db.commit()
        build_summary_and_sources(veg, db, persist=True)

        # Idea 2: Second finished idea so Compare works immediately on demo login
        tiffin = Idea(
            user_id=demo.id,
            title="Home tiffin delivery",
            business_type="Food and grocery",
            idea_text="Provide daily home-cooked lunch boxes to office workers near IT parks at 120 rupees.",
            who_for="Office commuters",
            problem="Healthy affordable lunch options are scarce",
            revenue_model="Sell per item",
            city="Pune",
            current_step=6,
            status="finished",
        )
        db.add(tiffin)
        db.flush()
        pot2 = score_potential(PotentialInput(120, 85, 60000, 500, 15, "many", "idea"))
        a2 = Assessment(
            idea_id=tiffin.id, rule_version="starting-values",
            price=120, cost_per_unit=85, budget=60000, customers_per_month=500,
            buy_share=15, competition="many", proof="idea",
            total_score=pot2.total_score, band=pot2.band, confidence=pot2.confidence,
        )
        db.add(a2)
        db.flush()
        for k, v in pot2.dimensions.items():
            db.add(AssessmentDimension(assessment_id=a2.id, name=k, value=v, weight=RULES["weights"][k]))
        db.commit()
        build_summary_and_sources(tiffin, db, persist=True)
        print("Demo account (demo@example.com / demo1234) and 2 sample ideas seeded.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_demo()
