from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class PdfSplitRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    pdf_path: str = Field(alias="pdfPath")
    out_dir: str = Field(alias="outDir")
    dpi: Optional[int] = None


class PageResult(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    page_number: int = Field(alias="pageNumber")
    image_path: str = Field(alias="imagePath")


class PdfSplitResponse(BaseModel):
    pages: list[PageResult]
