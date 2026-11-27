import type { ChillerSettings, ScenarioMode, SensorReading } from "./types";

export interface SensorDataProvider {
  nextReading(input: {
    now: number;
    previous: SensorReading;
    settings: ChillerSettings;
    mode: ScenarioMode;
    runId: string | null;
    runActive: boolean;
  }): SensorReading;
}