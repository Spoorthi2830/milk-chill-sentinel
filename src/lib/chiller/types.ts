export type RunStatus = "IDLE" | "RUNNING" | "COMPLETED" | "ABORTED" | "FAULT";
export type ScenarioMode =
  | "normal"
  | "slow-cooling"
  | "temperature-rise"
  | "sensor-disconnected"
  | "communication-failure"
  | "cooling-recovery";
export type AlertType =
  | "high-temperature"
  | "cooling-trend-warning"
  | "cooling-trend-recovery"
  | "sensor-timeout"
  | "sensor-fault"
  | "hot-side-overheating"
  | "communication-failure";
export type AlertSeverity = "warning" | "critical";
export type AlertStatus = "active" | "resolved";
export type DataSource = "DEMO" | "LIVE_HTTP";
export type MeasurementSource = DataSource | "TEST";
export type ConnectionStatus = "disconnected" | "connecting" | "connected" | "stale";

export const TARGET_TEMPERATURE_MIN = 12;
export const TARGET_TEMPERATURE_MAX = 15;

export function normalizeTargetTemperature(value: number): number {
  if (!Number.isFinite(value)) return TARGET_TEMPERATURE_MIN;
  return Math.min(TARGET_TEMPERATURE_MAX, Math.max(TARGET_TEMPERATURE_MIN, value));
}

export interface SensorReading {
  id: string;
  runId: string | null;
  timestamp: number;
  milkTemperature: number;
  hotSideTemperature: number;
  ambientTemperature: number;
  currentDraw: number;
  coolingOn: boolean;
  sensorConnected: boolean;
  communicationConnected: boolean;
  source?: MeasurementSource;
  sequenceId?: number;
}

export interface CoolingRun {
  id: string;
  deviceId: string;
  status: RunStatus;
  startAt: number;
  endAt: number | null;
  targetReachedAt: number | null;
  initialTemperature: number;
  finalTemperature: number | null;
  targetTemperature: number;
  readings: SensorReading[];
  alertCount: number;
}

export interface ChillerAlert {
  id: string;
  type: AlertType;
  timestamp: number;
  severity: AlertSeverity;
  explanation: string;
  relatedRunId: string | null;
  status: AlertStatus;
  acknowledgedAt: number | null;
  resolvedAt: number | null;
  manuallyResolved: boolean;
}

export interface ChillerSettings {
  deviceId: string;
  targetTemperature: number;
  warningThreshold: number;
  coolingFailureThreshold: number;
  sensorTimeoutSeconds: number;
  updateIntervalSeconds: number;
  dataSource: DataSource;
  apiBaseUrl: string;
}

export interface ChillerState {
  version: 1;
  settings: ChillerSettings;
  readings: SensorReading[];
  runs: CoolingRun[];
  alerts: ChillerAlert[];
  mode: ScenarioMode;
  activeRunId: string | null;
  sensorLastSeenAt: number;
  lastConnectionCheckAt: number;
  trendFailureWindows: number;
  trendRecoveryWindows: number;
  liveReadings: SensorReading[];
  liveRuns: CoolingRun[];
  liveAlerts: ChillerAlert[];
  liveActiveRunId: string | null;
}