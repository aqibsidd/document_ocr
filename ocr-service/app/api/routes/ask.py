import json

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.schemas.ask import AskRequest
from app.services.llm import get_chat_model

router = APIRouter()

# Same framing rule as chains.py: the retrieved chunks ARE real document
# content the model has full access to, and it must answer from them only.
_CONTEXT_FRAMING = (
    "The context below is text retrieved from the user's own uploaded "
    "documents. It IS real, readable content you have full access to — "
    "never say you cannot access files or attachments. Answer using ONLY "
    "the context provided. If the context does not contain the answer, say "
    "so plainly; never invent an answer that isn't supported by the context."
)


def _build_prompt(question: str, context_chunks: list[str], history) -> str:
    context_text = "\n\n---\n\n".join(context_chunks)

    history_text = ""
    if history:
        turns = [f"{t.role}: {t.content}" for t in history[-6:]]
        history_text = "Conversation so far:\n" + "\n".join(turns) + "\n\n"

    return f"""{_CONTEXT_FRAMING}

{history_text}Context:
---
{context_text}
---

Question: {question}
Answer:"""


@router.post("/ask")
async def ask_route(payload: AskRequest):
    prompt = _build_prompt(payload.question, payload.context_chunks, payload.history)
    llm = get_chat_model()

    async def token_stream():
        async for chunk in llm.astream(prompt):
            token = getattr(chunk, "content", "")
            if token:
                yield f"data: {json.dumps({'type': 'token', 'token': token})}\n\n"

    return StreamingResponse(token_stream(), media_type="text/event-stream")
