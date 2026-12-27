"""
A writer's account. Whose it is comes from the sign-in token and nothing else in the request.
"""

import logging
from typing import Dict, Literal, Optional

from fastapi import APIRouter, Header, HTTPException, Response
from pydantic import BaseModel

from src.app.api.routes.writer import signed_in_writer
from src.app.core.accounts import NotSignedIn
from src.app.core.deletion import DeletionOff, NotFinished, delete_account

logger = logging.getLogger("Account")
router = APIRouter(prefix="/account", tags=["Account"])


class DeleteRequest(BaseModel):
    """What the writer typed, so that no request can delete an account by accident."""
    confirm: Literal["delete my account"]


@router.post("/delete", summary="Delete the signed-in writer's account and everything in it")
async def delete_endpoint(request: DeleteRequest, response: Response,
                          authorization: Optional[str] = Header(None)) -> Dict[str, bool]:
    writer = await signed_in_writer(authorization)
    try:
        await delete_account(writer, authorization.partition(" ")[2].strip())
    except NotSignedIn:
        raise HTTPException(401, "Sign in again.", {"WWW-Authenticate": "Bearer"}) from None
    except DeletionOff:
        raise HTTPException(503, "Accounts can’t be deleted here right now.") from None
    except NotFinished as error:
        logger.error("An account was not deleted", extra={"facts": {"step": str(error)}})
        raise HTTPException(502, "Not finished. Ask again.") from None
    logger.info("An account was deleted")
    response.headers["Cache-Control"] = "no-store"
    return {"deleted": True}
