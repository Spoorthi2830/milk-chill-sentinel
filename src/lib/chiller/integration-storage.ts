export type DataMode = "DEMO" | "LIVE";

export interface IntegrationSettings {
  mode: DataMode;
  backendBaseUrl: string;
}

export const DEFAULT_INTEGRATION_SETTINGS: IntegrationSettings = {
  mode: "DEMO",
  backendBaseUrl: "http://127.0.0.1:8000",
};

const STORAGE_KEY = "smart-milk-chiller-integration-v1";

export function readIntegrationSettings(): IntegrationSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_INTEGRATION_SETTINGS;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return DEFAULT_INTEGRATION_SETTINGS;
    const candidate = value as Partial<IntegrationSettings>;
    return {
      mode: candidate.mode === "LIVE" ? "LIVE" : "DEMO",
      backendBaseUrl: typeof candidate.backendBaseUrl === "string" && candidate.backendBaseUrl.trim()
        ? candidate.backendBaseUrl.trim()
        : DEFAULT_INTEGRATION_SETTINGS.backendBaseUrl,
    };
  } catch {
    return DEFAULT_INTEGRATION_SETTINGS;
  }
}

export function writeIntegrationSettings(settings: IntegrationSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // The source selector remains usable if browser storage is disabled.
  }
}