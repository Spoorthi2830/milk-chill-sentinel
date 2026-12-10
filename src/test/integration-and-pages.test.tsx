import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, rootRouteId, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createChillerHttpAdapter } from "@/lib/chiller/api";
import { ChillerProvider, useChiller } from "@/lib/chiller/context";
import { readIntegrationSettings, writeIntegrationSettings } from "@/lib/chiller/integration-storage";
import { routeTree } from "@/routeTree.gen";

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("All dashboard routes", () => {
  it.each(["/", "/live", "/runs", "/runs/RUN-DEMO-001", "/analytics", "/alerts", "/history", "/settings"])(
    "matches route %s cleanly",
    (path) => {
      const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [path] }),
        context: { queryClient: new QueryClient() },
      });
      const matches = router.matchRoutes(path);
      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    },
  );
});

describe("FastAPI HTTP adapter", () => {
  it("translates snake_case backend payloads into camelCase dashboard types", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/health")) {
        return jsonResponse({ status: "ok", database: "ok", timestamp: "2026-12-09T12:00:00Z" });
      }
      if (url.endsWith("/api/devices")) {
        return jsonResponse([{ device_id: "SMC-ESP32-014", name: "Lab", configuration: {}, created_at: "2026-12-09T12:00:00Z" }]);
      }
      if (url.includes("/api/readings/latest")) {
        return jsonResponse({
          reading_id: "rd-1",
          device_id: "SMC-ESP32-014",
          run_id: "RUN-LIVE-1",
          sequence_id: 1,
          timestamp: "2026-12-09T12:01:00Z",
          milk_temperature_c: 14.2,
          hot_side_temperature_c: 36.4,
          ambient_temperature_c: 24.0,
          current_a: 3.9,
          cooling_on: true,
        });
      }
      if (url.includes("/api/readings?")) {
        return jsonResponse([
          {
            reading_id: "rd-1",
            device_id: "SMC-ESP32-014",
            run_id: "RUN-LIVE-1",
            sequence_id: 1,
            timestamp: "2026-12-09T12:01:00Z",
            milk_temperature_c: 14.2,
            hot_side_temperature_c: 36.4,
            ambient_temperature_c: 24.0,
            current_a: 3.9,
            cooling_on: true,
          },
        ]);
      }
      if (url.includes("/api/runs?")) {
        return jsonResponse([
          {
            run_id: "RUN-LIVE-1",
            device_id: "SMC-ESP32-014",
            status: "RUNNING",
            started_at: "2026-12-09T12:00:00Z",
            ended_at: null,
            target_temperature_c: 13.0,
            initial_temperature_c: 14.2,
            final_temperature_c: 14.2,
            target_reached_at: null,
            reading_count: 1,
          },
        ]);
      }
      if (url.includes("/api/alerts?")) {
        return jsonResponse([
          {
            alert_id: "al-1",
            device_id: "SMC-ESP32-014",
            related_run_id: "RUN-LIVE-1",
            type: "high-temperature",
            timestamp: "2026-12-09T12:01:00Z",
            severity: "warning",
            explanation: "Above demo threshold",
            status: "active",
            acknowledged_at: null,
            resolved_at: null,
            manually_resolved: false,
          },
        ]);
      }
      return jsonResponse({ detail: "Not found" }, 404);
    });

    const adapter = createChillerHttpAdapter("http://127.0.0.1:8000/", fetcher);
    await adapter.testConnection();
    await adapter.ensureDevice("SMC-ESP32-014");
    const snapshot = await adapter.getSnapshot("SMC-ESP32-014");

    expect(snapshot.latestReading?.milkTemperature).toBe(14.2);
    expect(snapshot.latestReading?.coolingOn).toBe(true);
    expect(snapshot.runs[0]?.id).toBe("RUN-LIVE-1");
    expect(snapshot.runs[0]?.readings).toHaveLength(1);
    expect(snapshot.alerts[0]?.relatedRunId).toBe("RUN-LIVE-1");
  });

  it("maps ESP32 readings with humidity and null hot-side/current fields without inventing values", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/readings/latest")) {
        return jsonResponse({
          reading_id: "rd-esp32",
          device_id: "SMC-ESP32-014",
          run_id: null,
          sequence_id: 5,
          timestamp: "2026-12-10T08:00:00Z",
          milk_temperature_c: 4.8,
          hot_side_temperature_c: null,
          ambient_temperature_c: 26.2,
          humidity_percent: 64.5,
          current_a: null,
          cooling_on: true,
        });
      }
      return jsonResponse([]);
    });

    const adapter = createChillerHttpAdapter("http://127.0.0.1:8000", fetcher);
    const reading = await adapter.getLatestReading("SMC-ESP32-014");
    expect(reading).not.toBeNull();
    expect(reading?.milkTemperature).toBe(4.8);
    expect(reading?.ambientTemperature).toBe(26.2);
    expect(reading?.humidity).toBe(64.5);
    expect(reading?.hotSideTemperature).toBeNull();
    expect(reading?.currentDraw).toBeNull();
    expect(reading?.coolingOn).toBe(true);
  });

  it("handles missing latest reading (404) cleanly in getSnapshot", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/readings/latest")) {
        return jsonResponse({ detail: "No readings are available" }, 404);
      }
      return jsonResponse([]);
    });

    const adapter = createChillerHttpAdapter("http://127.0.0.1:8000", fetcher);
    const snapshot = await adapter.getSnapshot("SMC-ESP32-014");
    expect(snapshot.latestReading).toBeNull();
    expect(snapshot.readings).toEqual([]);
    expect(snapshot.runs).toEqual([]);
    expect(snapshot.alerts).toEqual([]);
  });
});

