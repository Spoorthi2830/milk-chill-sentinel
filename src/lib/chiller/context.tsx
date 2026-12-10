import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  createRecoveryAlert,
  evaluateTrendWindow,
  isSensorTimedOut,
  syncConditionAlert,
  TREND_WINDOW_SIZE,
} from "./alerts";
import type { SensorDataProvider } from "./data-provider";
import { createChillerHttpAdapter, type BackendSnapshot } from "./api";
import {
  DEFAULT_INTEGRATION_SETTINGS,
  readIntegrationSettings,
  writeIntegrationSettings,
  type DataMode,
  type IntegrationSettings,
} from "./integration-storage";
import { simulatorProvider } from "./simulator";
import { readDemoState, writeDemoState } from "./storage";
import type {
  AlertType,
  ChillerAlert,
  ChillerSettings,
  ChillerState,
  CoolingRun,
  ScenarioMode,
  SensorReading,
} from "./types";

const DEFAULT_SETTINGS: ChillerSettings = {
  deviceId: "SMC-ESP32-014",
  targetTemperature: 4,
  warningThreshold: 6,
  coolingFailureThreshold: 0.08,
  sensorTimeoutSeconds: 20,
  updateIntervalSeconds: 5,
};

function makeReading(
  runId: string,
  timestamp: number,
  milkTemperature: number,
  coolingOn: boolean,
  settings: ChillerSettings,
): SensorReading {
  return {
    id: `SIM-${runId}-${timestamp}`,
    runId,
    timestamp,
    milkTemperature,
    hotSideTemperature: coolingOn ? 34.1 : 25.9,
    ambientTemperature: 19.4,
    humidity: 62.0,
    currentDraw: coolingOn ? 4.12 : 0.12,
    coolingOn,
    sensorConnected: true,
    communicationConnected: true,
  };
}

function buildSeedRun(
  id: string,
  startAt: number,
  endAt: number,
  initialTemperature: number,
  finalTemperature: number,
  targetTemperature: number,
  status: CoolingRun["status"],
  settings: ChillerSettings,
  count: number,
): CoolingRun {
  const readings = Array.from({ length: count }, (_, index) => {
    const fraction = count > 1 ? index / (count - 1) : 1;
    const temperature =
      initialTemperature + (finalTemperature - initialTemperature) * fraction;
    const timestamp = startAt + ((endAt - startAt) * index) / Math.max(1, count - 1);
    return makeReading(
      id,
      timestamp,
      Number(temperature.toFixed(2)),
      temperature > targetTemperature,
      settings,
    );
  });
  return {
    id,
    deviceId: settings.deviceId,
    status,
    startAt,
    endAt: status === "RUNNING" ? null : endAt,
    targetReachedAt: status === "COMPLETED" ? endAt : null,
    initialTemperature,
    finalTemperature,
    targetTemperature,
    readings,
    alertCount: status === "COMPLETED" ? 1 : 1,
  };
}

function makeSeedAlert(input: {
  id: string;
  type: AlertType;
  timestamp: number;
  explanation: string;
  runId: string;
  active: boolean;
}): ChillerAlert {
  return {
    ...input,
    severity: "warning",
    relatedRunId: input.runId,
    status: input.active ? "active" : "resolved",
    acknowledgedAt: input.active ? null : input.timestamp + 18_000,
    resolvedAt: input.active ? null : input.timestamp + 45_000,
    manuallyResolved: false,
  };
}

