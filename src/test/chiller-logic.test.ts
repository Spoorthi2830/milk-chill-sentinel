import { describe, expect, it } from "vitest";

import {
  evaluateTrendWindow,
  isSensorTimedOut,
  TREND_WINDOW_SIZE,
} from "@/lib/chiller/alerts";
import { calculateCoolingMetrics } from "@/lib/chiller/analytics";
import { createInitialState } from "@/lib/chiller/context";
import type { SensorReading } from "@/lib/chiller/types";

function windowWithDrop(drop: number): SensorReading[] {
  return Array.from({ length: TREND_WINDOW_SIZE }, (_, index) => ({
    id: `test-${index}`,
    runId: "RUN-TEST",
    timestamp: index * 5_000,
    milkTemperature: 8 - (drop * index) / (TREND_WINDOW_SIZE - 1),
    hotSideTemperature: 34,
    ambientTemperature: 19,
    currentDraw: 4,
    coolingOn: true,
    sensorConnected: true,
    communicationConnected: true,
  }));
}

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
});