import type { SensorReading } from "./types";

export interface CoolingMetrics {
  initialTemperature: number | null;
  currentTemperature: number | null;
  temperatureReduction: number | null;
  averageCoolingRate: number | null;
  recentCoolingRate: number | null;
  durationMinutes: number | null;
  predictedMinutesToTarget: number | null;
  actualMinutesToTarget: number | null;
  estimatedTotalMinutes: number | null;
  predictionAvailable: boolean;
}

function ratePerMinute(readings: SensorReading[]): number | null {
  const first = readings[0];
  const last = readings[readings.length - 1];
  if (!first || !last || readings.length < 2) return null;
  const elapsedMinutes = (last.timestamp - first.timestamp) / 60_000;
  if (elapsedMinutes <= 0) return null;
  return (first.milkTemperature - last.milkTemperature) / elapsedMinutes;
}

export function calculateCoolingMetrics(
  readings: SensorReading[],
  targetTemperature: number,
  runStartAt: number,
  now: number,
): CoolingMetrics {
  const valid = readings
    .filter((reading) => reading.sensorConnected && reading.communicationConnected)
    .sort((left, right) => left.timestamp - right.timestamp);
  const first = valid[0];
  const latest = valid[valid.length - 1];
  const rate = ratePerMinute(valid);
  const recent = ratePerMinute(valid.slice(-6));
  const actualTargetReading = valid.find(
    (reading) => reading.milkTemperature <= targetTemperature,
  );
  const elapsedMinutes = Math.max(0, (now - runStartAt) / 60_000);
  const predictionAvailable =
    valid.length >= 6 && rate !== null && rate > 0 && latest !== undefined &&
    latest.milkTemperature > targetTemperature;
  const predictedMinutesToTarget = predictionAvailable && latest && rate
    ? (latest.milkTemperature - targetTemperature) / rate
    : null;
  const estimatedTotalMinutes = predictionAvailable && first && rate
    ? (first.milkTemperature - targetTemperature) / rate
    : null;

  return {
    initialTemperature: first?.milkTemperature ?? null,
    currentTemperature: latest?.milkTemperature ?? null,
    temperatureReduction:
      first && latest ? first.milkTemperature - latest.milkTemperature : null,
    averageCoolingRate: rate,
    recentCoolingRate: recent,
    durationMinutes: valid.length > 1 ? elapsedMinutes : null,
    predictedMinutesToTarget,
    actualMinutesToTarget: actualTargetReading
      ? (actualTargetReading.timestamp - runStartAt) / 60_000
      : null,
    estimatedTotalMinutes,
    predictionAvailable,
  };
}