export function createInitialState(now = Date.now()): ChillerState {
  const settings = { ...DEFAULT_SETTINGS };
  const previousRun = buildSeedRun(
    "RUN-DEMO-001",
    now - 75 * 60_000,
    now - 64 * 60_000,
    8.2,
    3.9,
    settings.targetTemperature,
    "COMPLETED",
    settings,
    18,
  );
  const currentRun = buildSeedRun(
    "RUN-DEMO-002",
    now - 6 * 60_000,
    now,
    8.3,
    6.35,
    settings.targetTemperature,
    "RUNNING",
    settings,
    36,
  );
  const alerts = [
    makeSeedAlert({
      id: "ALERT-DEMO-001",
      type: "cooling-trend-recovery",
      timestamp: previousRun.endAt ?? now - 64 * 60_000,
      explanation: "Cooling trend recovered across two consecutive six-reading windows.",
      runId: previousRun.id,
      active: false,
    }),
    makeSeedAlert({
      id: "ALERT-DEMO-002",
      type: "high-temperature",
      timestamp: now - 28_000,
      explanation: `Milk temperature is above the ${settings.warningThreshold.toFixed(1)}°C demonstration warning threshold.`,
      runId: currentRun.id,
      active: true,
    }),
  ];
  return {
    version: 1,
    settings,
    readings: [...previousRun.readings, ...currentRun.readings],
    runs: [currentRun, previousRun],
    alerts,
    mode: "normal",
    activeRunId: currentRun.id,
    sensorLastSeenAt: now,
    lastConnectionCheckAt: now,
    trendFailureWindows: 0,
    trendRecoveryWindows: 0,
  };
}

function findActiveRun(state: ChillerState): CoolingRun | undefined {
  if (!state.activeRunId) return undefined;
  return state.runs.find((run) => run.id === state.activeRunId && run.status === "RUNNING");
}

function updateCondition(
  alerts: ChillerAlert[],
  type: AlertType,
  active: boolean,
  now: number,
  runId: string | null,
  explanation: string,
  severity: "warning" | "critical" = "warning",
): { alerts: ChillerAlert[]; added: ChillerAlert | null } {
  return syncConditionAlert(alerts, { type, active, now, runId, explanation, severity });
}

function refreshRunAlertCounts(runs: CoolingRun[], alerts: ChillerAlert[]): CoolingRun[] {
  return runs.map((run) => ({
    ...run,
    alertCount: alerts.filter((alert) => alert.relatedRunId === run.id).length,
  }));
}

function applyRunReading(
  runs: CoolingRun[],
  runId: string,
  reading: SensorReading,
  status: CoolingRun["status"],
  now: number,
): CoolingRun[] {
  return runs.map((run) =>
    run.id === runId
      ? {
          ...run,
          readings: [...run.readings, reading],
          finalTemperature: reading.milkTemperature,
          status,
          endAt: status === "RUNNING" ? null : now,
          targetReachedAt:
            status === "COMPLETED" ? now : run.targetReachedAt,
        }
      : run,
  );
}

