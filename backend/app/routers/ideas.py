import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import User, Idea, Draft
from app.schemas.idea import IdeaIn, IdeaOut, DraftIn

router = APIRouter(prefix="/api/ideas", tags=["ideas"])


def own_idea(idea_id: int, user: User, db: Session) -> Idea:
    idea = db.get(Idea, idea_id)

    if not idea or idea.user_id != user.id:
        raise HTTPException(404, "Idea not found")

    return idea


@router.get("", response_model=list[IdeaOut])
def list_ideas(
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    q = select(Idea).where(
        Idea.user_id == user.id
    ).order_by(Idea.updated_at.desc())

    return db.scalars(q).all()


@router.post("", response_model=IdeaOut, status_code=201)
def create_idea(
    data: IdeaIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    idea = Idea(
        user_id=user.id,
        **data.model_dump(exclude_none=True)
    )

    db.add(idea)
    db.commit()
    db.refresh(idea)

    return idea


@router.get("/{idea_id}", response_model=IdeaOut)
def get_idea(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    return own_idea(idea_id, user, db)


@router.put("/{idea_id}", response_model=IdeaOut)
def update_idea(
    idea_id: int,
    data: IdeaIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    idea = own_idea(idea_id, user, db)

    for key, value in data.model_dump(exclude_unset=True).items():
        if key == "title" and value is None:
            continue  # title cannot be empty
        setattr(idea, key, value)

    db.commit()
    db.refresh(idea)

    return idea


@router.delete("/{idea_id}", status_code=204)
def delete_idea(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    idea = own_idea(idea_id, user, db)

    db.query(Draft).filter(
        Draft.idea_id == idea.id
    ).delete()

    db.delete(idea)
    db.commit()


@router.put("/{idea_id}/draft", status_code=204)
def save_draft(
    idea_id: int,
    data: DraftIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    own_idea(idea_id, user, db)

    draft = db.scalar(
        select(Draft).where(Draft.idea_id == idea_id)
    )

    if draft:
        draft.snapshot_json = json.dumps(data.snapshot)
    else:
        db.add(
            Draft(
                idea_id=idea_id,
                snapshot_json=json.dumps(data.snapshot)
            )
        )

    db.commit()


@router.get("/{idea_id}/draft")
def get_draft(
    idea_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db)
):
    own_idea(idea_id, user, db)

    draft = db.scalar(
        select(Draft).where(Draft.idea_id == idea_id)
    )

    if not draft:
        raise HTTPException(404, "No saved draft")

    return {
        "snapshot": json.loads(draft.snapshot_json),
        "saved_at": draft.saved_at
    }