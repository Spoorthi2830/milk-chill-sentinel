import type { ChillerState } from "./types";

const STORAGE_KEY = "smart-milk-chiller-demo-v1";

export function readDemoState(): ChillerState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const candidate = parsed as Partial<ChillerState>;
    if (
      candidate.version !== 1 ||
      !candidate.settings ||
      !Array.isArray(candidate.readings) ||
      !Array.isArray(candidate.runs) ||
      !Array.isArray(candidate.alerts)
    ) {
      return null;
    }
    return candidate as ChillerState;
  } catch {
    return null;
  }
}

export function writeDemoState(state: ChillerState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The dashboard remains usable when browser storage is disabled or full.
  }
}