export function advanceDemo(
  state: ChillerState,
  now: number,
  provider: SensorDataProvider = simulatorProvider,
): ChillerState {
  const run = findActiveRun(state);
  const runId = run?.id ?? null;
  let alerts = state.alerts;
  let runs = state.runs;
  let activeRunId = state.activeRunId;
  let sensorLastSeenAt = state.sensorLastSeenAt;
  let failureWindows = state.trendFailureWindows;
  let recoveryWindows = state.trendRecoveryWindows;

  const communication = updateCondition(
    alerts,
    "communication-failure",
    state.mode === "communication-failure",
    now,
    runId,
    "The demo API connection is unavailable; no new readings are being received.",
    "critical",
  );
  alerts = communication.alerts;

  if (state.mode !== "communication-failure") {
    const previous = state.readings[state.readings.length - 1];
    if (!previous) return state;
    const reading = provider.nextReading({
      now,
      previous,
      settings: state.settings,
      mode: state.mode,
      runId,
      runActive: Boolean(run),
    });
    if (reading.sensorConnected) sensorLastSeenAt = now;

    const sensorFault =
      !Number.isFinite(reading.milkTemperature) ||
      !Number.isFinite(reading.ambientTemperature) ||
      (reading.hotSideTemperature !== null && !Number.isFinite(reading.hotSideTemperature)) ||
      (reading.humidity !== null && !Number.isFinite(reading.humidity)) ||
      (reading.currentDraw !== null && !Number.isFinite(reading.currentDraw));
    const faultUpdate = updateCondition(
      alerts,
      "sensor-fault",
      sensorFault,
      now,
      runId,
      "One or more simulated sensor channels returned an invalid value.",
      "critical",
    );
    alerts = faultUpdate.alerts;

    if (reading.sensorConnected) {
      const highTemp = updateCondition(
        alerts,
        "high-temperature",
        reading.milkTemperature >= state.settings.warningThreshold,
        now,
        runId,
        `Milk temperature is at or above the ${state.settings.warningThreshold.toFixed(1)}°C demonstration warning threshold.`,
      );
      alerts = highTemp.alerts;
    }

    const hotSide = updateCondition(
      alerts,
      "hot-side-overheating",
      reading.hotSideTemperature !== null && reading.hotSideTemperature >= 48,
      now,
      runId,
      "Hot-side temperature is above the 48°C demonstration alert limit.",
      "critical",
    );
    alerts = hotSide.alerts;

    const sensorTimeout = isSensorTimedOut(
      now,
      sensorLastSeenAt,
      state.settings.sensorTimeoutSeconds,
    );
    const timeoutUpdate = updateCondition(
      alerts,
      "sensor-timeout",
      sensorTimeout,
      now,
      runId,
      `No connected milk-sensor reading has arrived for ${state.settings.sensorTimeoutSeconds} seconds.`,
      "critical",
    );
    alerts = timeoutUpdate.alerts;

    const runStatus: CoolingRun["status"] = sensorTimeout
      ? "FAULT"
      : run && reading.milkTemperature <= run.targetTemperature
        ? "COMPLETED"
        : "RUNNING";

    if (run) {
      runs = applyRunReading(runs, run.id, reading, runStatus, now);
      if (runStatus !== "RUNNING") activeRunId = null;
    }

    if (run && reading.sensorConnected && runStatus === "RUNNING") {
      const nextRunCount = run.readings.length + 1;
      if (nextRunCount % TREND_WINDOW_SIZE === 0) {
        const nextRunReadings = [...run.readings, reading];
        const window = nextRunReadings.slice(-TREND_WINDOW_SIZE);
        const warningIsActive = alerts.some(
          (alert) => alert.type === "cooling-trend-warning" && alert.status === "active",
        );
        const trend = evaluateTrendWindow(
          window,
          { failureWindows, recoveryWindows },
          warningIsActive,
          state.settings.coolingFailureThreshold,
        );
        failureWindows = trend.counters.failureWindows;
        recoveryWindows = trend.counters.recoveryWindows;
        if (trend.event === "failure") {
          alerts = updateCondition(
            alerts,
            "cooling-trend-warning",
            true,
            now,
            run.id,
            `Cooling reduced by less than ${state.settings.coolingFailureThreshold.toFixed(2)}°C over a six-reading window in two consecutive windows.`,
            "critical",
          ).alerts;
        } else if (trend.event === "recovery") {
          alerts = updateCondition(
            alerts,
            "cooling-trend-warning",
            false,
            now,
            run.id,
            "Cooling trend returned to the configured demonstration range.",
            "critical",
          ).alerts;
          alerts = [createRecoveryAlert(now, run.id), ...alerts];
        }
      }
    }

    const readings = [...state.readings, reading].slice(-720);
    return {
      ...state,
      readings,
      runs: refreshRunAlertCounts(runs, alerts),
      alerts: alerts.slice(0, 250),
      activeRunId,
      sensorLastSeenAt,
      lastConnectionCheckAt: now,
      trendFailureWindows: failureWindows,
      trendRecoveryWindows: recoveryWindows,
    };
  }

  const sensorTimeout = isSensorTimedOut(
    now,
    sensorLastSeenAt,
    state.settings.sensorTimeoutSeconds,
  );
  const timeoutUpdate = updateCondition(
    alerts,
    "sensor-timeout",
    sensorTimeout,
    now,
    runId,
    `No connected milk-sensor reading has arrived for ${state.settings.sensorTimeoutSeconds} seconds.`,
    "critical",
  );
  alerts = timeoutUpdate.alerts;
  if (run && sensorTimeout) {
    runs = runs.map((candidate) =>
      candidate.id === run.id ? { ...candidate, status: "FAULT", endAt: now } : candidate,
    );
    activeRunId = null;
  }
  return {
    ...state,
    runs: refreshRunAlertCounts(runs, alerts),
    alerts: alerts.slice(0, 250),
    activeRunId,
    lastConnectionCheckAt: now,
  };
}

