"""
Says that the server is up. It names nothing about how it is set up, since anyone can ask.
"""

from fastapi import APIRouter

router = APIRouter(tags=["Health"])


@router.get("/health", summary="Health check")
async def health_check():
    return {"status": "healthy"}
