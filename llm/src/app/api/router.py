"""
Central API Router.
Aggregates and prefixes domain route handlers under /api.
"""

from fastapi import APIRouter
from src.app.api.routes.account import router as account_router
from src.app.api.routes.health import router as health_router
from src.app.api.routes.chat import router as chat_router
from src.app.api.routes.errors import router as errors_router
from src.app.api.routes.writer import router as writer_router

api_router = APIRouter(prefix="/api")

# Mount sub-routers
api_router.include_router(chat_router)
api_router.include_router(writer_router)
api_router.include_router(errors_router)
api_router.include_router(account_router)
api_router.include_router(health_router)