export type BackendStatus = "idle" | "connecting" | "connected" | "disconnected" | "stale";

interface ChillerContextValue {
  state: ChillerState;
  activeRun: CoolingRun | null;
  dataMode: DataMode;
  backendBaseUrl: string;
  backendStatus: BackendStatus;
  backendError: string | null;
  lastBackendCheckAt: number | null;
  isLiveOperationPending: boolean;
  setDataMode: (mode: DataMode) => void;
  setBackendBaseUrl: (baseUrl: string) => void;
  testBackendConnection: (baseUrl?: string) => Promise<void>;
  refreshLiveData: () => Promise<void>;
  loadLiveRunDetails: (runId: string) => Promise<void>;
  setScenario: (mode: ScenarioMode) => void;
  startRun: () => Promise<void>;
  stopRun: () => Promise<void>;
  saveSettings: (settings: ChillerSettings) => void;
  acknowledgeAlert: (alertId: string) => void;
  resolveAlert: (alertId: string) => void;
}

const ChillerContext = createContext<ChillerContextValue | null>(null);

function emptyLiveState(settings: ChillerSettings): ChillerState {
  return {
    version: 1,
    settings: { ...settings },
    readings: [],
    runs: [],
    alerts: [],
    mode: "normal",
    activeRunId: null,
    sensorLastSeenAt: 0,
    lastConnectionCheckAt: 0,
    trendFailureWindows: 0,
    trendRecoveryWindows: 0,
  };
}

function stateFromBackend(
  snapshot: BackendSnapshot,
  settings: ChillerSettings,
  checkedAt: number,
): ChillerState {
  const activeRunId = snapshot.runs.find((run) => run.status === "RUNNING")?.id ?? null;
  return {
    version: 1,
    settings: { ...settings },
    readings: snapshot.readings,
    runs: snapshot.runs,
    alerts: snapshot.alerts,
    mode: "normal",
    activeRunId,
    sensorLastSeenAt: snapshot.latestReading?.timestamp ?? 0,
    lastConnectionCheckAt: checkedAt,
    trendFailureWindows: 0,
    trendRecoveryWindows: 0,
  };
}

