from functools import lru_cache

from langchain_ollama import ChatOllama, OllamaEmbeddings

from app.core.config import settings


@lru_cache
def get_chat_model(temperature: float = 0.0) -> ChatOllama:
    return ChatOllama(
        base_url=settings.ollama_base_url,
        model=settings.ollama_chat_model,
        temperature=temperature,
    )


@lru_cache
def get_embeddings_model() -> OllamaEmbeddings:
    return OllamaEmbeddings(
        base_url=settings.ollama_base_url,
        model=settings.ollama_embed_model,
    )
