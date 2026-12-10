import { useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  CircleDot,
  History,
  LayoutDashboard,
  Menu,
  Milk,
  Play,
  Settings,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getScenarioLabel, isScenarioMode, useChiller } from "@/lib/chiller/context";
import type { ScenarioMode } from "@/lib/chiller/types";

const navigation = [
  { title: "Overview", to: "/", icon: LayoutDashboard },
  { title: "Live monitoring", to: "/live", icon: Activity },
  { title: "Run management", to: "/runs", icon: Play },
  { title: "Analytics & prediction", to: "/analytics", icon: BarChart3 },
  { title: "Alerts & warnings", to: "/alerts", icon: Bell },
  { title: "Cooling history", to: "/history", icon: History },
  { title: "Device & settings", to: "/settings", icon: Settings },
] as const;

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const { state, dataMode, backendStatus, backendBaseUrl } = useChiller();
  const activeAlerts = state.alerts.filter((alert) => alert.status === "active").length;
  const liveConnected = backendStatus === "connected";
  const liveStale = backendStatus === "stale";
  const liveConnecting = backendStatus === "connecting";

  const sidebarBadgeColor = dataMode === "DEMO"
    ? "bg-success"
    : liveConnected
      ? "bg-primary"
      : liveStale || liveConnecting
        ? "bg-warning"
        : "bg-destructive";
  const sidebarBadgeLabel = dataMode === "DEMO"
    ? "SIMULATION ACTIVE"
    : liveConnected
      ? "LIVE API CONNECTED"
      : liveStale
        ? "LIVE DATA STALE"
        : liveConnecting
          ? "CONNECTING TO API"
          : "BACKEND DISCONNECTED";
  const sidebarBadgeDetail = dataMode === "DEMO"
    ? "No physical device connected"
    : `${state.settings.deviceId} · ${backendBaseUrl}`;

  return (
    <>
      <div className="flex h-[76px] items-center gap-3 border-b border-sidebar-border px-5">
        <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <Milk className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold tracking-[0.08em] text-sidebar-foreground">
            SMART MILK
          </p>
          <p className="truncate text-[11px] text-sidebar-foreground/65">CHILLER SYSTEM</p>
        </div>
        {onNavigate && (
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto text-sidebar-foreground hover:bg-sidebar-accent md:hidden"
            aria-label="Close navigation"
            onClick={onNavigate}
          >
            <X />
          </Button>
        )}
      </div>
      <div className="px-5 pb-3 pt-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/50">
          Monitoring
        </p>
      </div>
      <nav className="flex-1 space-y-1 px-3" aria-label="Main navigation">
        {navigation.map((item) => {
          const Icon = item.icon;
          const selected = pathname === item.to ||
            (item.to !== "/" && pathname.startsWith(item.to));
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              aria-current={selected ? "page" : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-md px-3 text-[13px] font-medium transition-colors ${
                selected
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
              }`}
            >
              <Icon className="size-[17px] shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              {item.to === "/alerts" && activeAlerts > 0 && (
                <span className="grid min-w-5 place-items-center rounded-sm bg-warning px-1 text-[10px] font-semibold text-warning-foreground">
                  {activeAlerts}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="m-3 mt-6 rounded-md border border-sidebar-border bg-sidebar-accent/55 p-3">
        <div className="flex items-center gap-2">
          <span className="relative flex size-2">
            {(dataMode === "DEMO" || liveConnected) && (
              <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-50 ${sidebarBadgeColor}`} />
            )}
            <span className={`relative inline-flex size-2 rounded-full ${sidebarBadgeColor}`} />
          </span>
          <span className="text-[10px] font-semibold tracking-[0.08em] text-sidebar-foreground">
            {sidebarBadgeLabel}
          </span>
        </div>
        <p className="mt-2 truncate text-[11px] leading-4 text-sidebar-foreground/65" title={sidebarBadgeDetail}>
          {sidebarBadgeDetail}
        </p>
      </div>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const { state, dataMode, backendStatus, setDataMode, setScenario, refreshLiveData } = useChiller();
  const activeTitle = pathname.startsWith("/runs/")
    ? "Run details"
    : navigation.find((item) => item.to === pathname)?.title ?? "Smart Milk Chiller";
  const connected = dataMode === "DEMO"
    ? state.mode !== "communication-failure"
    : backendStatus === "connected" || backendStatus === "stale";
  const headerConnectionText = dataMode === "DEMO"
    ? (connected ? "Simulated feed" : "Communication lost")
    : backendStatus === "connected"
      ? "Backend connected"
      : backendStatus === "stale"
        ? "Sensor data stale"
        : backendStatus === "connecting"
          ? "Connecting..."
          : "Backend disconnected";

  return (
    <div className="flex min-h-screen w-full bg-muted/35 text-foreground">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[252px] flex-col bg-sidebar text-sidebar-foreground md:flex">
        <SidebarContent />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <Button
            variant="ghost"
            className="absolute inset-0 h-full w-full cursor-default rounded-none bg-foreground/35 hover:bg-foreground/35"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[min(84vw,300px)] flex-col bg-sidebar text-sidebar-foreground shadow-xl">
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col md:ml-[252px]">
        <header className="sticky top-0 z-20 flex min-h-[72px] flex-wrap items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="md:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu />
            </Button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{activeTitle}</p>
              <p className="hidden truncate text-xs text-muted-foreground sm:block">
                AIoT-Based Intelligent Milk Cooling and Monitoring System
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            <Select
              value={dataMode}
              onValueChange={(value) => {
                if (value === "DEMO" || value === "LIVE") setDataMode(value);
              }}
            >
              <SelectTrigger
                className={`h-8 w-[124px] text-[10px] font-bold tracking-[0.08em] ${
                  dataMode === "LIVE"
                    ? "border-primary/35 bg-primary/10 text-primary"
                    : "border-success/30 bg-success/10 text-success"
                }`}
                aria-label="Data mode"
              >
                <CircleDot className="size-3.5 shrink-0" aria-hidden="true" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="DEMO">DEMO MODE</SelectItem>
                <SelectItem value="LIVE">LIVE HTTP</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
              {connected ? (
                <Wifi className={`size-4 ${dataMode === "LIVE" && backendStatus === "stale" ? "text-warning" : "text-success"}`} aria-hidden="true" />
              ) : (
                <WifiOff className="size-4 text-destructive" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{headerConnectionText}</span>
            </div>
            {dataMode === "DEMO" ? (
              <Select
                value={state.mode}
                onValueChange={(value) => {
                  if (isScenarioMode(value)) setScenario(value as ScenarioMode);
                }}
              >
                <SelectTrigger className="h-9 w-[154px] bg-background text-xs sm:w-[190px]" aria-label="Demo scenario">
                  <SelectValue placeholder="Demo scenario" />
                </SelectTrigger>
                <SelectContent align="end">
                  {(
                    [
                      "normal",
                      "slow-cooling",
                      "temperature-rise",
                      "sensor-disconnected",
                      "communication-failure",
                      "cooling-recovery",
                    ] as ScenarioMode[]
                  ).map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {getScenarioLabel(mode)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Button variant="outline" size="sm" onClick={() => void refreshLiveData()}>
                Sync LIVE
              </Button>
            )}
          </div>
        </header>
        <main className="w-full flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
          {children}
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-background px-4 py-3 text-[11px] text-muted-foreground sm:px-6 lg:px-8">
          <span>
            {dataMode === "DEMO"
              ? "SMART MILK CHILLER · Engineering demonstration"
              : "SMART MILK CHILLER · FastAPI LIVE integration"}
          </span>
          <span>
            {dataMode === "DEMO"
              ? "Simulation only · No validated operating limits"
              : "LIVE HTTP mode · Values retrieved from FastAPI/SQLite"}
          </span>
        </footer>
      </div>
    </div>
  );
}