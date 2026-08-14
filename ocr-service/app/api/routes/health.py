import subprocess

import httpx
from fastapi import APIRouter

from app.core.config import settings

router = APIRouter()


def _tesseract_version() -> str:
    try:
        result = subprocess.run(
            ["tesseract", "--version"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        first_line = result.stdout.splitlines()[0] if result.stdout else ""
        # "tesseract 5.5.3" -> "5.5.3"
        return first_line.replace("tesseract", "").strip()
    except Exception:
        return ""


async def _ollama_reachable() -> bool:
    try:
        async with httpx.AsyncClient(timeout=3) as client:
            resp = await client.get(f"{settings.ollama_base_url}/api/tags")
            return resp.status_code == 200
    except Exception:
        return False


@router.get("/health")
async def health():
    tesseract_version = _tesseract_version()
    ollama_reachable = await _ollama_reachable()
    return {
        "ok": True,
        "tesseractVersion": tesseract_version,
        "ollamaReachable": ollama_reachable,
    }
