from fastapi import APIRouter

from app.schemas.extract import ExtractFieldsRequest, ExtractFieldsResponse, FieldResult
from app.services.chains import classify_doc_type, extract_fields

router = APIRouter()


@router.post("/extract/fields", response_model=ExtractFieldsResponse)
async def extract_fields_route(payload: ExtractFieldsRequest):
    doc_type = payload.doc_type or classify_doc_type(payload.text)
    fields = extract_fields(payload.text, doc_type)

    return ExtractFieldsResponse(
        docType=doc_type,
        fields=[
            FieldResult(
                key=f["key"],
                value=f["value"],
                confidence=f["confidence"],
                sourcePage=f["source_page"],
            )
            for f in fields
        ],
    )
