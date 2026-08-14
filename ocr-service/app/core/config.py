from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# app/core/config.py -> core -> app -> ocr-service -> repo root
REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    ocr_port: int = 8000
    ocr_engine: str = "tesseract"
    tesseract_lang: str = "eng"
    pdf_dpi: int = 200
    ollama_base_url: str = "http://localhost:11434"
    ollama_chat_model: str = "llama3.2"
    ollama_embed_model: str = "nomic-embed-text"
    embed_dim: int = 768
    chunk_size: int = 1000
    chunk_overlap: int = 150
    retrieve_top_k: int = 6

    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()
