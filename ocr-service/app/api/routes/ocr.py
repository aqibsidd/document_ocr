from fastapi import APIRouter

from app.core.config import settings
from app.schemas.ocr import OcrPageRequest, OcrPageResponse
from app.services.ocr_engine import get_engine

router = APIRouter()


@router.post("/ocr/page", response_model=OcrPageResponse)
async def ocr_page(payload: OcrPageRequest):
    lang = payload.lang or settings.tesseract_lang
    preprocess = payload.preprocess if payload.preprocess is not None else True

    engine = get_engine()
    result = engine.ocr_image(payload.image_path, lang, preprocess)

    return OcrPageResponse(
        text=result["text"],
        confidence=result["confidence"],
        wordCount=result["word_count"],
    )
