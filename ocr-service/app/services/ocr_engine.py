from abc import ABC, abstractmethod

import pytesseract
from PIL import Image, ImageOps

from app.core.config import settings

MIN_LONG_EDGE = 1500


class OcrEngine(ABC):
    @abstractmethod
    def ocr_image(self, image_path: str, lang: str, preprocess: bool) -> dict:
        """Return {"text": str, "confidence": float, "word_count": int}."""


def preprocess_image(image: Image.Image) -> Image.Image:
    image = image.convert("L")  # grayscale
    image = ImageOps.autocontrast(image)

    long_edge = max(image.size)
    if long_edge < MIN_LONG_EDGE:
        scale = MIN_LONG_EDGE / long_edge
        new_size = (round(image.width * scale), round(image.height * scale))
        image = image.resize(new_size, Image.LANCZOS)

    return image


class TesseractEngine(OcrEngine):
    def ocr_image(self, image_path: str, lang: str, preprocess: bool) -> dict:
        image = Image.open(image_path)
        if preprocess:
            image = preprocess_image(image)

        text = pytesseract.image_to_string(image, lang=lang)

        data = pytesseract.image_to_data(image, lang=lang, output_type=pytesseract.Output.DICT)
        confidences = [float(c) for c in data["conf"] if float(c) >= 0]
        words = [w for w in data["text"] if w and w.strip()]

        confidence = sum(confidences) / len(confidences) if confidences else 0.0

        return {
            "text": text.strip(),
            "confidence": confidence,
            "word_count": len(words),
        }


# Registry keyed by OCR_ENGINE so a different engine (PaddleOCR, a vision
# model) can be added later without touching any caller of get_engine().
_ENGINES = {
    "tesseract": TesseractEngine,
}


def get_engine() -> OcrEngine:
    engine_cls = _ENGINES.get(settings.ocr_engine, TesseractEngine)
    return engine_cls()
