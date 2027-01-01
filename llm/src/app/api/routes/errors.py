"""
Unexpected errors in writers' browsers, so that we hear of them without a service that would see more than we want.

A report says which kind of error it was, on which page and where in our code. An error's message can quote the story,
so there is no field for it, and nothing that could be read as prose fits the ones there are.
"""

import logging
from typing import Annotated, List, Literal, Optional

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

logger = logging.getLogger("Browser")
router = APIRouter(prefix="/errors", tags=["Errors"])

# Every word in the address of a page. Stories are named in theirs, so any other word is left out.
PAGES = {"auth", "confirm", "signin", "signup", "projects", "settings", "import", "[id]", "bible", "continuity", "edit",
         "export", "history", "meet", "memory", "plan", "privacy", "terms", "talk", "threads", "timeline", "voice", "write"}

Place = Annotated[str, StringConstraints(pattern=r"^/_next/static/[\w./()\[\]%-]{1,200}\.js:\d{1,7}:\d{1,7}$")]


class BrowserError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["error", "rejection", "page"] = Field(..., description="How it was noticed")
    name: str = Field(..., pattern=r"^[A-Z][A-Za-z]{0,30}Error$|^Error$", description="Such as TypeError")
    page: str = Field("", max_length=200)
    at: List[Place] = Field(default_factory=list, max_length=8, description="Places in our own files, the last first")
    react: Optional[int] = Field(None, ge=0, le=9999, description="The number of React's own error")
    digest: Optional[str] = Field(None, pattern=r"^\d{1,20}(@E\d{1,6})?$", description="Next's name for a server error")

    @field_validator("page")
    @classmethod
    def _known(cls, value: str) -> str:
        words = [w for w in value.split("/") if w]
        return "/" + "/".join(words) if all(w in PAGES for w in words) else "other"


@router.post("", status_code=204, summary="Report an unexpected error in the browser")
async def report_endpoint(report: BrowserError) -> Response:
    logger.warning("Browser error", extra={"facts": report.model_dump(exclude_none=True)})
    return Response(status_code=204)