function ContextHarness() {
  const {
    state,
    dataMode,
    backendStatus,
    setDataMode,
    setScenario,
    acknowledgeAlert,
    resolveAlert,
  } = useChiller();

  return (
    <div>
      <span data-testid="mode">{dataMode}</span>
      <span data-testid="status">{backendStatus}</span>
      <span data-testid="readings-count">{state.readings.length}</span>
      <span data-testid="failure-windows">{state.trendFailureWindows}</span>
      <span data-testid="recovery-windows">{state.trendRecoveryWindows}</span>
      <span data-testid="latest-temp">
        {state.readings[state.readings.length - 1]?.milkTemperature ?? "none"}
      </span>
      <button onClick={() => setDataMode("LIVE")}>go-live</button>
      <button onClick={() => setDataMode("DEMO")}>go-demo</button>
      <button onClick={() => setScenario("slow-cooling")}>slow</button>
      <button
        onClick={() => {
          const active = state.alerts.find((a) => a.status === "active");
          if (active) acknowledgeAlert(active.id);
        }}
      >
        ack-first
      </button>
      <button
        onClick={() => {
          const active = state.alerts.find((a) => a.status === "active");
          if (active) resolveAlert(active.id);
        }}
      >
        resolve-first
      </button>
    </div>
  );
}

describe("ChillerProvider DEMO/LIVE separation and dashboard pages", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("resets trend counters on scenario switch and isolates DEMO from LIVE data", async () => {
    const seededDemo = {
      version: 1,
      settings: {
        deviceId: "SMC-ESP32-014",
        targetTemperature: 4,
        warningThreshold: 6,
        coolingFailureThreshold: 0.08,
        sensorTimeoutSeconds: 20,
        updateIntervalSeconds: 60,
      },
      readings: [],
      runs: [],
      alerts: [
        {
          id: "AL-1",
          type: "high-temperature",
          timestamp: Date.now(),
          severity: "warning",
          explanation: "Demo alert",
          relatedRunId: null,
          status: "active",
          acknowledgedAt: null,
          resolvedAt: null,
          manuallyResolved: false,
        },
      ],
      mode: "normal",
      activeRunId: null,
      sensorLastSeenAt: Date.now(),
      lastConnectionCheckAt: Date.now(),
      trendFailureWindows: 1,
      trendRecoveryWindows: 1,
    };
    window.localStorage.setItem("smart-milk-chiller-demo-v1", JSON.stringify(seededDemo));

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/health")) {
        return jsonResponse({ status: "ok", database: "ok", timestamp: "2026-12-09T12:00:00Z" });
      }
      if (url.endsWith("/api/devices")) {
        return jsonResponse([{ device_id: "SMC-ESP32-014", name: "Lab", configuration: {}, created_at: "2026-12-09T12:00:00Z" }]);
      }
      if (url.includes("/api/readings/latest")) {
        return jsonResponse({
          reading_id: "live-rd-1",
          device_id: "SMC-ESP32-014",
          run_id: null,
          sequence_id: 99,
          timestamp: new Date().toISOString(),
          milk_temperature_c: 13.7,
          hot_side_temperature_c: 37.2,
          ambient_temperature_c: 25.1,
          current_a: 3.4,
          cooling_on: true,
        });
      }
      if (url.includes("/api/readings?")) {
        return jsonResponse([
          {
            reading_id: "live-rd-1",
            device_id: "SMC-ESP32-014",
            run_id: null,
            sequence_id: 99,
            timestamp: new Date().toISOString(),
            milk_temperature_c: 13.7,
            hot_side_temperature_c: 37.2,
            ambient_temperature_c: 25.1,
            current_a: 3.4,
            cooling_on: true,
          },
        ]);
      }
      return jsonResponse([]);
    });

    render(
      <ChillerProvider>
        <ContextHarness />
      </ChillerProvider>,
    );

    expect(screen.getByTestId("failure-windows")).toHaveTextContent("1");
    expect(screen.getByTestId("recovery-windows")).toHaveTextContent("1");

    await act(async () => {
      fireEvent.click(screen.getByText("slow"));
    });
    expect(screen.getByTestId("failure-windows")).toHaveTextContent("0");
    expect(screen.getByTestId("recovery-windows")).toHaveTextContent("0");

    await act(async () => {
      fireEvent.click(screen.getByText("go-live"));
    });
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("connected"));
    expect(screen.getByTestId("latest-temp")).toHaveTextContent("13.7");
    expect(fetchSpy).toHaveBeenCalled();

    // Switching back to DEMO does not leak the LIVE reading (13.7) into DEMO state
    await act(async () => {
      fireEvent.click(screen.getByText("go-demo"));
    });
    expect(screen.getByTestId("mode")).toHaveTextContent("DEMO");
    expect(screen.getByTestId("latest-temp")).toHaveTextContent("none");
  });

  it("persists integration settings for reload", () => {
    writeIntegrationSettings({ mode: "LIVE", backendBaseUrl: "http://127.0.0.1:8000" });
    expect(readIntegrationSettings()).toEqual({
      mode: "LIVE",
      backendBaseUrl: "http://127.0.0.1:8000",
    });
  });

  it.each([
    { path: "/", heading: "Smart Milk Chiller" },
    { path: "/live", heading: "Live monitoring" },
    { path: "/runs", heading: "Run management" },
    { path: "/runs/RUN-DEMO-002", heading: "Cooling run details" },
    { path: "/analytics", heading: "Analytics & prediction" },
    { path: "/alerts", heading: "Alerts & warnings" },
    { path: "/history", heading: "Cooling history" },
    { path: "/settings", heading: "Device & settings" },
  ])("renders route $path with full AppShell and ChillerProvider", async ({ path, heading }) => {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [path] }),
      context: { queryClient: new QueryClient() },
    });
    await router.load();
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
  });
});
