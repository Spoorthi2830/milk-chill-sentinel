import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/analytics")({
  head: () => ({ meta: [
    { title: "Analytics & Prediction — SMART MILK CHILLER" },
    { name: "description", content: "Review cooling rates, temperature reduction, target-time estimates, and time-series analysis." },
    { property: "og:title", content: "Analytics & Prediction — SMART MILK CHILLER" },
    { property: "og:description", content: "Cooling performance estimates derived from simulated run readings, without fabricated AI output." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AnalyticsPage,
});