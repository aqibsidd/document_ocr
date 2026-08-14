from fastapi import FastAPI

from app.api.routes import chunk, embed, extract, health, ocr, pdf

app = FastAPI(title="Document OCR Service")

app.include_router(health.router)
app.include_router(pdf.router)
app.include_router(ocr.router)
app.include_router(extract.router)
app.include_router(chunk.router)
app.include_router(embed.router)
