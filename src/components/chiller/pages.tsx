import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  BellRing,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Download,
  Droplets,
  Gauge,
  Milk,
  Play,
  Radio,
  Search,
  Settings2,
  ShieldAlert,
  Snowflake,
  Thermometer,
  Timer,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DataMode } from "@/lib/chiller/integration-storage";
import { calculateCoolingMetrics } from "@/lib/chiller/analytics";
import { type BackendStatus, useChiller } from "@/lib/chiller/context";
import type {
  AlertType,
  ChillerAlert,
  ChillerSettings,
  CoolingRun,
  RunStatus,
  SensorReading,
} from "@/lib/chiller/types";
import { MetricCard } from "./metric-card";
import { TelemetryChart, type TelemetrySeries } from "./telemetry-chart";

function formatTime(timestamp: number): string {
  return `${new Date(timestamp).toISOString().slice(11, 19)} UTC`;
}

function formatDateTime(timestamp: number): string {
  return `${new Date(timestamp).toISOString().slice(0, 10)} · ${formatTime(timestamp)}`;
}

function formatDuration(startAt: number, endAt: number): string {
  const minutes = Math.max(0, Math.floor((endAt - startAt) / 60_000));
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours > 0 ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes} min`;
}

function temperature(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : `${value.toFixed(1)}°C`;
}

function percent(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : `${value.toFixed(1)}%`;
}

const runStatusStyles: Record<RunStatus, string> = {
  IDLE: "border-border bg-muted text-muted-foreground",
  RUNNING: "border-primary/25 bg-primary/10 text-primary",
  COMPLETED: "border-success/25 bg-success/10 text-success",
  ABORTED: "border-warning/30 bg-warning/10 text-warning-foreground",
  FAULT: "border-destructive/25 bg-destructive/10 text-destructive",
};

function RunStatusBadge({ status }: { status: RunStatus }) {
  return <Badge variant="outline" className={`font-semibold ${runStatusStyles[status]}`}>{status}</Badge>;
}

const alertLabels: Record<AlertType, string> = {
  "high-temperature": "High temperature",
  "cooling-trend-warning": "Cooling trend warning",
  "cooling-trend-recovery": "Cooling trend recovery",
  "sensor-timeout": "Sensor timeout",
  "sensor-fault": "Sensor fault",
  "hot-side-overheating": "Hot-side overheating",
  "communication-failure": "Communication failure",
};

function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">{eyebrow}</p>
        <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-normal text-foreground sm:text-[30px]">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-5 text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

function SectionHeading({ title, detail, action }: { title: string; detail?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      </div>
      {action}
    </div>
  );
}

function AlertStatusBadge({ alert }: { alert: ChillerAlert }) {
  return (
    <Badge
      variant="outline"
      className={alert.status === "active"
        ? alert.severity === "critical"
          ? "border-destructive/25 bg-destructive/10 text-destructive"
          : "border-warning/30 bg-warning/10 text-warning-foreground"
        : "border-border bg-muted text-muted-foreground"}
    >
      {alert.status === "active" ? alert.severity.toUpperCase() : "RESOLVED"}
    </Badge>
  );
}

function AlertRow({
  alert,
  onAcknowledge,
  onResolve,
}: {
  alert: ChillerAlert;
  onAcknowledge?: (id: string) => void;
  onResolve?: (id: string) => void;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-sm sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 gap-3">
        <div className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-md ${
          alert.status === "active" && alert.severity === "critical"
            ? "bg-destructive/10 text-destructive"
            : alert.status === "active"
              ? "bg-warning/15 text-warning"
              : "bg-muted text-muted-foreground"
        }`}>
          <ShieldAlert className="size-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{alertLabels[alert.type]}</h3>
            <AlertStatusBadge alert={alert} />
            {alert.acknowledgedAt !== null && (
              <Badge variant="outline" className="border-primary/20 bg-primary/5 text-primary">Acknowledged</Badge>
            )}
          </div>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{alert.explanation}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
            <span>{formatDateTime(alert.timestamp)}</span>
            {alert.relatedRunId && <span>Run {alert.relatedRunId}</span>}
          </div>
        </div>
      </div>
      {alert.status === "active" && (onAcknowledge || onResolve) && (
        <div className="flex shrink-0 flex-wrap gap-2 sm:pl-3">
          {onAcknowledge && alert.acknowledgedAt === null && (
            <Button variant="outline" size="sm" onClick={() => onAcknowledge(alert.id)}>
              <Check /> Acknowledge
            </Button>
          )}
          {onResolve && (
            <Button variant="ghost" size="sm" onClick={() => onResolve(alert.id)}>
              Resolve
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-lg border border-dashed bg-card/60 px-6 py-10 text-center">
      <CircleCheck className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
      <h3 className="mt-3 text-sm font-semibold">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">{detail}</p>
    </div>
  );
}

function BackendStatusBanner({
  dataMode,
  backendStatus,
  backendError,
  onRetry,
}: {
  dataMode: DataMode;
  backendStatus: BackendStatus;
  backendError: string | null;
  onRetry?: () => void;
}) {
  if (dataMode !== "LIVE") return null;
  if (backendStatus === "connected" && !backendError) return null;
  if (backendStatus === "idle" || backendStatus === "connecting") return null;

  const isStale = backendStatus === "stale" && !backendError;
  return (
    <div
      role="status"
      className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${
        isStale
          ? "border-warning/35 bg-warning/10 text-warning-foreground"
          : "border-destructive/30 bg-destructive/10 text-destructive"
      }`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-semibold">
            {isStale ? "LIVE sensor data is stale" : "LIVE backend connection issue"}
          </p>
          <p className="mt-1 break-words text-xs opacity-90">
            {backendError ??
              "No recent sensor reading has arrived within the configured sensor timeout window."}
          </p>
        </div>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry connection
        </Button>
      )}
    </div>
  );
}

export function OverviewPage() {
  const { state, activeRun, dataMode, backendStatus, backendError, refreshLiveData } = useChiller();
  const isLive = dataMode === "LIVE";
  const latest = state.readings[state.readings.length - 1];
  const activeAlerts = state.alerts.filter((alert) => alert.status === "active");
  const hasReadings = state.readings.length > 0;
  const sensorFresh = hasReadings && Date.now() - state.sensorLastSeenAt < state.settings.sensorTimeoutSeconds * 1000;
  const recentRun = activeRun ?? state.runs[0];
  const metrics = recentRun
    ? calculateCoolingMetrics(recentRun.readings, recentRun.targetTemperature, recentRun.startAt, Date.now())
    : null;

  const sourceLabel = isLive ? "Backend sensor · LIVE" : "Simulated sensor · DEMO";
  const sensorStatusValue = !hasReadings ? "NO DATA" : sensorFresh ? "ONLINE" : "STALE";
  const sensorStatusDetail = !hasReadings
    ? (isLive ? "Awaiting readings from backend" : "Awaiting sample")
    : sensorFresh
      ? "Last sensor sample is fresh"
      : "Awaiting a new sensor sample";
  const connectionText = isLive
    ? backendStatus === "connected"
      ? "FastAPI connected"
      : backendStatus === "stale"
        ? "Connected (stale)"
        : backendStatus === "connecting"
          ? "Connecting..."
          : "Disconnected"
    : state.mode === "communication-failure"
      ? "Unavailable"
      : "Demo feed";

  const optionalSensorValue = latest?.hotSideTemperature != null
    ? temperature(latest.hotSideTemperature)
    : latest?.currentDraw != null
      ? `${latest.currentDraw.toFixed(2)} A`
      : "Not fitted";
  const optionalSensorLabel = latest?.hotSideTemperature != null
    ? "Hot-side temperature"
    : latest?.currentDraw != null
      ? "Current draw"
      : "Optional sensors";
  const optionalSensorDetail = latest?.hotSideTemperature != null
    ? (isLive ? "Backend condenser reading" : "Simulated condenser side")
    : latest?.currentDraw != null
      ? (isLive ? "Backend electrical reading" : "Simulated electrical reading")
      : "No hot-side or current sensor";

  const kpis = [
    { label: "Milk temperature", value: temperature(latest?.milkTemperature), detail: sourceLabel, icon: Milk, tone: latest && latest.milkTemperature >= state.settings.warningThreshold ? "warning" as const : "normal" as const },
    { label: "Target temperature", value: temperature(state.settings.targetTemperature), detail: isLive ? "Configured cooling target" : "Configurable demo target", icon: Thermometer, tone: "normal" as const },
    { label: "Ambient temperature", value: temperature(latest?.ambientTemperature), detail: isLive ? "DHT11 ambient reading" : "Simulated surroundings", icon: Activity, tone: "normal" as const },
    { label: "Humidity", value: percent(latest?.humidity), detail: isLive ? "DHT11 relative humidity" : "Simulated ambient humidity", icon: Droplets, tone: "normal" as const },
    { label: "Cooling status", value: latest ? (latest.coolingOn ? "ON" : "OFF") : "—", detail: activeRun ? (isLive ? "Relay state · LIVE" : "Compressor state · DEMO") : "No active cooling run", icon: Snowflake, tone: latest?.coolingOn ? "success" as const : "normal" as const },
    { label: "Sensor status", value: sensorStatusValue, detail: sensorStatusDetail, icon: Radio, tone: sensorFresh ? "success" as const : "warning" as const },
    { label: "Active alerts", value: String(activeAlerts.length).padStart(2, "0"), detail: isLive ? "Active alerts in SQLite" : "Warnings in this demo session", icon: BellRing, tone: activeAlerts.length > 0 ? "warning" as const : "success" as const },
    { label: optionalSensorLabel, value: optionalSensorValue, detail: optionalSensorDetail, icon: Gauge, tone: "normal" as const },
  ];

  return (
    <div className="mx-auto max-w-[1480px]">
      <PageHeading
        eyebrow="System overview"
        title="Smart Milk Chiller"
        description="AIoT-Based Intelligent Milk Cooling and Monitoring System"
        action={
          <Badge
            variant="outline"
            className={isLive
              ? "border-primary/30 bg-primary/10 px-3 py-1.5 text-primary"
              : "border-success/25 bg-success/10 px-3 py-1.5 text-success"}
          >
            {isLive ? `LIVE DATA · ${backendStatus.toUpperCase()}` : "DEMO DATA · SIMULATED"}
          </Badge>
        }
      />

      <BackendStatusBanner
        dataMode={dataMode}
        backendStatus={backendStatus}
        backendError={backendError}
        onRetry={() => void refreshLiveData()}
      />

      <section className="mb-6 grid gap-5 rounded-lg border bg-card p-5 shadow-sm sm:grid-cols-[minmax(0,1.3fr)_minmax(240px,0.7fr)] sm:items-center sm:p-7" aria-label="Current milk cooling status">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-medium text-muted-foreground">Live milk temperature</p>
            <span className="rounded-sm bg-primary/10 px-2 py-1 text-[10px] font-bold tracking-[0.08em] text-primary">
              {isLive ? "LIVE HTTP" : "SIMULATED"}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[48px] font-semibold leading-none tabular-nums text-foreground sm:text-[56px]">
              {latest?.milkTemperature.toFixed(1) ?? "—"}
            </span>
            <span className="text-xl font-medium text-muted-foreground">°C</span>
            <span className="ml-1 text-sm text-muted-foreground">Target {temperature(state.settings.targetTemperature)}</span>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {isLive ? "Last backend reading" : "Last simulated sensor reading"} · {latest ? formatTime(latest.timestamp) : "No reading yet"}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 border-t pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Cooling state</p>
            <p className="mt-2 flex items-center gap-2 text-lg font-semibold">
              <span className={`size-2.5 rounded-full ${latest?.coolingOn ? "bg-success" : "bg-muted-foreground"}`} />
              {latest ? (latest.coolingOn ? "ON" : "OFF") : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">{activeRun ? "Run in progress" : "Idle"}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Device connection</p>
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold">
              {(isLive ? backendStatus === "disconnected" : state.mode === "communication-failure")
                ? <WifiOff className="size-4 text-destructive" />
                : <Wifi className={`size-4 ${isLive && backendStatus === "stale" ? "text-warning" : "text-success"}`} />}
              {connectionText}
            </p>
            <p className="mt-1 truncate text-[11px] text-muted-foreground">
              {state.settings.deviceId} · {isLive ? "FastAPI/SQLite" : "No hardware"}
            </p>
          </div>
        </div>
      </section>

      <section className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4 xl:gap-4" aria-label="Key performance indicators">
        {kpis.map((item) => <MetricCard key={item.label} {...item} />)}
      </section>

      <div className="grid gap-7 xl:grid-cols-[minmax(0,1.65fr)_minmax(310px,0.85fr)]">
        <section className="min-w-0 rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <SectionHeading
            title="Milk cooling trend"
            detail={isLive ? "Recorded readings retrieved from FastAPI" : "Recorded readings from the current demo run"}
            action={
              <Button variant="outline" size="sm" asChild>
                <Link to="/live">Open live monitor <ChevronRight /></Link>
              </Button>
            }
          />
          {(activeRun?.readings ?? state.readings).length === 0 ? (
            <EmptyState
              title="No temperature readings yet"
              detail={isLive ? "Submit readings to POST /api/readings for this device to view the cooling trend." : "Waiting for simulated readings."}
            />
          ) : (
            <TelemetryChart readings={activeRun?.readings ?? state.readings} series={["milkTemperature"]} targetTemperature={state.settings.targetTemperature} height={260} />
          )}
        </section>

        <section className="min-w-0">
          <SectionHeading title="Recent alerts" detail={isLive ? "Persisted backend alert events" : "Current and recent demo events"} />
          {state.alerts.length === 0 ? (
            <EmptyState title="No alerts recorded" detail={isLive ? "No alerts are stored for this device in the backend." : "New warnings will appear here when the simulated readings meet a configured alert condition."} />
          ) : (
            <div className="space-y-3">
              {state.alerts.slice(0, 3).map((alert) => (
                <AlertRow key={alert.id} alert={alert} />
              ))}
              <Button variant="ghost" size="sm" asChild>
                <Link to="/alerts">View all alerts <ChevronRight /></Link>
              </Button>
            </div>
          )}
        </section>
      </div>

      <section className="mt-8 grid gap-7 border-t pt-6 lg:grid-cols-2">
        <div>
          <SectionHeading title="Current run" detail="Run status and initial conditions" />
          {activeRun ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border bg-card p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Run ID</p>
                <p className="mt-2 break-all font-mono text-sm font-semibold">{activeRun.id}</p>
                <p className="mt-2 text-xs text-muted-foreground">Started {formatDateTime(activeRun.startAt)}</p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <RunStatusBadge status={activeRun.status} />
                  <Button variant="link" size="sm" className="px-0" asChild>
                    <Link to="/runs/$runId" params={{ runId: activeRun.id }}>Details <ChevronRight /></Link>
                  </Button>
                </div>
              </div>
              <div className="rounded-lg border bg-card p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Run temperatures</p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div><p className="text-[11px] text-muted-foreground">Initial</p><p className="mt-1 font-semibold tabular-nums">{temperature(activeRun.initialTemperature)}</p></div>
                  <div><p className="text-[11px] text-muted-foreground">Current</p><p className="mt-1 font-semibold tabular-nums">{temperature(activeRun.finalTemperature)}</p></div>
                </div>
                <p className="mt-4 text-xs text-muted-foreground">Target {temperature(activeRun.targetTemperature)} · Duration {formatDuration(activeRun.startAt, Date.now())}</p>
              </div>
            </div>
          ) : (
            <EmptyState title="No active cooling run" detail="Start a run from Run Management to record an individual cooling session." />
          )}
        </div>
        <div>
          <SectionHeading title="Cooling performance" detail={isLive ? "Calculated from persisted backend readings" : "Calculated from recorded demo readings"} />
          {metrics ? (
            <div className="grid grid-cols-2 gap-3">
              <MetricCard label="Average cooling rate" value={metrics.averageCoolingRate === null ? "—" : `${metrics.averageCoolingRate.toFixed(3)} °C/min`} detail="Measured across available samples" icon={ArrowDownRight} tone="success" />
              <MetricCard label="Time to target" value={metrics.predictionAvailable && metrics.predictedMinutesToTarget !== null ? `${metrics.predictedMinutesToTarget.toFixed(0)} min` : "Unavailable"} detail="Linear estimate · not an AI prediction" icon={Timer} />
            </div>
          ) : (
            <EmptyState title="Performance unavailable" detail="Cooling metrics appear after a run has sensor readings." />
          )}
        </div>
      </section>
    </div>
  );
}

export function LiveMonitoringPage() {
  const { state, activeRun, dataMode, backendStatus, backendError, lastBackendCheckAt, refreshLiveData } = useChiller();
  const isLive = dataMode === "LIVE";
  const latest = state.readings[state.readings.length - 1];
  const hasReadings = state.readings.length > 0;
  const sensorAge = hasReadings ? Math.max(0, Math.floor((Date.now() - state.sensorLastSeenAt) / 1000)) : null;
  const sensorFresh = sensorAge !== null && sensorAge < state.settings.sensorTimeoutSeconds;
  const hasHotSide = !isLive || state.readings.some((reading) => reading.hotSideTemperature !== null);
  const hasCurrent = !isLive || state.readings.some((reading) => reading.currentDraw !== null);
  const seriesPanels: { title: string; detail: string; series: TelemetrySeries[]; value: string; icon: typeof Milk }[] = [
    { title: "Milk temperature", detail: isLive ? "DS18B20 probe (GPIO 5)" : "Cooling chamber", series: ["milkTemperature"], value: temperature(latest?.milkTemperature), icon: Milk },
    { title: "Ambient temperature", detail: isLive ? "DHT11 sensor (GPIO 4)" : "Room conditions", series: ["ambientTemperature"], value: temperature(latest?.ambientTemperature), icon: Activity },
    { title: "Relative humidity", detail: isLive ? "DHT11 sensor (GPIO 4)" : "Simulated humidity", series: ["humidity"], value: percent(latest?.humidity), icon: Droplets },
    ...(hasHotSide
      ? [{ title: "Hot-side temperature", detail: "Optional condenser channel", series: ["hotSideTemperature"] as TelemetrySeries[], value: temperature(latest?.hotSideTemperature), icon: Thermometer }]
      : []),
    ...(hasCurrent
      ? [{ title: "Electrical current", detail: "Optional current channel", series: ["currentDraw"] as TelemetrySeries[], value: latest?.currentDraw != null ? `${latest.currentDraw.toFixed(2)} A` : "—", icon: Zap }]
      : []),
  ];
  return (
    <div className="mx-auto max-w-[1480px]">
      <PageHeading
        eyebrow="Telemetry"
        title="Live monitoring"
        description={isLive
          ? `Polling FastAPI backend every ${state.settings.updateIntervalSeconds}s for device ${state.settings.deviceId}.`
          : "Five-second simulated feed with temperature, power, and equipment state."}
        action={
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={isLive ? "border-primary/30 bg-primary/10 text-primary" : "border-success/25 bg-success/10 text-success"}
            >
              {isLive ? "LIVE BACKEND" : "SIMULATED FEED"}
            </Badge>
            {isLive && (
              <Button variant="outline" size="sm" onClick={() => void refreshLiveData()}>
                Refresh
              </Button>
            )}
          </div>
        }
      />
      <BackendStatusBanner
        dataMode={dataMode}
        backendStatus={backendStatus}
        backendError={backendError}
        onRetry={() => void refreshLiveData()}
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm">
          {(isLive ? backendStatus === "disconnected" : state.mode === "communication-failure")
            ? <WifiOff className="size-5 text-destructive" />
            : <Wifi className={`size-5 ${isLive && backendStatus === "stale" ? "text-warning" : "text-success"}`} />}
          <div>
            <p className="text-xs font-medium">
              {isLive
                ? (backendStatus === "connected" ? "Backend API connected" : backendStatus === "stale" ? "Backend connected (stale)" : backendStatus === "connecting" ? "Connecting to backend..." : "Backend disconnected")
                : (state.mode === "communication-failure" ? "Communication lost" : "Demo connection active")}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {isLive
                ? (lastBackendCheckAt ? `Checked ${formatTime(lastBackendCheckAt)}` : "Awaiting health check")
                : "HTTP hardware link not configured"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm">
          <Radio className={`size-5 ${sensorFresh ? "text-success" : "text-warning"}`} />
          <div>
            <p className="text-xs font-medium">
              {!hasReadings ? "No sensor data" : sensorFresh ? "Sensor fresh" : "Sensor timed out"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {sensorAge === null ? "No samples stored yet" : `Last connected sample ${sensorAge}s ago`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm">
          <Snowflake className={`size-5 ${latest?.coolingOn ? "text-primary" : "text-muted-foreground"}`} />
          <div><p className="text-xs font-medium">Cooling {latest ? (latest.coolingOn ? "ON" : "OFF") : "—"}</p><p className="mt-0.5 text-[10px] text-muted-foreground">{activeRun ? "Active run" : "No active run"}</p></div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm">
          <Clock3 className="size-5 text-primary" />
          <div><p className="text-xs font-medium">Reading timestamp</p><p className="mt-0.5 text-[10px] text-muted-foreground">{latest ? formatTime(latest.timestamp) : "Waiting for data"}</p></div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {seriesPanels.map((panel) => (
          <section key={panel.title} className="min-w-0 rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-md bg-primary/10 text-primary"><panel.icon className="size-4" /></span>
                <div><h2 className="text-sm font-semibold">{panel.title}</h2><p className="mt-0.5 text-[11px] text-muted-foreground">{panel.detail}</p></div>
              </div>
              <p className="shrink-0 text-lg font-semibold tabular-nums">{panel.value}</p>
            </div>
            {(activeRun?.readings ?? state.readings).length === 0 ? (
              <EmptyState title="No chart samples" detail="Readings will plot here once persisted." />
            ) : (
              <TelemetryChart readings={activeRun?.readings ?? state.readings} series={panel.series} targetTemperature={panel.series.includes("milkTemperature") ? state.settings.targetTemperature : undefined} height={235} />
            )}
          </section>
        ))}
      </div>
      <section className="mt-7 rounded-lg border bg-card p-4 shadow-sm sm:p-5">
        <SectionHeading
          title="Latest sample values"
          detail={isLive ? "Persisted readings retrieved from FastAPI/SQLite." : "All displayed measurements are generated by the local demo simulator."}
        />
        {state.readings.length === 0 ? (
          <EmptyState title="No sensor readings recorded" detail="Post a reading to /api/readings or switch to DEMO MODE to simulate samples." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead><tr className="border-b text-[10px] uppercase tracking-[0.08em] text-muted-foreground"><th className="px-3 py-3 font-semibold">Timestamp</th><th className="px-3 py-3 font-semibold">Milk °C</th><th className="px-3 py-3 font-semibold">Ambient °C</th><th className="px-3 py-3 font-semibold">Humidity %</th><th className="px-3 py-3 font-semibold">Hot side °C</th><th className="px-3 py-3 font-semibold">Current A</th><th className="px-3 py-3 font-semibold">Cooling</th></tr></thead>
              <tbody>{state.readings.slice(-8).reverse().map((reading) => <tr key={reading.id} className="border-b last:border-0"><td className="px-3 py-3 tabular-nums text-muted-foreground">{formatDateTime(reading.timestamp)}</td><td className="px-3 py-3 font-semibold tabular-nums">{reading.milkTemperature.toFixed(2)}</td><td className="px-3 py-3 tabular-nums">{reading.ambientTemperature.toFixed(1)}</td><td className="px-3 py-3 tabular-nums">{reading.humidity !== null ? reading.humidity.toFixed(1) : "—"}</td><td className="px-3 py-3 tabular-nums">{reading.hotSideTemperature !== null ? reading.hotSideTemperature.toFixed(1) : "—"}</td><td className="px-3 py-3 tabular-nums">{reading.currentDraw !== null ? reading.currentDraw.toFixed(2) : "—"}</td><td className="px-3 py-3">{reading.coolingOn ? "ON" : "OFF"}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function RunManagementPage() {
  const { state, activeRun, startRun, stopRun, dataMode, backendStatus, backendError, isLiveOperationPending, refreshLiveData } = useChiller();
  const isLive = dataMode === "LIVE";
  const now = Date.now();
  return (
    <div className="mx-auto max-w-[1480px]">
      <PageHeading
        eyebrow="Operation control"
        title="Run management"
        description={isLive
          ? `Start and stop backend cooling runs for ${state.settings.deviceId}. One active run is allowed per device.`
          : "Start and stop individual demo cooling runs. One active run is allowed per device."}
      />
      <BackendStatusBanner
        dataMode={dataMode}
        backendStatus={backendStatus}
        backendError={backendError}
        onRetry={() => void refreshLiveData()}
      />
      <section className="mb-7 rounded-lg border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold">{activeRun ? "Cooling run in progress" : "Ready for a cooling run"}</h2><RunStatusBadge status={activeRun?.status ?? "IDLE"} /></div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {activeRun
                ? `Run ${activeRun.id} began ${formatDateTime(activeRun.startAt)}. Readings are saved separately for this run.`
                : isLive
                  ? "Start a run in SQLite to associate incoming sensor readings with a cooling session."
                  : "Start a run to capture a new set of simulated readings and calculate its cooling performance."}
            </p>
          </div>
          <div className="flex gap-2">
            {activeRun ? (
              <Button variant="destructive" disabled={isLiveOperationPending} onClick={() => void stopRun()}>
                <span className="size-2 rounded-sm bg-current" /> {isLiveOperationPending ? "Stopping..." : "Stop run"}
              </Button>
            ) : (
              <Button disabled={isLiveOperationPending} onClick={() => void startRun()}>
                <Play /> {isLiveOperationPending ? "Starting..." : "Start run"}
              </Button>
            )}
          </div>
        </div>
        {activeRun && (
          <div className="mt-6 grid grid-cols-2 gap-4 border-t pt-5 sm:grid-cols-4">
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Initial milk</p><p className="mt-1.5 text-base font-semibold tabular-nums">{temperature(activeRun.initialTemperature)}</p></div>
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Current milk</p><p className="mt-1.5 text-base font-semibold tabular-nums">{temperature(activeRun.finalTemperature)}</p></div>
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Target</p><p className="mt-1.5 text-base font-semibold tabular-nums">{temperature(activeRun.targetTemperature)}</p></div>
            <div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Duration</p><p className="mt-1.5 text-base font-semibold tabular-nums">{formatDuration(activeRun.startAt, now)}</p></div>
          </div>
        )}
      </section>
      <section>
        <SectionHeading title="Run records" detail="Each run retains its own temperature readings and alert count." />
        {state.runs.length === 0 ? (
          <EmptyState title="No runs recorded" detail={isLive ? "Start a run above or create one via POST /api/runs/start." : "Start a demo run to create a record."} />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
            <table className="w-full min-w-[900px] border-collapse text-left text-xs">
              <thead><tr className="border-b bg-muted/40 text-[10px] uppercase tracking-[0.08em] text-muted-foreground"><th className="px-4 py-3 font-semibold">Run ID</th><th className="px-4 py-3 font-semibold">Started</th><th className="px-4 py-3 font-semibold">Initial</th><th className="px-4 py-3 font-semibold">Current / final</th><th className="px-4 py-3 font-semibold">Duration</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Alerts</th><th className="px-4 py-3 font-semibold">Details</th></tr></thead>
              <tbody>{state.runs.map((run) => <tr key={run.id} className="border-b last:border-0"><td className="px-4 py-3 font-mono text-[11px] font-semibold">{run.id}</td><td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDateTime(run.startAt)}</td><td className="px-4 py-3 tabular-nums">{temperature(run.initialTemperature)}</td><td className="px-4 py-3 tabular-nums">{temperature(run.finalTemperature)}</td><td className="px-4 py-3 tabular-nums">{formatDuration(run.startAt, run.endAt ?? now)}</td><td className="px-4 py-3"><RunStatusBadge status={run.status} /></td><td className="px-4 py-3 tabular-nums">{run.alertCount}</td><td className="px-4 py-3"><Button variant="ghost" size="sm" asChild><Link to="/runs/$runId" params={{ runId: run.id }}>Open <ChevronRight /></Link></Button></td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function AnalyticsPage() {
  const { state, activeRun, dataMode } = useChiller();
  const isLive = dataMode === "LIVE";
  const run = activeRun ?? state.runs[0];
  const metrics = run
    ? calculateCoolingMetrics(run.readings, run.targetTemperature, run.startAt, run.endAt ?? Date.now())
    : null;
  const actualStatus = metrics?.actualMinutesToTarget === null || metrics?.actualMinutesToTarget === undefined
    ? "Not reached"
    : `${metrics.actualMinutesToTarget.toFixed(0)} min`;
  const forecast = metrics?.predictionAvailable && metrics.predictedMinutesToTarget !== null
    ? `${metrics.predictedMinutesToTarget.toFixed(0)} min`
    : "Prediction unavailable";
  return (
    <div className="mx-auto max-w-[1480px]">
      <PageHeading
        eyebrow="Cooling analysis"
        title="Analytics & prediction"
        description={isLive
          ? "Trend calculations use recorded backend time-series values. Forecasts are linear estimates, not trained machine-learning models."
          : "Trend calculations use recorded simulated time-series values. Forecasts are linear estimates, not machine-learning results."}
      />
      {!run || !metrics ? (
        <EmptyState title="Cooling analysis unavailable" detail="Start a run and collect sensor readings before the dashboard calculates cooling performance." />
      ) : (
        <>
          <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm">
            <div><p className="text-xs font-semibold">Analysis run</p><p className="mt-1 font-mono text-[11px] text-muted-foreground">{run.id} · {run.status}</p></div>
            <Badge variant="outline" className="border-primary/20 bg-primary/5 text-primary">{run.readings.length} recorded samples</Badge>
          </section>
          <section className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <MetricCard label="Initial temperature" value={temperature(metrics.initialTemperature)} detail="First valid run sample" icon={Thermometer} />
            <MetricCard label="Current temperature" value={temperature(metrics.currentTemperature)} detail="Latest connected sample" icon={Milk} />
            <MetricCard label="Total reduction" value={metrics.temperatureReduction === null ? "—" : `${metrics.temperatureReduction.toFixed(2)} °C`} detail="Initial minus current" icon={ArrowDownRight} tone="success" />
            <MetricCard label="Average cooling rate" value={metrics.averageCoolingRate === null ? "—" : `${metrics.averageCoolingRate.toFixed(3)} °C/min`} detail="Across valid run samples" icon={Activity} />
            <MetricCard label="Recent cooling rate" value={metrics.recentCoolingRate === null ? "—" : `${metrics.recentCoolingRate.toFixed(3)} °C/min`} detail="Most recent six samples" icon={Gauge} />
            <MetricCard label="Run duration" value={formatDuration(run.startAt, run.endAt ?? Date.now())} detail="Recorded run time" icon={Clock3} />
          </section>
          <div className="grid gap-7 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,0.8fr)]">
            <section className="min-w-0 rounded-lg border bg-card p-4 shadow-sm sm:p-5">
              <SectionHeading title="Observed cooling curve" detail={isLive ? "Milk temperature and configured run target (LIVE)" : "Milk temperature and configured demo target"} />
              {run.readings.length === 0 ? (
                <EmptyState title="No readings in this run" detail="Collect sensor samples for this run to view the cooling curve." />
              ) : (
                <TelemetryChart readings={run.readings} series={["milkTemperature"]} targetTemperature={run.targetTemperature} height={300} />
              )}
            </section>
            <section className="space-y-4">
              <div className="rounded-lg border bg-card p-5 shadow-sm">
                <SectionHeading title="Target-time analysis" detail="Measured values and current linear estimate" />
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4 border-b pb-3"><span className="text-xs text-muted-foreground">Predicted time remaining</span><strong className="text-sm">{forecast}</strong></div>
                  <div className="flex items-center justify-between gap-4 border-b pb-3"><span className="text-xs text-muted-foreground">Actual time to target</span><strong className="text-sm">{actualStatus}</strong></div>
                  <div className="flex items-center justify-between gap-4"><span className="text-xs text-muted-foreground">Expected total at current rate</span><strong className="text-sm">{metrics.estimatedTotalMinutes === null ? "Unavailable" : `${metrics.estimatedTotalMinutes.toFixed(0)} min`}</strong></div>
                </div>
                <p className="mt-4 rounded-md bg-muted/60 p-3 text-[11px] leading-5 text-muted-foreground">A forecast appears only with at least six valid samples and a measurable cooling trend. It is an experimental linear estimate from this run’s readings, not a validated ML prediction.</p>
              </div>
              <div className="rounded-lg border bg-card p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Settings2 className="size-4" /></div>
                  <div><h2 className="text-sm font-semibold">Anomaly analysis (Isolation Forest)</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Experimental offline workflow prepared in Python (`ml/`); not trained or validated without real labelled hardware readings.</p></div>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export function AlertsPage() {
  const { state, dataMode, backendStatus, backendError, acknowledgeAlert, resolveAlert, refreshLiveData } = useChiller();
  const isLive = dataMode === "LIVE";
  const active = state.alerts.filter((alert) => alert.status === "active");
  const resolved = state.alerts.filter((alert) => alert.status === "resolved");
  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeading
        eyebrow="System events"
        title="Alerts & warnings"
        description={isLive
          ? "Alerts retrieved from the FastAPI backend (POST/GET /api/alerts)."
          : "Condition alerts preserve their active state until recovery or manual resolution. Duplicate active alerts are suppressed."}
        action={<Badge variant="outline" className="border-warning/30 bg-warning/10 text-warning-foreground">{active.length} active</Badge>}
      />
      <BackendStatusBanner
        dataMode={dataMode}
        backendStatus={backendStatus}
        backendError={backendError}
        onRetry={() => void refreshLiveData()}
      />
      {isLive && (
        <div className="mb-6 rounded-lg border bg-muted/40 p-4 text-xs text-muted-foreground">
          LIVE mode displays alerts stored in SQLite via <code className="font-mono text-foreground">GET /api/alerts</code>. Remote acknowledgement and resolution endpoints are not implemented on the backend, so interactive acknowledgement/resolution is active in DEMO mode only.
        </div>
      )}
      <section className="mb-8">
        <SectionHeading title="Active alerts" detail={isLive ? "Active alerts reported to the backend." : "Acknowledge to record review, or resolve to close this alert."} />
        {active.length === 0 ? (
          <EmptyState title="No active alerts" detail={isLive ? "No active alerts recorded in SQLite for this device." : "All monitored demo conditions are currently clear."} />
        ) : (
          <div className="space-y-3">
            {active.map((alert) => (
              <AlertRow
                key={alert.id}
                alert={alert}
                {...(!isLive ? { onAcknowledge: acknowledgeAlert, onResolve: resolveAlert } : {})}
              />
            ))}
          </div>
        )}
      </section>
      <section>
        <SectionHeading title="Resolved events" detail="Recovery, cleared conditions, and manually resolved alerts." />
        {resolved.length === 0 ? (
          <EmptyState title="No resolved events" detail={isLive ? "No resolved alerts stored for this device." : "Resolved warnings will be retained here for this demo session."} />
        ) : (
          <div className="space-y-3">{resolved.map((alert) => <AlertRow key={alert.id} alert={alert} />)}</div>
        )}
      </section>
    </div>
  );
}

function exportRunReadings(runs: CoolingRun[], dataMode: DataMode) {
  const columns = ["data_source", "run_id", "timestamp_utc", "milk_temperature_c", "ambient_temperature_c", "humidity_percent", "hot_side_temperature_c", "current_draw_a", "cooling_on", "sensor_connected", "communication_connected"];
  const escapeCsv = (value: string | number | boolean | null) => {
    const text = value === null ? "" : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const sourceTag = dataMode === "LIVE" ? "LIVE_BACKEND" : "DEMO_SIMULATED";
  const rows = runs.flatMap((run) => run.readings.map((reading) => [
    sourceTag,
    run.id,
    new Date(reading.timestamp).toISOString(),
    reading.milkTemperature,
    reading.ambientTemperature,
    reading.humidity,
    reading.hotSideTemperature,
    reading.currentDraw,
    reading.coolingOn,
    reading.sensorConnected,
    reading.communicationConnected,
  ].map(escapeCsv).join(",")));
  const blob = new Blob([[columns.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = dataMode === "LIVE"
    ? "smart-milk-chiller-live-readings.csv"
    : "smart-milk-chiller-demo-readings.csv";
  anchor.click();
  window.URL.revokeObjectURL(url);
}

export function CoolingHistoryPage() {
  const { state, dataMode, backendStatus, backendError, refreshLiveData } = useChiller();
  const isLive = dataMode === "LIVE";
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const filteredRuns = useMemo(() => state.runs.filter((run) => {
    const matchSearch = run.id.toLowerCase().includes(query.trim().toLowerCase());
    const date = new Date(run.startAt).toISOString().slice(0, 10);
    const matchStatus = statusFilter === "all" || run.status === statusFilter;
    const matchFrom = !fromDate || date >= fromDate;
    const matchTo = !toDate || date <= toDate;
    return matchSearch && matchStatus && matchFrom && matchTo;
  }), [fromDate, query, state.runs, statusFilter, toDate]);

  return (
    <div className="mx-auto max-w-[1480px]">
      <PageHeading
        eyebrow="Recorded sessions"
        title="Cooling history"
        description={isLive
          ? "Search, filter, inspect, and export persisted backend run readings."
          : "Search, filter, inspect, and export run-specific simulated readings."}
        action={
          <Button variant="outline" onClick={() => exportRunReadings(filteredRuns, dataMode)} disabled={filteredRuns.length === 0}>
            <Download /> Export readings
          </Button>
        }
      />
      <BackendStatusBanner
        dataMode={dataMode}
        backendStatus={backendStatus}
        backendError={backendError}
        onRetry={() => void refreshLiveData()}
      />
      <section className="mb-5 grid gap-3 rounded-lg border bg-card p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-[minmax(180px,1.2fr)_minmax(140px,0.8fr)_minmax(140px,0.8fr)_minmax(150px,0.8fr)]">
        <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" aria-label="Search runs" placeholder="Search run ID" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        <label className="space-y-1"><span className="text-[10px] font-medium text-muted-foreground">Status</span><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger aria-label="Filter by run status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="RUNNING">Running</SelectItem><SelectItem value="COMPLETED">Completed</SelectItem><SelectItem value="ABORTED">Aborted</SelectItem><SelectItem value="FAULT">Fault</SelectItem></SelectContent></Select></label>
        <label className="space-y-1"><span className="text-[10px] font-medium text-muted-foreground">From date</span><Input type="date" aria-label="From date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
        <label className="space-y-1"><span className="text-[10px] font-medium text-muted-foreground">To date</span><Input type="date" aria-label="To date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
      </section>
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground"><span>{filteredRuns.length} run{filteredRuns.length === 1 ? "" : "s"}</span><span>{isLive ? "LIVE BACKEND RECORDS" : "DEMO RECORDS"}</span></div>
      {filteredRuns.length === 0 ? <EmptyState title="No matching runs" detail={isLive ? "No backend runs match the current filters." : "Adjust the search or date and status filters to see available demo sessions."} /> : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead><tr className="border-b bg-muted/40 text-[10px] uppercase tracking-[0.08em] text-muted-foreground"><th className="px-4 py-3 font-semibold">Run ID</th><th className="px-4 py-3 font-semibold">Date / start</th><th className="px-4 py-3 font-semibold">End time</th><th className="px-4 py-3 font-semibold">Initial</th><th className="px-4 py-3 font-semibold">Final</th><th className="px-4 py-3 font-semibold">Target</th><th className="px-4 py-3 font-semibold">Duration</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Alerts</th><th className="px-4 py-3 font-semibold"> </th></tr></thead>
            <tbody>{filteredRuns.map((run) => <tr key={run.id} className="border-b last:border-0"><td className="px-4 py-3 font-mono text-[11px] font-semibold">{run.id}</td><td className="px-4 py-3 whitespace-nowrap">{formatDateTime(run.startAt)}</td><td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{run.endAt ? formatDateTime(run.endAt) : "In progress"}</td><td className="px-4 py-3 tabular-nums">{temperature(run.initialTemperature)}</td><td className="px-4 py-3 tabular-nums">{temperature(run.finalTemperature)}</td><td className="px-4 py-3 tabular-nums">{temperature(run.targetTemperature)}</td><td className="px-4 py-3 tabular-nums">{formatDuration(run.startAt, run.endAt ?? Date.now())}</td><td className="px-4 py-3"><RunStatusBadge status={run.status} /></td><td className="px-4 py-3 tabular-nums">{run.alertCount}</td><td className="px-4 py-3"><Button variant="ghost" size="sm" asChild><Link to="/runs/$runId" params={{ runId: run.id }}>Open <ChevronRight /></Link></Button></td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SettingsPage() {
  const {
    state,
    saveSettings,
    dataMode,
    backendBaseUrl,
    backendStatus,
    backendError,
    lastBackendCheckAt,
    setDataMode,
    setBackendBaseUrl,
    testBackendConnection,
    refreshLiveData,
  } = useChiller();
  const [draft, setDraft] = useState<ChillerSettings>(state.settings);
  const [urlDraft, setUrlDraft] = useState(backendBaseUrl);
  const [saved, setSaved] = useState(false);
  useEffect(() => setDraft(state.settings), [state.settings]);
  useEffect(() => setUrlDraft(backendBaseUrl), [backendBaseUrl]);
  const setField = <K extends keyof ChillerSettings>(key: K, value: ChillerSettings[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setSaved(false);
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    saveSettings(draft);
    if (urlDraft.trim() && urlDraft.trim() !== backendBaseUrl) {
      setBackendBaseUrl(urlDraft.trim());
    }
    setSaved(true);
  };
  const handleTestConnection = () => {
    const trimmed = urlDraft.trim();
    if (trimmed && trimmed !== backendBaseUrl) {
      setBackendBaseUrl(trimmed);
    }
    void testBackendConnection(trimmed || backendBaseUrl);
  };

  return (
    <div className="mx-auto max-w-[1120px]">
      <PageHeading eyebrow="Device configuration" title="Device & settings" description="Switch between DEMO and LIVE HTTP mode, configure the FastAPI backend URL, and adjust device thresholds." />
      <div className="mb-6 flex gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4">
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-warning" />
        <div><p className="text-xs font-semibold text-warning-foreground">Demonstration settings & target guidance</p><p className="mt-1 text-xs leading-5 text-warning-foreground/85">The 6.0°C demo warning threshold and default 4.0°C UI target (earlier prototype notes also used 12–15°C) are configurable example limits, not validated food-safety setpoints. Confirm safe operating values before connecting physical cooling hardware.</p></div>
      </div>

      <section className="mb-6 rounded-lg border bg-card p-5 shadow-sm sm:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-md bg-primary/10 text-primary"><Wifi className="size-4" /></div>
            <div>
              <h2 className="text-sm font-semibold">Data source & FastAPI backend</h2>
              <p className="mt-1 text-xs text-muted-foreground">DEMO mode simulates readings locally; LIVE mode fetches real records from FastAPI/SQLite without generating fake samples.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant={dataMode === "DEMO" ? "default" : "outline"} size="sm" onClick={() => setDataMode("DEMO")}>
              DEMO MODE
            </Button>
            <Button type="button" variant={dataMode === "LIVE" ? "default" : "outline"} size="sm" onClick={() => setDataMode("LIVE")}>
              LIVE HTTP
            </Button>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
          <label className="space-y-1.5">
            <span className="text-xs font-medium">FastAPI backend base URL</span>
            <Input
              value={urlDraft}
              onChange={(event) => setUrlDraft(event.target.value)}
              placeholder="http://127.0.0.1:8000"
              aria-label="FastAPI backend base URL"
            />
          </label>
          <Button type="button" variant="outline" onClick={handleTestConnection} disabled={backendStatus === "connecting"}>
            {backendStatus === "connecting" ? "Testing..." : "Test connection"}
          </Button>
          {dataMode === "LIVE" && (
            <Button type="button" variant="secondary" onClick={() => void refreshLiveData()}>
              Sync LIVE data
            </Button>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">
            Status:{" "}
            <strong className={
              backendStatus === "connected"
                ? "text-success"
                : backendStatus === "stale"
                  ? "text-warning"
                  : backendStatus === "disconnected"
                    ? "text-destructive"
                    : "text-foreground"
            }>
              {backendStatus.toUpperCase()}
            </strong>
            {lastBackendCheckAt ? ` · Last checked ${formatTime(lastBackendCheckAt)}` : ""}
          </span>
          {backendError && <span className="text-destructive">{backendError}</span>}
        </div>
      </section>

      <form onSubmit={submit} className="rounded-lg border bg-card p-5 shadow-sm sm:p-7">
        <div className="mb-6 flex items-center gap-3 border-b pb-5"><div className="grid size-9 place-items-center rounded-md bg-primary/10 text-primary"><Settings2 className="size-4" /></div><div><h2 className="text-sm font-semibold">Device & threshold configuration</h2><p className="mt-1 text-xs text-muted-foreground">Saved in this browser; Device ID selects which backend device is monitored in LIVE mode.</p></div></div>
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <label className="space-y-1.5"><span className="text-xs font-medium">Device ID</span><Input value={draft.deviceId} onChange={(event) => setField("deviceId", event.target.value)} maxLength={40} /></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">Target temperature (°C)</span><Input type="number" step="0.1" value={draft.targetTemperature} onChange={(event) => setField("targetTemperature", Number(event.target.value))} /></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">Temperature warning threshold (°C)</span><Input type="number" step="0.1" value={draft.warningThreshold} onChange={(event) => setField("warningThreshold", Number(event.target.value))} /><span className="block text-[10px] text-muted-foreground">Default 6.0°C · demonstration warning only</span></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">Cooling failure threshold (°C / 6 readings)</span><Input type="number" min="0.01" step="0.01" value={draft.coolingFailureThreshold} onChange={(event) => setField("coolingFailureThreshold", Number(event.target.value))} /><span className="block text-[10px] text-muted-foreground">Minimum reduction for each six-reading window</span></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">Sensor timeout (seconds)</span><Input type="number" min="5" step="1" value={draft.sensorTimeoutSeconds} onChange={(event) => setField("sensorTimeoutSeconds", Number(event.target.value))} /><span className="block text-[10px] text-muted-foreground">Default 20 seconds</span></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">Data update interval (seconds)</span><Input type="number" min="1" step="1" value={draft.updateIntervalSeconds} onChange={(event) => setField("updateIntervalSeconds", Number(event.target.value))} /></label>
        </div>
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <p className="text-xs text-muted-foreground">
            API adapter: <span className="font-medium text-foreground">{dataMode === "LIVE" ? `${backendBaseUrl} (${backendStatus})` : "Standby (DEMO mode active)"}</span>
          </p>
          <div className="flex items-center gap-3">{saved && <span className="flex items-center gap-1 text-xs font-medium text-success"><Check className="size-4" /> Saved</span>}<Button type="submit">Save settings</Button></div>
        </div>
      </form>
      <section className="mt-7 grid gap-5 border-t pt-6 sm:grid-cols-2">
        <div><SectionHeading title="Scenario controls (DEMO mode)" detail="Choose a case from the top of any page when DEMO MODE is active." /><ul className="space-y-2 text-xs leading-5 text-muted-foreground"><li>Normal cooling · steady temperature reduction</li><li>Slow cooling · weak trend to exercise warning logic</li><li>Temperature rise · milk temperature increases</li><li>Sensor disconnected · timeout after the configured interval</li><li>Communication failure · stops new simulated readings</li><li>Cooling recovery · stronger cooling for recovery checks</li></ul></div>
        <div><SectionHeading title="System data path" detail="Intended hardware-to-dashboard pipeline." /><p className="rounded-lg border bg-card p-4 text-xs leading-6 text-muted-foreground">ESP32 → Wi-Fi → HTTP API → Python FastAPI → SQLite → Dashboard<br /><span className="font-medium text-foreground">{dataMode === "LIVE" ? `LIVE HTTP active against ${backendBaseUrl}` : "Currently running in local DEMO simulator mode."}</span></p></div>
      </section>
    </div>
  );
}

export function RunDetailPage({ runId }: { runId: string }) {
  const { state, dataMode, loadLiveRunDetails } = useChiller();
  const isLive = dataMode === "LIVE";
  useEffect(() => {
    if (isLive) {
      void loadLiveRunDetails(runId);
    }
  }, [isLive, loadLiveRunDetails, runId]);

  const run = state.runs.find((candidate) => candidate.id === runId);
  if (!run) {
    return <EmptyState title="Run not found" detail={isLive ? "This run was not found in the backend for the selected device." : "This run is not present in the saved demo history."} />;
  }
  const metrics = calculateCoolingMetrics(run.readings, run.targetTemperature, run.startAt, run.endAt ?? Date.now());
  const relatedAlerts = state.alerts.filter((alert) => alert.relatedRunId === run.id);
  return (
    <div className="mx-auto max-w-[1480px]">
      <PageHeading eyebrow="Run record" title="Cooling run details" description={`Individual analysis for ${run.id}. ${isLive ? "Readings are retrieved from the FastAPI/SQLite backend." : "Readings are simulated demo data."}`} action={<Button variant="outline" asChild><Link to="/runs">Back to runs</Link></Button>} />
      <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Run status" value={run.status} detail={run.endAt ? `Ended ${formatTime(run.endAt)}` : "Currently active"} icon={CircleCheck} tone={run.status === "COMPLETED" ? "success" : run.status === "FAULT" ? "critical" : "normal"} />
        <MetricCard label="Initial temperature" value={temperature(run.initialTemperature)} detail="First run sample" icon={Thermometer} />
        <MetricCard label="Final / current temperature" value={temperature(run.finalTemperature)} detail="Latest recorded run sample" icon={Milk} />
        <MetricCard label="Cooling duration" value={formatDuration(run.startAt, run.endAt ?? Date.now())} detail={`${run.readings.length} run readings`} icon={Timer} />
      </section>
      <div className="grid gap-7 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.8fr)]">
        <section className="min-w-0 rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <SectionHeading title="Run temperature curve" detail={`Target ${temperature(run.targetTemperature)} · ${isLive ? "Backend sensor history" : "Sensor readings are generated by demo mode"}`} />
          {run.readings.length === 0 ? (
            <EmptyState title="No readings stored for this run" detail="Readings assigned to this run will plot here once available." />
          ) : (
            <TelemetryChart
              readings={run.readings}
              series={[
                "milkTemperature",
                "ambientTemperature",
                ...(run.readings.some((r) => r.humidity !== null) ? ["humidity"] as const : []),
                ...(run.readings.some((r) => r.hotSideTemperature !== null) ? ["hotSideTemperature"] as const : []),
              ]}
              targetTemperature={run.targetTemperature}
              height={320}
            />
          )}
        </section>
        <section className="space-y-5">
          <div className="rounded-lg border bg-card p-5 shadow-sm">
            <SectionHeading title="Cooling analysis" detail="Computed from this run’s valid time series" />
            <div className="space-y-3 text-xs">
              <div className="flex justify-between gap-3 border-b pb-3"><span className="text-muted-foreground">Average cooling rate</span><strong>{metrics.averageCoolingRate === null ? "Unavailable" : `${metrics.averageCoolingRate.toFixed(3)} °C/min`}</strong></div>
              <div className="flex justify-between gap-3 border-b pb-3"><span className="text-muted-foreground">Recent rate</span><strong>{metrics.recentCoolingRate === null ? "Unavailable" : `${metrics.recentCoolingRate.toFixed(3)} °C/min`}</strong></div>
              <div className="flex justify-between gap-3 border-b pb-3"><span className="text-muted-foreground">Temperature reduction</span><strong>{metrics.temperatureReduction === null ? "—" : `${metrics.temperatureReduction.toFixed(2)} °C`}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-muted-foreground">Prediction</span><strong>{metrics.predictionAvailable && metrics.predictedMinutesToTarget !== null ? `${metrics.predictedMinutesToTarget.toFixed(0)} min remaining` : "Unavailable"}</strong></div>
            </div>
          </div>
          <div className="rounded-lg border bg-card p-5 shadow-sm">
            <SectionHeading title="Run metadata" />
            <dl className="space-y-3 text-xs"><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Device</dt><dd className="font-medium">{run.deviceId}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Started</dt><dd className="text-right">{formatDateTime(run.startAt)}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Ended</dt><dd className="text-right">{run.endAt ? formatDateTime(run.endAt) : "In progress"}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Related alerts</dt><dd>{relatedAlerts.length}</dd></div></dl>
            <Button variant="outline" className="mt-5 w-full" disabled={run.readings.length === 0} onClick={() => exportRunReadings([run], dataMode)}><Download /> Export run readings</Button>
          </div>
        </section>
      </div>
      <section className="mt-7 border-t pt-6">
        <SectionHeading title="Run alerts" detail="Alert events linked to this specific run." />
        {relatedAlerts.length === 0 ? <EmptyState title="No alerts for this run" detail="This run has no recorded alert events." /> : <div className="space-y-3">{relatedAlerts.map((alert) => <AlertRow key={alert.id} alert={alert} />)}</div>}
      </section>
    </div>
  );
}