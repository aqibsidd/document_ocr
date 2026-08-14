from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class HistoryTurn(BaseModel):
    role: str
    content: str


class AskRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    question: str
    context_chunks: list[str] = Field(default_factory=list, alias="contextChunks")
    history: Optional[list[HistoryTurn]] = None
