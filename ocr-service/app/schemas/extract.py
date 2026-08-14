from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class ExtractFieldsRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    text: str
    doc_type: Optional[str] = Field(default=None, alias="docType")


class FieldResult(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    key: str
    value: Optional[str] = None
    confidence: float
    source_page: Optional[int] = Field(default=None, alias="sourcePage")


class ExtractFieldsResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    doc_type: str = Field(alias="docType")
    fields: list[FieldResult]
