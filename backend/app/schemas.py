"""Validated API request and response models."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    StringConstraints,
    field_validator,
    model_validator,
)


Identifier = Annotated[
    str,
    StringConstraints(strict=True, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$"),
]
FiniteNumber = Annotated[float, Field(strict=True, allow_inf_nan=False)]
NonnegativeNumber = Annotated[FiniteNumber, Field(ge=0)]
HumidityPercent = Annotated[FiniteNumber, Field(ge=0, le=100)]
AlertType = Literal[
    "high-temperature",
    "cooling-trend-warning",
    "cooling-trend-recovery",
    "sensor-timeout",
    "sensor-fault",
    "hot-side-overheating",
    "communication-failure",
]
AlertSeverity = Literal["warning", "critical"]
AlertStatus = Literal["active", "resolved"]
RunStatus = Literal["RUNNING", "COMPLETED", "ABORTED", "FAULT"]
StoppedRunStatus = Literal["COMPLETED", "ABORTED", "FAULT"]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def require_aware_utc(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("Timestamp must include a timezone, such as Z or +00:00.")
    return value.astimezone(timezone.utc)


class ApiModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class DeviceCreate(ApiModel):
    device_id: Identifier
    name: str | None = Field(default=None, max_length=120, strict=True)
    configuration: dict[str, Any] = Field(default_factory=dict)


class DeviceResponse(ApiModel):
    device_id: str
    name: str | None
    configuration: dict[str, Any]
    created_at: datetime


class SensorReadingCreate(ApiModel):
    device_id: Identifier
    run_id: Identifier | None = None
    sequence_id: Annotated[StrictInt, Field(ge=0, le=9_223_372_036_854_775_807)]
    timestamp: datetime
    milk_temperature_c: FiniteNumber
    hot_side_temperature_c: FiniteNumber | None = None
    ambient_temperature_c: FiniteNumber
    humidity_percent: HumidityPercent | None = None
    current_a: NonnegativeNumber | None = None
    cooling_on: StrictBool

    @field_validator("timestamp")
    @classmethod
    def timestamp_must_be_timezone_aware(cls, value: datetime) -> datetime:
        return require_aware_utc(value)


class SensorReadingResponse(ApiModel):
    reading_id: str
    device_id: str
    run_id: str | None
    sequence_id: int
    timestamp: datetime
    milk_temperature_c: float
    hot_side_temperature_c: float | None
    ambient_temperature_c: float
    humidity_percent: float | None
    current_a: float | None
    cooling_on: bool


class RunStart(ApiModel):
    device_id: Identifier
    run_id: Identifier | None = None
    target_temperature_c: FiniteNumber


class RunStop(ApiModel):
    status: StoppedRunStatus = "ABORTED"


class CoolingRunResponse(ApiModel):
    run_id: str
    device_id: str
    status: RunStatus
    started_at: datetime
    ended_at: datetime | None
    target_temperature_c: float
    initial_temperature_c: float | None
    final_temperature_c: float | None
    target_reached_at: datetime | None
    reading_count: int


class AlertCreate(ApiModel):
    device_id: Identifier
    related_run_id: Identifier | None = None
    type: AlertType
    timestamp: datetime = Field(default_factory=utc_now)
    severity: AlertSeverity
    explanation: str = Field(min_length=1, max_length=2000, strict=True)
    status: AlertStatus = "active"
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None
    manually_resolved: StrictBool = False

    @field_validator("timestamp", "acknowledged_at", "resolved_at")
    @classmethod
    def alert_timestamps_must_be_timezone_aware(cls, value: datetime | None) -> datetime | None:
        return require_aware_utc(value) if value is not None else None

    @model_validator(mode="after")
    def resolved_alert_has_resolution_time(self) -> AlertCreate:
        if self.status == "resolved" and self.resolved_at is None:
            raise ValueError("A resolved alert must include resolved_at.")
        if self.status == "active" and self.resolved_at is not None:
            raise ValueError("An active alert cannot include resolved_at.")
        return self


class AlertResponse(ApiModel):
    alert_id: str
    device_id: str
    related_run_id: str | None
    type: AlertType
    timestamp: datetime
    severity: AlertSeverity
    explanation: str
    status: AlertStatus
    acknowledged_at: datetime | None
    resolved_at: datetime | None
    manually_resolved: bool


class AnalyticsResponse(ApiModel):
    run_id: str
    reading_count: int
    sufficient_data: bool
    message: str | None
    starting_temperature_c: float | None
    latest_temperature_c: float | None
    total_temperature_reduction_c: float | None
    cooling_duration_seconds: float | None
    cooling_rate_c_per_minute: float | None
    average_humidity_percent: float | None = None


class HealthResponse(ApiModel):
    status: Literal["ok"]
    database: Literal["ok"]
    timestamp: datetime