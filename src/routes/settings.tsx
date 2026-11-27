import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [
    { title: "Device & Settings — SMART MILK CHILLER" },
    { name: "description", content: "Configure demo device identity, target, warning and cooling thresholds, sensor timeout, and update interval." },
    { property: "og:title", content: "Device & Settings — SMART MILK CHILLER" },
    { property: "og:description", content: "Adjust clearly marked demonstration settings for the Smart Milk Chiller prototype." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SettingsPage,
});