"""
FastAPI Application Entrypoint.
Initializes FastAPI, configures CORS, mounts API routes, and manages application lifecycle.
"""

import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from src.app.core.config import get_settings
from src.app.core.limits import Limits, address_unknown
from src.app.core.logging import setup_logging
from src.app.core.request_log import HEADER, RequestLog
from src.app.core.sealing import get_sealer
from src.app.api.router import api_router
from src.app.api.routes.health import router as health_router
from src.app.gateway import load_anthropic
from src.app.services import rag_pipeline

settings = get_settings()
setup_logging(settings.LOG_LEVEL, as_json=settings.ENVIRONMENT != "development")
logger = logging.getLogger("Server")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifecycle management.
    Initializes knowledge base indexing upon server startup.
    """
    # A mistyped SEAL_KEYS stops the server here, not on a writer's first request.
    if get_settings().SEAL_KEYS.get_secret_value():
        get_sealer()
    if address_unknown():
        logger.warning("Only signed-in writers are limited. Set CLIENT_ADDRESS_HEADER=x-vercel-forwarded-for.")
    threading.Thread(target=load_anthropic, daemon=True).start()
    rag_pipeline.initialize()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="Production-ready LLM and RAG starter template with multi-provider failover and intent routing.",
    lifespan=lifespan,
)

# The last one added runs first. CORS has to, or a browser can't read an answer that never got further.
app.add_middleware(Limits)
app.add_middleware(RequestLog)

# -----------------------------------------------------------------------------
# CORS Middleware
# -----------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Retry-After", HEADER],
)


def _without_dict_keys(loc):
    """The names under `resting` are the sender's own text, so the path stops there."""
    return loc[:loc.index("resting") + 1] if "resting" in loc else loc


@app.exception_handler(RequestValidationError)
async def refuse_without_repeating(request: Request, error: RequestValidationError) -> JSONResponse:
    """FastAPI's own 422 sends the input back, and the input may hold a key."""
    return JSONResponse(status_code=422, content={"detail": [
        {"loc": _without_dict_keys(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in error.errors()]})


# Mount root health check (e.g. for container health checks)
app.include_router(health_router)

# Mount central API router under /api
app.include_router(api_router)


@app.get("/", summary="Root index")
async def root():
    """Returns basic service status and documentation link."""
    return {
        "service": settings.APP_NAME,
        "status": "running",
        "docs": "/docs",
        "endpoints": {
            "chat": "/api/chat",
            "fast_prompts": "/api/chat/fast-prompts",
            "health": "/health",
        },
    }
