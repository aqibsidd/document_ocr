from fastapi import APIRouter

from app.schemas.embed import EmbedRequest, EmbedResponse
from app.services.llm import get_embeddings_model

router = APIRouter()


@router.post("/embed", response_model=EmbedResponse)
async def embed_route(payload: EmbedRequest):
    model = get_embeddings_model()
    vectors = model.embed_documents(payload.texts)
    dim = len(vectors[0]) if vectors else 0
    return EmbedResponse(embeddings=vectors, dim=dim)
