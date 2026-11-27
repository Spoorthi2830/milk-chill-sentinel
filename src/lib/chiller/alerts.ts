import type {
  AlertSeverity,
  AlertType,
  ChillerAlert,
  SensorReading,
} from "./types";

export const TREND_WINDOW_SIZE = 6;
export const FAILURE_CONFIRMATION_WINDOWS = 2;
export const RECOVERY_CONFIRMATION_WINDOWS = 2;

export interface TrendCounters {
  failureWindows: number;
  recoveryWindows: number;
}

export interface TrendEvaluation {
  counters: TrendCounters;
  event: "failure" | "recovery" | null;
}

export function calculateWindowDrop(readings: SensorReading[]): number | null {
  if (readings.length !== TREND_WINDOW_SIZE) return null;
  const first = readings[0];
  const last = readings[TREND_WINDOW_SIZE - 1];
  if (!first || !last) return null;
  return first.milkTemperature - last.milkTemperature;
}

export function evaluateTrendWindow(
  readings: SensorReading[],
  counters: TrendCounters,
  warningIsActive: boolean,
  minimumCoolingDrop: number,
): TrendEvaluation {
  const drop = calculateWindowDrop(readings);
  if (drop === null) return { counters, event: null };

  if (warningIsActive) {
    const recoveryWindows =
      drop >= minimumCoolingDrop ? counters.recoveryWindows + 1 : 0;
    if (recoveryWindows >= RECOVERY_CONFIRMATION_WINDOWS) {
      return {
        counters: { failureWindows: 0, recoveryWindows: 0 },
        event: "recovery",
      };
    }
    return {
      counters: { failureWindows: 0, recoveryWindows },
      event: null,
    };
  }

  const failureWindows =
    drop < minimumCoolingDrop ? counters.failureWindows + 1 : 0;
  if (failureWindows >= FAILURE_CONFIRMATION_WINDOWS) {
    return {
      counters: { failureWindows: 0, recoveryWindows: 0 },
      event: "failure",
    };
  }
  return {
    counters: { failureWindows, recoveryWindows: 0 },
    event: null,
  };
}

export function isSensorTimedOut(
  now: number,
  lastSensorReadingAt: number,
  timeoutSeconds: number,
): boolean {
  return now - lastSensorReadingAt >= timeoutSeconds * 1000;
}

export function syncConditionAlert(
  alerts: ChillerAlert[],
  input: {
    type: AlertType;
    active: boolean;
    now: number;
    severity: AlertSeverity;
    explanation: string;
    runId: string | null;
  },
): { alerts: ChillerAlert[]; added: ChillerAlert | null } {
  const activeAlert = alerts.find(
    (alert) => alert.type === input.type && alert.status === "active",
  );
  const manuallyResolved = alerts.some(
    (alert) => alert.type === input.type && alert.manuallyResolved,
  );

  if (!input.active) {
    return {
      alerts: alerts.map((alert) =>
        alert.type === input.type &&
        (alert.status === "active" || alert.manuallyResolved)
          ? {
              ...alert,
              status: "resolved",
              manuallyResolved: false,
              resolvedAt: alert.resolvedAt ?? input.now,
            }
          : alert,
      ),
      added: null,
    };
  }

  if (activeAlert || manuallyResolved) return { alerts, added: null };

  const added: ChillerAlert = {
    id: `${input.type}-${input.now}-${Math.random().toString(36).slice(2, 7)}`,
    type: input.type,
    timestamp: input.now,
    severity: input.severity,
    explanation: input.explanation,
    relatedRunId: input.runId,
    status: "active",
    acknowledgedAt: null,
    resolvedAt: null,
    manuallyResolved: false,
  };
  return { alerts: [added, ...alerts], added };
}

export function createRecoveryAlert(
  now: number,
  runId: string | null,
): ChillerAlert {
  return {
    id: `cooling-trend-recovery-${now}-${Math.random().toString(36).slice(2, 7)}`,
    type: "cooling-trend-recovery",
    timestamp: now,
    severity: "warning",
    explanation: "Cooling trend recovered across two consecutive six-reading windows.",
    relatedRunId: runId,
    status: "resolved",
    acknowledgedAt: null,
    resolvedAt: now,
    manuallyResolved: false,
  };
}