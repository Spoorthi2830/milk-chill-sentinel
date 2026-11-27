import type { SensorReading } from "./types";

export interface ChillerApiAdapter {
  getLatestReading(signal?: AbortSignal): Promise<SensorReading>;
}

/** An opt-in adapter for the future FastAPI service; the demo app never calls it. */
export function createChillerHttpAdapter(baseUrl: string): ChillerApiAdapter {
  return {
    async getLatestReading(signal) {
      const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1/chiller/readings/latest`, {
        headers: { Accept: "application/json" },
        ...(signal ? { signal } : {}),
      });
      if (!response.ok) {
        throw new Error(`Chiller API returned ${response.status}.`);
      }
      return (await response.json()) as SensorReading;
    },
  };
}