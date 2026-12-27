"""
Chatbot API Endpoints.
Thin route handlers delegating to chat_service.
"""

import logging

from fastapi import APIRouter, HTTPException, status
from src.app.schemas.chat import ChatRequest, ChatResponse, FastPromptsResponse
from src.app.services.chat_service import chat_service

logger = logging.getLogger("Chat")
router = APIRouter(prefix="/chat", tags=["Chatbot"])


@router.get("/fast-prompts", response_model=FastPromptsResponse, summary="Get Product Fast Prompts")
async def get_fast_prompts() -> FastPromptsResponse:
    """
    Returns curated, product-focused fast prompts / suggestion chips for the chatbot UI.
    """
    return chat_service.get_fast_prompts()


@router.post("", response_model=ChatResponse, summary="Chat Completion with Intent Detection & Gateway")
async def chat_endpoint(request: ChatRequest) -> ChatResponse:
    """
    Main Chat Completion Endpoint:
    - Checks intent (bypasses LLM with 0 tokens for conversational greetings/thanks).
    - Performs RAG retrieval for substantive domain questions.
    - Routes domain requests through the LLM Gateway with multi-provider failover.
    """
    try:
        return await chat_service.process_chat(request)
    except Exception as e:
        logger.error("A chat request failed", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Chat Execution Failed: {str(e)}",
        )
