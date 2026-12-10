import type {
  AlertSeverity,
  AlertStatus,
  AlertType,
  ChillerAlert,
  CoolingRun,
  RunStatus,
  SensorReading,
} from "./types";

export interface BackendSnapshot {
  latestReading: SensorReading | null;
  readings: SensorReading[];
  runs: CoolingRun[];
  alerts: ChillerAlert[];
}

export interface ChillerApiAdapter {
  testConnection(signal?: AbortSignal): Promise<void>;
  ensureDevice(deviceId: string, signal?: AbortSignal): Promise<void>;
  getLatestReading(deviceId: string, signal?: AbortSignal): Promise<SensorReading | null>;
  getSnapshot(deviceId: string, signal?: AbortSignal): Promise<BackendSnapshot>;
  startRun(deviceId: string, targetTemperature: number): Promise<CoolingRun>;
  stopRun(runId: string, status: "COMPLETED" | "ABORTED" | "FAULT"): Promise<CoolingRun>;
  getRunDetails(runId: string, signal?: AbortSignal): Promise<CoolingRun>;
}

class ChillerApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ChillerApiError";
  }
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`The backend returned an invalid ${label}.`);
  }
  return value as Record<string, unknown>;
}

function stringField(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`The backend response is missing ${field}.`);
  }
  return value;
}

function nullableStringField(value: unknown, field: string): string | null {
  if (value === null) return null;
  return stringField(value, field);
}

function numberField(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`The backend response contains an invalid ${field}.`);
  }
  return value;
}

function nullableNumberField(value: unknown, field: string): number | null {
  return value === null ? null : numberField(value, field);
}

function booleanField(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`The backend response contains an invalid ${field}.`);
  }
  return value;
}

function timestampField(value: unknown, field: string): number {
  const timestamp = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(timestamp)) {
    throw new Error(`The backend response contains an invalid ${field}.`);
  }
  return timestamp;
}

function nullableTimestampField(value: unknown, field: string): number | null {
  return value === null ? null : timestampField(value, field);
}

function parseRunStatus(value: unknown): RunStatus {
  if (value === "RUNNING" || value === "COMPLETED" || value === "ABORTED" || value === "FAULT") {
    return value;
  }
  throw new Error("The backend response contains an invalid run status.");
}

function parseAlertType(value: unknown): AlertType {
  const alertTypes: AlertType[] = [
    "high-temperature",
    "cooling-trend-warning",
    "cooling-trend-recovery",
    "sensor-timeout",
    "sensor-fault",
    "hot-side-overheating",
    "communication-failure",
  ];
  if (typeof value === "string" && alertTypes.includes(value as AlertType)) return value as AlertType;
  throw new Error("The backend response contains an invalid alert type.");
}

function mapReading(value: unknown): SensorReading {
  const item = record(value, "sensor reading");
  return {
    id: stringField(item["reading_id"], "reading_id"),
    runId: nullableStringField(item["run_id"], "run_id"),
    timestamp: timestampField(item["timestamp"], "timestamp"),
    milkTemperature: numberField(item["milk_temperature_c"], "milk_temperature_c"),
    hotSideTemperature: nullableNumberField(item["hot_side_temperature_c"] ?? null, "hot_side_temperature_c"),
    ambientTemperature: numberField(item["ambient_temperature_c"], "ambient_temperature_c"),
    humidity: nullableNumberField(item["humidity_percent"] ?? null, "humidity_percent"),
    currentDraw: nullableNumberField(item["current_a"] ?? null, "current_a"),
    coolingOn: booleanField(item["cooling_on"], "cooling_on"),
    sensorConnected: true,
    communicationConnected: true,
  };
}

function mapRun(value: unknown, readings: SensorReading[] = [], alertCount = 0): CoolingRun {
  const item = record(value, "cooling run");
  const run: CoolingRun = {
    id: stringField(item["run_id"], "run_id"),
    deviceId: stringField(item["device_id"], "device_id"),
    status: parseRunStatus(item["status"]),
    startAt: timestampField(item["started_at"], "started_at"),
    endAt: nullableTimestampField(item["ended_at"], "ended_at"),
    targetReachedAt: nullableTimestampField(item["target_reached_at"], "target_reached_at"),
    initialTemperature: nullableNumberField(item["initial_temperature_c"], "initial_temperature_c"),
    finalTemperature: nullableNumberField(item["final_temperature_c"], "final_temperature_c"),
    targetTemperature: numberField(item["target_temperature_c"], "target_temperature_c"),
    readings,
    alertCount,
  };
  return run;
}

function mapAlert(value: unknown): ChillerAlert {
  const item = record(value, "alert");
  const severity = item["severity"];
  const status = item["status"];
  if (severity !== "warning" && severity !== "critical") {
    throw new Error("The backend response contains an invalid alert severity.");
  }
  if (status !== "active" && status !== "resolved") {
    throw new Error("The backend response contains an invalid alert status.");
  }
  return {
    id: stringField(item["alert_id"], "alert_id"),
    type: parseAlertType(item["type"]),
    timestamp: timestampField(item["timestamp"], "timestamp"),
    severity: severity as AlertSeverity,
    explanation: stringField(item["explanation"], "explanation"),
    relatedRunId: nullableStringField(item["related_run_id"], "related_run_id"),
    status: status as AlertStatus,
    acknowledgedAt: nullableTimestampField(item["acknowledged_at"], "acknowledged_at"),
    resolvedAt: nullableTimestampField(item["resolved_at"], "resolved_at"),
    manuallyResolved: booleanField(item["manually_resolved"], "manually_resolved"),
  };
}

function objectArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`The backend returned an invalid ${label} list.`);
  return value;
}

function apiBase(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error("Enter a backend address beginning with http:// or https://.");
  }
  return base;
}

/** An explicit DTO adapter for the standalone FastAPI service; it never creates readings. */
export function createChillerHttpAdapter(baseUrl: string, fetcher: typeof fetch = fetch): ChillerApiAdapter {
  const base = apiBase(baseUrl);

  async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
    const response = await fetcher(`${base}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...Object.fromEntries(new Headers(init?.headers).entries()),
      },
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const errorBody = typeof body === "object" && body !== null && !Array.isArray(body)
        ? body as Record<string, unknown>
        : null;
      const detail = errorBody?.["detail"];
      const message = typeof detail === "string" ? detail : `Backend request failed (${response.status}).`;
      throw new ChillerApiError(message, response.status);
    }
    return body;
  }

  function get(path: string, signal?: AbortSignal): Promise<unknown> {
    return requestJson(path, { method: "GET", ...(signal ? { signal } : {}) });
  }

  function post(path: string, payload: Record<string, unknown>): Promise<unknown> {
    return requestJson(path, { method: "POST", body: JSON.stringify(payload) });
  }

  async function listDevices(): Promise<unknown[]> {
    return objectArray(await get("/api/devices"), "device");
  }

  return {
    async testConnection(signal) {
      const health = record(await get("/api/health", signal), "health check");
      if (health["status"] !== "ok" || health["database"] !== "ok") {
        throw new Error("The backend responded, but its health check was unsuccessful.");
      }
    },

    async ensureDevice(deviceId, signal) {
      const existing = await listDevices();
      if (existing.some((item) => record(item, "device")["device_id"] === deviceId)) return;
      try {
        await requestJson("/api/devices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            device_id: deviceId,
            name: "Smart Milk Chiller",
            configuration: { registered_by: "dashboard" },
          }),
          ...(signal ? { signal } : {}),
        });
      } catch (error) {
        if (!(error instanceof ChillerApiError) || error.status !== 409) throw error;
        const afterConflict = await listDevices();
        if (!afterConflict.some((item) => record(item, "device")["device_id"] === deviceId)) throw error;
      }
    },

    async getLatestReading(deviceId, signal) {
      try {
        return mapReading(await get(`/api/readings/latest?device_id=${encodeURIComponent(deviceId)}`, signal));
      } catch (error) {
        if (error instanceof ChillerApiError && error.status === 404) return null;
        throw error;
      }
    },

    async getSnapshot(deviceId, signal) {
      const query = new URLSearchParams({ device_id: deviceId, limit: "1000", offset: "0" });
      const deviceQuery = encodeURIComponent(deviceId);
      const [rawLatest, rawReadings, rawRuns, rawAlerts] = await Promise.all([
        get(`/api/readings/latest?device_id=${deviceQuery}`, signal).catch((error: unknown) => {
          if (error instanceof ChillerApiError && error.status === 404) return null;
          throw error;
        }),
        get(`/api/readings?${query.toString()}`, signal),
        get(`/api/runs?device_id=${deviceQuery}&limit=1000&offset=0`, signal),
        get(`/api/alerts?device_id=${deviceQuery}&limit=1000&offset=0`, signal),
      ]);
      const latestReading = rawLatest === null ? null : mapReading(rawLatest);
      const readingsById = new Map(
        objectArray(rawReadings, "reading").map((reading) => {
          const mapped = mapReading(reading);
          return [mapped.id, mapped] as const;
        }),
      );
      if (latestReading) readingsById.set(latestReading.id, latestReading);
      const readings = [...readingsById.values()].sort((left, right) => left.timestamp - right.timestamp);
      const alerts = objectArray(rawAlerts, "alert").map(mapAlert);
      const rawRunList = objectArray(rawRuns, "run");
      const runs = rawRunList.map((rawRun) => {
        const runId = stringField(record(rawRun, "cooling run")["run_id"], "run_id");
        return mapRun(
          rawRun,
          readings.filter((reading) => reading.runId === runId),
          alerts.filter((alert) => alert.relatedRunId === runId).length,
        );
      });
      return { latestReading, readings, runs, alerts };
    },

    async startRun(deviceId, targetTemperature) {
      return mapRun(await post("/api/runs/start", {
        device_id: deviceId,
        target_temperature_c: targetTemperature,
      }));
    },

    async stopRun(runId, status) {
      return mapRun(await post(`/api/runs/${encodeURIComponent(runId)}/stop`, { status }));
    },

    async getRunDetails(runId, signal) {
      const encodedId = encodeURIComponent(runId);
      const query = new URLSearchParams({ limit: "1000", offset: "0" });
      const [rawRun, rawReadings] = await Promise.all([
        get(`/api/runs/${encodedId}`, signal),
        get(`/api/runs/${encodedId}/readings?${query.toString()}`, signal),
      ]);
      return mapRun(rawRun, objectArray(rawReadings, "reading").map(mapReading));
    },
  };
}