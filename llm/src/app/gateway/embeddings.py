"""
Embeddings: turns text into vectors, so a story can be searched by meaning.

Which AI does this is the writer's choice, apart from which one writes: Claude has no embeddings at all. Every
vector comes out DIMENSIONS long, so they fit one column. Shorter ones are filled up with zeros, which leaves the
angles between them as they were. Vectors from different models can't be compared, so they travel with a name.
"""

import math
from dataclasses import dataclass
from typing import Dict, List, Literal, Optional, Tuple

import openai

from .deployment import ProviderDeployment
from .error_classifier import InvalidOutputError

DIMENSIONS = 1024
Purpose = Literal["query", "passage"]


@dataclass(frozen=True)
class Embedder:
    model: str
    # Asked for by length where the model can shorten its vectors without losing their sense.
    sized: bool = False
    # Some models were trained to be told what a text is for.
    query: str = ""
    passage: str = ""


EMBEDDERS: Dict[str, Embedder] = {
    "openai": Embedder("text-embedding-3-small", sized=True),
    "gemini": Embedder("gemini-embedding-001", sized=True),
    "mistral": Embedder("mistral-embed"),
    "ollama": Embedder("nomic-embed-text", query="search_query: ", passage="search_document: "),
}


def _shaped(vector: List[float]) -> List[float]:
    if not vector or len(vector) > DIMENSIONS or not all(map(math.isfinite, vector)):
        raise InvalidOutputError(f"A vector of {len(vector)} numbers doesn't fit")
    length = math.sqrt(sum(v * v for v in vector)) or 1.0
    # Shortened vectors have to be brought back to length one. Six digits are more than the column keeps.
    return [round(v / length, 6) for v in vector] + [0.0] * (DIMENSIONS - len(vector))


async def embed(deployment: ProviderDeployment, texts: List[str], purpose: Purpose,
                timeout: float) -> Tuple[List[List[float]], Optional[int]]:
    """A vector for each text, in order, and the tokens they took where the provider says."""
    spec = EMBEDDERS[deployment.provider]
    prefix = spec.query if purpose == "query" else spec.passage
    async with openai.AsyncOpenAI(api_key=deployment.api_key, base_url=deployment.base_url,
                                  timeout=deployment.timeout or timeout, max_retries=0) as client:
        reply = await client.embeddings.create(
            model=deployment.default_model, input=[prefix + t for t in texts], encoding_format="float",
            **({"dimensions": DIMENSIONS} if spec.sized else {}))
    found = sorted(reply.data, key=lambda item: item.index or 0) if all(
        item.index is not None for item in reply.data) else list(reply.data)
    if len(found) != len(texts):
        raise InvalidOutputError("Some texts came back without a vector")
    usage = getattr(reply, "usage", None)
    return [_shaped(item.embedding) for item in found], getattr(usage, "total_tokens", None) or None
