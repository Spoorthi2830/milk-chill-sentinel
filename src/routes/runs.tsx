import { createFileRoute, Outlet, useMatch } from "@tanstack/react-router";
import { RunManagementPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/runs")({
  head: () => ({ meta: [
    { title: "Run Management — SMART MILK CHILLER" },
    { name: "description", content: "Start, stop, and review individual simulated milk cooling runs and their sensor readings." },
    { property: "og:title", content: "Run Management — SMART MILK CHILLER" },
    { property: "og:description", content: "Manage chiller demo runs with unique IDs, status, duration, and per-run readings." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: RunsRouteComponent,
});

function RunsRouteComponent() {
  const detailMatch = useMatch({ from: "/runs/$runId", shouldThrow: false });
  return detailMatch ? <Outlet /> : <RunManagementPage />;
}