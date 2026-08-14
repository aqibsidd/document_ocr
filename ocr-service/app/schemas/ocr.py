from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class OcrPageRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    image_path: str = Field(alias="imagePath")
    lang: Optional[str] = None
    preprocess: Optional[bool] = None


class OcrPageResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    text: str
    confidence: float
    word_count: int = Field(alias="wordCount")
