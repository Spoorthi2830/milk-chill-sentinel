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

export interface SensorReading {
  id: string;
  runId: string | null;
  timestamp: number;
  milkTemperature: number;
  hotSideTemperature: number | null;
  ambientTemperature: number;
  humidity: number | null;
  currentDraw: number | null;
  coolingOn: boolean;
  sensorConnected: boolean;
  communicationConnected: boolean;
}

export interface CoolingRun {
  id: string;
  deviceId: string;
  status: RunStatus;
  startAt: number;
  endAt: number | null;
  targetReachedAt: number | null;
  initialTemperature: number | null;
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
}