from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class WorkspaceResponse(BaseModel):
    id: int
    name: str
    slug: str
    role: str


class WorkspaceUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=150)


class Member(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=100)
    email: EmailStr | None = None
    role: str = Field(min_length=2, max_length=50)


class BusinessProfileUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    description: str = Field(default="", max_length=2000)
    industry: str = Field(default="", max_length=100)
    audience: str = Field(default="", max_length=500)
    offerings: str = Field(default="", max_length=1000)
    website: str = Field(default="", max_length=255)
    tone: str = Field(default="", max_length=160)
    keywords: str = Field(default="", max_length=500)
    avoid: str = Field(default="", max_length=500)


class ProjectDetails(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    kind: str = Field(default="Client project", max_length=50)
    client: str = Field(default="", max_length=150)
    goal: str = Field(default="", max_length=1000)
    audience: str = Field(default="", max_length=200)
    starts: date | None = None
    ends: date | None = None
    color: str = Field(default="#29483d", pattern=r"^#[0-9a-fA-F]{6}$")
    team: list[Member] = Field(default=[], max_length=100)

    @model_validator(mode="after")
    def check_dates(self):
        if self.starts and self.ends and self.ends < self.starts:
            raise ValueError("The end date is before the start date.")
        return self


class ProjectCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=5000)
    details: ProjectDetails | None = None


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=5000)
    status: Literal["active", "archived"] = None
    details: ProjectDetails = None


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    description: str | None
    status: str
    details: dict | None
    created_at: datetime
