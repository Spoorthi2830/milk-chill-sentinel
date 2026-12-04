"""HTTP routes for device registration, telemetry, runs, alerts, and analytics."""

from __future__ import annotations

import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Body, Depends, Query, Request

from .crud import ConflictError, NotFoundError, Repository
from .schemas import (
    AlertCreate,
    AlertResponse,
    AnalyticsResponse,
    CoolingRunResponse,
    DeviceCreate,
    DeviceResponse,
    HealthResponse,
    Identifier,
    RunStart,
    RunStop,
    SensorReadingCreate,
    SensorReadingResponse,
)


router = APIRouter(prefix="/api")


def repository(request: Request) -> Repository:
    return Repository(request.app.state.database)


Repo = Annotated[Repository, Depends(repository)]


@router.get("/health", response_model=HealthResponse)
def health(repo: Repo) -> dict[str, object]:
    if not repo.database.check():
        raise sqlite3.DatabaseError("Database health check failed.")
    from .crud import _now

    return {"status": "ok", "database": "ok", "timestamp": _now()}


@router.post("/devices", response_model=DeviceResponse, status_code=201)
def register_device(payload: DeviceCreate, repo: Repo) -> dict[str, object]:
    return repo.register_device(payload)


@router.get("/devices", response_model=list[DeviceResponse])
def list_devices(repo: Repo) -> list[dict[str, object]]:
    return repo.list_devices()


@router.post("/readings", response_model=SensorReadingResponse, status_code=201)
def create_reading(payload: SensorReadingCreate, repo: Repo) -> dict[str, object]:
    return repo.create_reading(payload)


@router.get("/readings/latest", response_model=SensorReadingResponse)
def latest_reading(device_id: Identifier, repo: Repo) -> dict[str, object]:
    return repo.latest_reading(device_id)


@router.get("/readings", response_model=list[SensorReadingResponse])
def list_readings(
    repo: Repo,
    device_id: Identifier | None = None,
    run_id: Identifier | None = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, object]]:
    return repo.list_readings(device_id, run_id, limit, offset)


@router.post("/runs/start", response_model=CoolingRunResponse, status_code=201)
def start_run(payload: RunStart, repo: Repo) -> dict[str, object]:
    return repo.create_run(payload)


@router.post("/runs/{run_id}/stop", response_model=CoolingRunResponse)
def stop_run(
    run_id: Identifier,
    repo: Repo,
    payload: Annotated[RunStop | None, Body()] = None,
) -> dict[str, object]:
    return repo.stop_run(run_id, payload or RunStop())


@router.get("/runs", response_model=list[CoolingRunResponse])
def list_runs(
    repo: Repo,
    device_id: Identifier | None = None,
    status: Literal["RUNNING", "COMPLETED", "ABORTED", "FAULT"] | None = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, object]]:
    return repo.list_runs(device_id, status, limit, offset)


@router.get("/runs/{run_id}", response_model=CoolingRunResponse)
def get_run(run_id: Identifier, repo: Repo) -> dict[str, object]:
    return repo.get_run(run_id)


@router.get("/runs/{run_id}/readings", response_model=list[SensorReadingResponse])
def get_run_readings(
    run_id: Identifier,
    repo: Repo,
    limit: Annotated[int, Query(ge=1, le=1000)] = 1000,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, object]]:
    repo.get_run(run_id)
    return repo.list_readings(None, run_id, limit, offset)


@router.post("/alerts", response_model=AlertResponse, status_code=201)
def create_alert(payload: AlertCreate, repo: Repo) -> dict[str, object]:
    return repo.create_alert(payload)


@router.get("/alerts", response_model=list[AlertResponse])
def list_alerts(
    repo: Repo,
    device_id: Identifier | None = None,
    run_id: Identifier | None = None,
    status: Literal["active", "resolved"] | None = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, object]]:
    return repo.list_alerts(device_id, run_id, status, limit, offset)


@router.get("/analytics/{run_id}", response_model=AnalyticsResponse)
def run_analytics(run_id: Identifier, repo: Repo) -> dict[str, object]:
    return repo.analytics(run_id)


def translate_domain_errors(app: object) -> None:
    from fastapi import FastAPI, Request
    from fastapi.responses import JSONResponse

    if not isinstance(app, FastAPI):
        raise TypeError("Expected a FastAPI application.")

    @app.exception_handler(NotFoundError)
    async def not_found_handler(_request: Request, error: NotFoundError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(error)})

    @app.exception_handler(ConflictError)
    async def conflict_handler(_request: Request, error: ConflictError) -> JSONResponse:
        return JSONResponse(status_code=409, content={"detail": str(error)})

    @app.exception_handler(sqlite3.Error)
    async def database_error_handler(_request: Request, _error: sqlite3.Error) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": "Database operation failed; retry later."})