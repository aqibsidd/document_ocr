from fastapi import FastAPI

from app.api.routes import health, pdf

app = FastAPI(title="Document OCR Service")

app.include_router(health.router)
app.include_router(pdf.router)
