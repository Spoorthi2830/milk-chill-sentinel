"""FastAPI application factory and production ASGI entry point."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import load_settings
from .database import Database
from .routes import router, translate_domain_errors


def create_app(database_path: str | Path | None = None) -> FastAPI:
    settings = load_settings()
    database = Database(database_path or settings.database_path)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        database.initialize()
        yield

    app = FastAPI(
        title="SmartChill Monitor API",
        description="Local persistence and API service for Smart Milk Chiller sensor data.",
        version="1.0.0",
        lifespan=lifespan,
    )
    app.state.database = database
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )
    app.include_router(router)
    translate_domain_errors(app)
    return app


app = create_app()