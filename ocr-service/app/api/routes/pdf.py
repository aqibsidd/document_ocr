from fastapi import APIRouter

from app.core.config import settings
from app.schemas.pdf import PageResult, PdfSplitRequest, PdfSplitResponse
from app.services.pdf_split import split_pdf

router = APIRouter()


@router.post("/pdf/split", response_model=PdfSplitResponse)
async def pdf_split(payload: PdfSplitRequest):
    dpi = payload.dpi or settings.pdf_dpi
    pages = split_pdf(payload.pdf_path, payload.out_dir, dpi)
    return PdfSplitResponse(
        pages=[PageResult(pageNumber=p["page_number"], imagePath=p["image_path"]) for p in pages]
    )
