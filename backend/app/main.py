from pathlib import Path
import json

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = PROJECT_ROOT / "data" / "seed" / "anime_catalog.json"

app = FastAPI(
    title="VyukAnimeTube API",
    description="Anime discovery and recommendation platform",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "name": "VyukAnimeTube",
        "message": "Welcome to the VyukAnimeTube API",
        "version": "0.1.0",
    }


@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "service": "VyukAnimeTube API",
    }


@app.get("/api/v1/catalog")
def get_catalog():
    if not CATALOG_PATH.exists():
        return {"count": 0, "anime": []}

    with CATALOG_PATH.open("r", encoding="utf-8") as file:
        anime = json.load(file)

    return {
        "count": len(anime),
        "anime": anime,
    }
