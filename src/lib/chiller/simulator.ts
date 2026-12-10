import type { SensorDataProvider } from "./data-provider";
import type { SensorReading } from "./types";

export const simulatorProvider: SensorDataProvider = {
  nextReading({ now, previous, settings, mode, runId, runActive }) {
    const coolingOn = runActive && previous.milkTemperature > settings.targetTemperature;
    let milkTemperature = previous.milkTemperature;
    if (runActive && coolingOn) {
      const dropByMode: Record<string, number> = {
        normal: 0.035,
        "slow-cooling": 0.006,
        "temperature-rise": -0.06,
        "sensor-disconnected": 0.035,
        "communication-failure": 0,
        "cooling-recovery": 0.07,
      };
      milkTemperature -= dropByMode[mode] ?? 0;
    }

    const sensorConnected = mode !== "sensor-disconnected";
    if (!sensorConnected) milkTemperature = previous.milkTemperature;
    const actualCoolingOn = runActive && milkTemperature > settings.targetTemperature;
    const hotSideTemperature = actualCoolingOn
      ? 33.8 + Math.sin(now / 34_000) * 0.7
      : 25.8 + Math.sin(now / 45_000) * 0.35;
    const ambientTemperature = 19.4 + Math.sin(now / 120_000) * 0.25;
    const humidity = 62.0 + Math.sin(now / 95_000) * 3.0;

    return {
      id: `SIM-${now}`,
      runId,
      timestamp: now,
      milkTemperature: Number(milkTemperature.toFixed(2)),
      hotSideTemperature: Number(hotSideTemperature.toFixed(1)),
      ambientTemperature: Number(ambientTemperature.toFixed(1)),
      humidity: Number(humidity.toFixed(1)),
      currentDraw: actualCoolingOn ? 4.1 + Math.sin(now / 50_000) * 0.12 : 0.12,
      coolingOn: actualCoolingOn,
      sensorConnected,
      communicationConnected: true,
    } satisfies SensorReading;
  },
};