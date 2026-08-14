from fastapi import APIRouter

from app.core.config import settings
from app.schemas.chunk import ChunkRequest, ChunkResponse, ChunkResult
from app.services.chunking import chunk_pages

router = APIRouter()


@router.post("/chunk", response_model=ChunkResponse)
async def chunk_route(payload: ChunkRequest):
    chunk_size = payload.chunk_size or settings.chunk_size
    overlap = payload.overlap if payload.overlap is not None else settings.chunk_overlap

    pages = [{"page_number": p.page_number, "text": p.text} for p in payload.pages]
    chunks = chunk_pages(pages, chunk_size, overlap)

    return ChunkResponse(
        chunks=[
            ChunkResult(
                pageNumber=c["page_number"],
                chunkIndex=c["chunk_index"],
                content=c["content"],
            )
            for c in chunks
        ]
    )
