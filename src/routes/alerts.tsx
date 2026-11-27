import { createFileRoute } from "@tanstack/react-router";
import { AlertsPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/alerts")({
  head: () => ({ meta: [
    { title: "Alerts & Warnings — SMART MILK CHILLER" },
    { name: "description", content: "Review, acknowledge, and resolve cooling, temperature, sensor, and communication alerts." },
    { property: "og:title", content: "Alerts & Warnings — SMART MILK CHILLER" },
    { property: "og:description", content: "Track active and resolved events from the Smart Milk Chiller demo alert engine." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AlertsPage,
});