export function ChillerProvider({ children }: { children: ReactNode }) {
  const [demoState, setDemoState] = useState<ChillerState>(() => createInitialState());
  const [integration, setIntegration] = useState<IntegrationSettings>(DEFAULT_INTEGRATION_SETTINGS);
  const [liveState, setLiveState] = useState<ChillerState>(() => emptyLiveState(DEFAULT_SETTINGS));
  const [storageReady, setStorageReady] = useState(false);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("idle");
  const [backendError, setBackendError] = useState<string | null>(null);
  const [lastBackendCheckAt, setLastBackendCheckAt] = useState<number | null>(null);
  const [isLiveOperationPending, setIsLiveOperationPending] = useState(false);
  const refreshInFlight = useRef(false);
  const runOperationLock = useRef(false);
  const integrationRef = useRef(integration);
  const demoSettingsRef = useRef(demoState.settings);

  useEffect(() => {
    integrationRef.current = integration;
  }, [integration]);

  useEffect(() => {
    demoSettingsRef.current = demoState.settings;
  }, [demoState.settings]);

  useEffect(() => {
    setDemoState(readDemoState() ?? createInitialState());
    setIntegration(readIntegrationSettings());
    setStorageReady(true);
  }, []);

  useEffect(() => {
    if (storageReady) writeDemoState(demoState);
  }, [demoState, storageReady]);

  useEffect(() => {
    if (storageReady) writeIntegrationSettings(integration);
  }, [integration, storageReady]);

  useEffect(() => {
    if (!storageReady || integration.mode !== "DEMO") return;
    const intervalId = window.setInterval(() => {
      setDemoState((current) => advanceDemo(current, Date.now()));
    }, demoState.settings.updateIntervalSeconds * 1000);
    return () => window.clearInterval(intervalId);
  }, [demoState.settings.updateIntervalSeconds, integration.mode, storageReady]);

  const refreshLiveData = useCallback(async () => {
    if (refreshInFlight.current || integration.mode !== "LIVE") return;
    refreshInFlight.current = true;
    const requestMode = integration.mode;
    const requestBaseUrl = integration.backendBaseUrl;
    const requestDeviceId = demoState.settings.deviceId;
    const adapter = createChillerHttpAdapter(requestBaseUrl);
    setBackendStatus("connecting");
    setBackendError(null);
    try {
      await adapter.testConnection();
      await adapter.ensureDevice(requestDeviceId);
      const snapshot = await adapter.getSnapshot(requestDeviceId);
      const currentIntegration = integrationRef.current;
      if (
        currentIntegration.mode !== requestMode ||
        currentIntegration.backendBaseUrl !== requestBaseUrl ||
        demoSettingsRef.current.deviceId !== requestDeviceId
      ) return;
      const checkedAt = Date.now();
      setLiveState((previousLive) => {
        const nextState = stateFromBackend(snapshot, demoSettingsRef.current, checkedAt);
        const previousRunsById = new Map(previousLive.runs.map((run) => [run.id, run]));
        return {
          ...nextState,
          runs: nextState.runs.map((run) => {
            if (run.readings.length > 0) return run;
            const prevRun = previousRunsById.get(run.id);
            return prevRun && prevRun.readings.length > 0
              ? { ...run, readings: prevRun.readings }
              : run;
          }),
        };
      });
      setLastBackendCheckAt(checkedAt);
      const readingIsStale = snapshot.latestReading !== null &&
        checkedAt - snapshot.latestReading.timestamp >= demoSettingsRef.current.sensorTimeoutSeconds * 1000;
      setBackendStatus(readingIsStale ? "stale" : "connected");
    } catch (error) {
      const currentIntegration = integrationRef.current;
      if (currentIntegration.mode === requestMode && currentIntegration.backendBaseUrl === requestBaseUrl) {
        setBackendStatus("disconnected");
        setBackendError(error instanceof Error ? error.message : "Unable to reach the SmartChill backend.");
      }
    } finally {
      refreshInFlight.current = false;
    }
  }, [demoState.settings.deviceId, integration.backendBaseUrl, integration.mode]);

  useEffect(() => {
    if (!storageReady || integration.mode !== "LIVE") return;
    void refreshLiveData();
    const intervalId = window.setInterval(() => {
      void refreshLiveData();
    }, demoState.settings.updateIntervalSeconds * 1000);
    return () => window.clearInterval(intervalId);
  }, [demoState.settings.updateIntervalSeconds, integration.mode, integration.backendBaseUrl, refreshLiveData, storageReady]);

  const state = useMemo(
    () => integration.mode === "DEMO"
      ? demoState
      : { ...liveState, settings: demoState.settings },
    [demoState, integration.mode, liveState],
  );

  const setScenario = (mode: ScenarioMode) => {
    if (integration.mode === "DEMO") {
      setDemoState((current) => ({
        ...current,
        mode,
        trendFailureWindows: 0,
        trendRecoveryWindows: 0,
      }));
    }
  };

  const startRun = async () => {
    if (integration.mode === "LIVE") {
      if (runOperationLock.current || findActiveRun(liveState)) return;
      runOperationLock.current = true;
      setIsLiveOperationPending(true);
      setBackendError(null);
      try {
        const adapter = createChillerHttpAdapter(integration.backendBaseUrl);
        await adapter.ensureDevice(demoState.settings.deviceId);
        await adapter.startRun(demoState.settings.deviceId, demoState.settings.targetTemperature);
        await refreshLiveData();
      } catch (error) {
        setBackendError(error instanceof Error ? error.message : "Unable to start a backend run.");
        void refreshLiveData();
      } finally {
        runOperationLock.current = false;
        setIsLiveOperationPending(false);
      }
      return;
    }
    setDemoState((current) => {
      if (findActiveRun(current)) return current;
      const latest = current.readings[current.readings.length - 1];
      if (!latest) return current;
      const now = Date.now();
      const id = `RUN-${now.toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const reading: SensorReading = {
        ...latest,
        id: `SIM-${id}-START`,
        runId: id,
        timestamp: now,
        coolingOn: latest.milkTemperature > current.settings.targetTemperature,
      };
      const run: CoolingRun = {
        id,
        deviceId: current.settings.deviceId,
        status: "RUNNING",
        startAt: now,
        endAt: null,
        targetReachedAt: null,
        initialTemperature: latest.milkTemperature,
        finalTemperature: latest.milkTemperature,
        targetTemperature: current.settings.targetTemperature,
        readings: [reading],
        alertCount: 0,
      };
      return {
        ...current,
        runs: [run, ...current.runs],
        readings: [...current.readings, reading].slice(-720),
        activeRunId: run.id,
        trendFailureWindows: 0,
        trendRecoveryWindows: 0,
      };
    });
  };

  const stopRun = async () => {
    if (integration.mode === "LIVE") {
      const run = findActiveRun(liveState);
      if (!run || runOperationLock.current) return;
      runOperationLock.current = true;
      setIsLiveOperationPending(true);
      setBackendError(null);
      const latestRunReading = run.readings[run.readings.length - 1];
      const status = latestRunReading && latestRunReading.milkTemperature <= run.targetTemperature
        ? "COMPLETED"
        : "ABORTED";
      try {
        const adapter = createChillerHttpAdapter(integration.backendBaseUrl);
        await adapter.stopRun(run.id, status);
        await refreshLiveData();
      } catch (error) {
        setBackendError(error instanceof Error ? error.message : "Unable to stop the backend run.");
        void refreshLiveData();
      } finally {
        runOperationLock.current = false;
        setIsLiveOperationPending(false);
      }
      return;
    }
    setDemoState((current) => {
      const run = findActiveRun(current);
      if (!run) return current;
      const latest = current.readings[current.readings.length - 1];
      const now = Date.now();
      const status: CoolingRun["status"] = latest &&
        latest.milkTemperature <= run.targetTemperature
        ? "COMPLETED"
        : "ABORTED";
      return {
        ...current,
        activeRunId: null,
        runs: current.runs.map((candidate) =>
          candidate.id === run.id ? { ...candidate, status, endAt: now } : candidate,
        ),
      };
    });
  };

  const saveSettings = (settings: ChillerSettings) => {
    const normalizedSettings: ChillerSettings = {
      deviceId: settings.deviceId.trim() || DEFAULT_SETTINGS.deviceId,
      targetTemperature: Math.min(20, Math.max(-5, settings.targetTemperature)),
      warningThreshold: Math.min(40, Math.max(-5, settings.warningThreshold)),
      coolingFailureThreshold: Math.max(0.01, settings.coolingFailureThreshold),
      sensorTimeoutSeconds: Math.max(5, settings.sensorTimeoutSeconds),
      updateIntervalSeconds: Math.max(1, settings.updateIntervalSeconds),
    };
    const deviceChanged = normalizedSettings.deviceId !== demoState.settings.deviceId;
    setDemoState((current) => ({
      ...current,
      settings: normalizedSettings,
    }));
    if (deviceChanged) {
      setLiveState(emptyLiveState(normalizedSettings));
      if (integration.mode === "LIVE") setBackendStatus("connecting");
    }
  };

  const setDataMode = (mode: DataMode) => {
    setIntegration((current) => ({ ...current, mode }));
    setBackendError(null);
    setBackendStatus(mode === "LIVE" ? "connecting" : "idle");
  };

  const setBackendBaseUrl = (baseUrl: string) => {
    setIntegration((current) => ({ ...current, backendBaseUrl: baseUrl.trim() }));
    setBackendError(null);
    if (integration.mode === "LIVE") setBackendStatus("connecting");
  };

  const testBackendConnection = useCallback(async (baseUrl = integration.backendBaseUrl) => {
    setBackendStatus("connecting");
    setBackendError(null);
    try {
      await createChillerHttpAdapter(baseUrl).testConnection();
      setBackendStatus("connected");
      setLastBackendCheckAt(Date.now());
    } catch (error) {
      setBackendStatus("disconnected");
      setBackendError(error instanceof Error ? error.message : "Unable to reach the SmartChill backend.");
    }
  }, [integration.backendBaseUrl]);

  const loadLiveRunDetails = useCallback(async (runId: string) => {
    if (integration.mode !== "LIVE") return;
    try {
      const run = await createChillerHttpAdapter(integration.backendBaseUrl).getRunDetails(runId);
      setLiveState((current) => {
        const detailedRun = {
          ...run,
          alertCount: current.alerts.filter((alert) => alert.relatedRunId === runId).length,
        };
        const runs = current.runs.some((candidate) => candidate.id === runId)
          ? current.runs.map((candidate) => candidate.id === runId ? detailedRun : candidate)
          : [detailedRun, ...current.runs];
        const readingsById = new Map(current.readings.map((reading) => [reading.id, reading]));
        run.readings.forEach((reading) => readingsById.set(reading.id, reading));
        return {
          ...current,
          readings: [...readingsById.values()].sort((left, right) => left.timestamp - right.timestamp),
          runs,
          activeRunId: detailedRun.status === "RUNNING" ? detailedRun.id : current.activeRunId,
        };
      });
    } catch (error) {
      setBackendError(error instanceof Error ? error.message : "Unable to retrieve this backend run.");
    }
  }, [integration.backendBaseUrl, integration.mode]);

  const acknowledgeAlert = (alertId: string) => {
    const update = (current: ChillerState): ChillerState => ({
      ...current,
      alerts: current.alerts.map((alert) =>
        alert.id === alertId && alert.acknowledgedAt === null
          ? { ...alert, acknowledgedAt: Date.now() }
          : alert,
      ),
    });
    if (integration.mode === "DEMO") setDemoState(update);
    else setLiveState(update);
  };

  const resolveAlert = (alertId: string) => {
    const update = (current: ChillerState): ChillerState => ({
      ...current,
      alerts: current.alerts.map((alert) =>
        alert.id === alertId
          ? {
              ...alert,
              status: "resolved",
              resolvedAt: Date.now(),
              manuallyResolved: alert.status === "active",
            }
          : alert,
      ),
    });
    if (integration.mode === "DEMO") setDemoState(update);
    else setLiveState(update);
  };

  const activeRun = useMemo(
    () => findActiveRun(state) ?? null,
    [state],
  );
  const value: ChillerContextValue = {
    state,
    activeRun,
    dataMode: integration.mode,
    backendBaseUrl: integration.backendBaseUrl,
    backendStatus,
    backendError,
    lastBackendCheckAt,
    isLiveOperationPending,
    setDataMode,
    setBackendBaseUrl,
    testBackendConnection,
    refreshLiveData,
    loadLiveRunDetails,
    setScenario,
    startRun,
    stopRun,
    saveSettings,
    acknowledgeAlert,
    resolveAlert,
  };

  return (
    <ChillerContext.Provider value={value}>
      {storageReady ? (
        children
      ) : (
        <div
          className="flex min-h-screen items-center justify-center bg-background px-4"
          role="status"
          aria-live="polite"
        >
          <p className="text-sm text-muted-foreground">Restoring saved demonstration data…</p>
        </div>
      )}
    </ChillerContext.Provider>
  );
}

export function useChiller(): ChillerContextValue {
  const context = useContext(ChillerContext);
  if (!context) throw new Error("useChiller must be used within ChillerProvider.");
  return context;
}

export function isScenarioMode(value: string): value is ScenarioMode {
  return [
    "normal",
    "slow-cooling",
    "temperature-rise",
    "sensor-disconnected",
    "communication-failure",
    "cooling-recovery",
  ].includes(value);
}

export function getScenarioLabel(mode: ScenarioMode): string {
  const labels: Record<ScenarioMode, string> = {
    normal: "Normal cooling",
    "slow-cooling": "Slow cooling",
    "temperature-rise": "Temperature rise",
    "sensor-disconnected": "Sensor disconnected",
    "communication-failure": "Communication failure",
    "cooling-recovery": "Cooling recovery",
  };
  return labels[mode];
}