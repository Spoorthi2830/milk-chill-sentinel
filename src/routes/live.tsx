import { createFileRoute } from "@tanstack/react-router";
import { LiveMonitoringPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/live")({
  head: () => ({ meta: [
    { title: "Live Monitoring — SMART MILK CHILLER" },
    { name: "description", content: "Inspect simulated milk, condenser, ambient, and current readings with freshness and connection status." },
    { property: "og:title", content: "Live Monitoring — SMART MILK CHILLER" },
    { property: "og:description", content: "Real-time demo telemetry and cooling state for the Smart Milk Chiller." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: LiveMonitoringPage,
});