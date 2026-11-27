import { createFileRoute } from "@tanstack/react-router";
import { OverviewPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SMART MILK CHILLER — Overview" },
      { name: "description", content: "Monitor simulated milk cooling, device status, run performance, and alerts in the Smart Milk Chiller dashboard." },
      { property: "og:title", content: "SMART MILK CHILLER — Overview" },
      { property: "og:description", content: "A clearly labeled demo dashboard for intelligent milk cooling and monitoring." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OverviewPage,
});
