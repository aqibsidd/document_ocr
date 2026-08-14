from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class PageInput(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    page_number: int = Field(alias="pageNumber")
    text: str


class ChunkRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    pages: list[PageInput]
    chunk_size: Optional[int] = Field(default=None, alias="chunkSize")
    overlap: Optional[int] = None


class ChunkResult(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    page_number: int = Field(alias="pageNumber")
    chunk_index: int = Field(alias="chunkIndex")
    content: str


class ChunkResponse(BaseModel):
    chunks: list[ChunkResult]
