from typing import Literal, Optional
from pydantic import BaseModel, EmailStr, Field


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    language: Literal["en", "hi", "mr"] = "en"


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class TokenOut(BaseModel):
    token: str
    name: str
    role: str = "owner"
    language: str = "en"


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    language: str
    email_verified: bool = False


class SettingsIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    language: Literal["en", "hi", "mr"] = "en"


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=72)


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=6, max_length=100)
    new_password: str = Field(min_length=8, max_length=72)


class VerifyEmailIn(BaseModel):
    token: str = Field(min_length=6, max_length=100)


class DeleteAccountIn(BaseModel):
    password: str = Field(min_length=1)


class TokenMessageOut(BaseModel):
    message: str
    dev_token: Optional[str] = None
