import { describe, expect, it } from "vitest";

import {
  evaluateTrendWindow,
  isSensorTimedOut,
  TREND_WINDOW_SIZE,
} from "@/lib/chiller/alerts";
import { calculateCoolingMetrics } from "@/lib/chiller/analytics";
import { advanceDemo, createInitialState } from "@/lib/chiller/context";
import type { SensorDataProvider } from "@/lib/chiller/data-provider";
import type { AlertType, ChillerState, SensorReading } from "@/lib/chiller/types";

const TEST_NOW = 1_800_000_000_000;

function windowWithDrop(drop: number): SensorReading[] {
  return Array.from({ length: TREND_WINDOW_SIZE }, (_, index) => ({
    id: `test-${index}`,
    runId: "RUN-TEST",
    timestamp: index * 5_000,
    milkTemperature: 8 - (drop * index) / (TREND_WINDOW_SIZE - 1),
    hotSideTemperature: 34,
    ambientTemperature: 19,
    humidity: 62,
    currentDraw: 4,
    coolingOn: true,
    sensorConnected: true,
    communicationConnected: true,
  }));
}

function providerWithReading(
  overrides: Partial<SensorReading>,
): SensorDataProvider {
  return {
    nextReading({ now, previous, runId }) {
      return {
        ...previous,
        id: `TEST-${now}`,
        runId,
        timestamp: now,
        ...overrides,
      };
    },
  };
}

const READING_ALERT_CASES: Array<{
  name: string;
  type: AlertType;
  reading: Partial<SensorReading>;
}> = [
  { name: "threshold temperature", type: "high-temperature", reading: { milkTemperature: 6 } },
  { name: "invalid sensor channel", type: "sensor-fault", reading: { currentDraw: Number.NaN } },
  { name: "overheating hot side", type: "hot-side-overheating", reading: { hotSideTemperature: 48 } },
];

describe("Smart Milk Chiller demo alert rules", () => {
  it("keeps the demonstration warning threshold at 6°C", () => {
    expect(createInitialState(1_800_000_000_000).settings.warningThreshold).toBe(6);
  });

  it("evaluates exactly six readings and confirms cooling failure across two windows", () => {
    const failingWindow = windowWithDrop(0.02);
    expect(failingWindow).toHaveLength(6);
    expect(evaluateTrendWindow(failingWindow.slice(0, 5), { failureWindows: 0, recoveryWindows: 0 }, false, 0.08).event).toBeNull();

    const first = evaluateTrendWindow(failingWindow, { failureWindows: 0, recoveryWindows: 0 }, false, 0.08);
    expect(first).toEqual({ counters: { failureWindows: 1, recoveryWindows: 0 }, event: null });
    const second = evaluateTrendWindow(failingWindow, first.counters, false, 0.08);
    expect(second.event).toBe("failure");
  });

  it("confirms cooling recovery across two six-reading windows", () => {
    const recoveringWindow = windowWithDrop(0.2);
    const first = evaluateTrendWindow(recoveringWindow, { failureWindows: 0, recoveryWindows: 0 }, true, 0.08);
    expect(first.event).toBeNull();
    expect(first.counters.recoveryWindows).toBe(1);
    const second = evaluateTrendWindow(recoveringWindow, first.counters, true, 0.08);
    expect(second.event).toBe("recovery");
  });

  it("uses the configurable 20-second sensor timeout", () => {
    expect(isSensorTimedOut(20_000, 0, 20)).toBe(true);
    expect(isSensorTimedOut(19_999, 0, 20)).toBe(false);
  });

  it("does not report a cooling prediction before six valid samples", () => {
    const readings = windowWithDrop(0.2).slice(0, 5);
    const metrics = calculateCoolingMetrics(readings, 4, 0, 20_000);
    expect(metrics.predictionAvailable).toBe(false);
    expect(metrics.predictedMinutesToTarget).toBeNull();
  });

  it.each(READING_ALERT_CASES)("activates $type for a $name reading", ({ type, reading }) => {
    const state = { ...createInitialState(TEST_NOW), alerts: [] };
    const next = advanceDemo(
      state,
      TEST_NOW + 5_000,
      providerWithReading(reading),
    );

    expect(next.alerts.some((alert) => alert.type === type && alert.status === "active")).toBe(true);
  });

  it("activates communication failure without fabricating a new reading", () => {
    const state: ChillerState = {
      ...createInitialState(TEST_NOW),
      mode: "communication-failure",
      alerts: [],
    };
    const next = advanceDemo(state, TEST_NOW + 5_000);

    expect(next.alerts.some((alert) => alert.type === "communication-failure" && alert.status === "active")).toBe(true);
    expect(next.readings).toHaveLength(state.readings.length);
  });

  it("faults the active run and raises a sensor timeout at 20 seconds", () => {
    const state: ChillerState = {
      ...createInitialState(TEST_NOW),
      mode: "sensor-disconnected",
      alerts: [],
    };
    const next = advanceDemo(state, TEST_NOW + 20_000);

    expect(next.alerts.some((alert) => alert.type === "sensor-timeout" && alert.status === "active")).toBe(true);
    expect(next.runs.find((run) => run.id === state.activeRunId)?.status).toBe("FAULT");
    expect(next.activeRunId).toBeNull();
  });

  it("raises cooling-trend warning and recovery after two six-reading windows each", () => {
    let failedState: ChillerState = {
      ...createInitialState(TEST_NOW),
      mode: "slow-cooling",
      alerts: [],
    };
    for (let index = 1; index <= 12; index += 1) {
      failedState = advanceDemo(failedState, TEST_NOW + index * 5_000);
    }
    expect(failedState.alerts.some((alert) => alert.type === "cooling-trend-warning" && alert.status === "active")).toBe(true);

    let recoveredState: ChillerState = { ...failedState, mode: "cooling-recovery" };
    for (let index = 1; index <= 12; index += 1) {
      recoveredState = advanceDemo(recoveredState, TEST_NOW + (12 + index) * 5_000);
    }
    expect(recoveredState.alerts.some((alert) => alert.type === "cooling-trend-warning" && alert.status === "resolved")).toBe(true);
    expect(recoveredState.alerts.some((alert) => alert.type === "cooling-trend-recovery" && alert.status === "resolved")).toBe(true);
  });
});