from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.database import get_db
from app.models.user import User
from app.services import password_reset

router = APIRouter(prefix="/auth", tags=["Authentication"])


class Forgot(BaseModel):
    email: EmailStr


class Reset(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    password: str = Field(min_length=8, max_length=128)


def find_user(email: str, db: Session) -> User | None:
    return db.query(User).filter(func.lower(User.email) == email.strip().lower()).first()


@router.post("/forgot-password")
def forgot_password(data: Forgot, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    user = find_user(data.email, db)
    if user and (code := password_reset.issue_code(user, db)):
        tasks.add_task(password_reset.send_code, user.email, user.full_name, code)
    # The same answer either way, so nobody can find out who has an account.
    return {"message": "If that email has an account, we’ve sent it a code."}


@router.post("/reset-password")
def reset_password(data: Reset, db: Session = Depends(get_db)):
    user = find_user(data.email, db)
    if user is None or not password_reset.use_code(user, data.code, db):
        raise HTTPException(status_code=400, detail="That code is wrong or has expired. Check it, or ask for a new one.")
    user.password_hash = hash_password(data.password)
    db.commit()
    return {"message": "Password updated."}
