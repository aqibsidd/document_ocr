import json

from app.services.llm import get_chat_model

# Field sets per PROJECT_SPEC section 6.
FIELD_SETS = {
    "invoice": [
        "invoice_number", "invoice_date", "due_date", "vendor_name",
        "vendor_address", "customer_name", "subtotal", "tax", "total", "currency",
    ],
    "receipt": [
        "merchant_name", "transaction_date", "total", "tax", "payment_method", "currency",
    ],
    "id_card": [
        "full_name", "document_number", "date_of_birth", "expiry_date",
        "issuing_authority", "nationality",
    ],
    "contract": [
        "title", "parties", "effective_date", "term", "governing_law", "total_value",
    ],
    "other": ["title", "date", "summary", "key_entities"],
}

DOC_TYPES = list(FIELD_SETS.keys())

# Every prompt gets this framing: the OCR text IS the document. Local 3B
# models otherwise tend to answer "I can't access files/attachments".
_CONTEXT_FRAMING = (
    "The text below is OCR output extracted from a scanned document the user "
    "uploaded. It IS the actual, real content of that document — treat it as "
    "readable text you have full access to. Never say you cannot access files "
    "or attachments; you are not being asked to fetch anything, only to read "
    "the text already given to you below."
)


def _extract_json(raw: str) -> dict:
    """Pull the first balanced {...} object out of raw model output."""
    start = raw.find("{")
    if start == -1:
        raise ValueError("no JSON object found in model output")
    depth = 0
    for i in range(start, len(raw)):
        if raw[i] == "{":
            depth += 1
        elif raw[i] == "}":
            depth -= 1
            if depth == 0:
                return json.loads(raw[start : i + 1])
    raise ValueError("unbalanced JSON object in model output")


def _invoke_json(prompt: str) -> dict:
    """Invoke the chat model and parse strict JSON, with one retry on
    parse failure (per PROJECT_SPEC section 6)."""
    llm = get_chat_model()
    response = llm.invoke(prompt)
    raw = getattr(response, "content", str(response))
    try:
        return _extract_json(raw)
    except (ValueError, json.JSONDecodeError):
        retry_prompt = (
            prompt
            + "\n\nYour previous response was not valid JSON. Respond with "
            + "ONLY a single valid JSON object and nothing else — no markdown "
            + "fences, no explanation."
        )
        response2 = llm.invoke(retry_prompt)
        raw2 = getattr(response2, "content", str(response2))
        return _extract_json(raw2)  # let this raise if still invalid


def classify_doc_type(text: str) -> str:
    prompt = f"""{_CONTEXT_FRAMING}

Classify the document into exactly one of these categories: {", ".join(DOC_TYPES)}.

Respond with ONLY a JSON object of the form {{"docType": "<category>"}}.

Document text:
---
{text[:4000]}
---
"""
    result = _invoke_json(prompt)
    doc_type = result.get("docType")
    return doc_type if doc_type in DOC_TYPES else "other"


def extract_fields(text: str, doc_type: str) -> list[dict]:
    if doc_type not in FIELD_SETS:
        doc_type = "other"
    keys = FIELD_SETS[doc_type]

    prompt = f"""{_CONTEXT_FRAMING}

Extract exactly these fields from the document: {", ".join(keys)}.

For any field you cannot find in the text, use value null and confidence 0.
Never guess a value. Never omit a field from your response.

Respond with ONLY a JSON object of this exact shape:
{{"fields": {{"<key>": {{"value": <string or null>, "confidence": <number 0 to 1>}}, ...}}}}

Document text:
---
{text[:8000]}
---
"""
    result = _invoke_json(prompt)
    raw_fields = result.get("fields")
    if not isinstance(raw_fields, dict):
        raw_fields = {}

    fields = []
    for key in keys:
        entry = raw_fields.get(key)
        value = None
        confidence = 0.0

        if isinstance(entry, dict):
            value = entry.get("value")
            try:
                confidence = float(entry.get("confidence", 0) or 0)
            except (TypeError, ValueError):
                confidence = 0.0

        if value is None or (isinstance(value, str) and not value.strip()):
            value = None
            confidence = 0.0
        else:
            value = str(value)

        fields.append({
            "key": key,
            "value": value,
            "confidence": confidence,
            "source_page": None,
        })
    return fields
