import { createFileRoute } from "@tanstack/react-router";
import { CoolingHistoryPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/history")({
  head: () => ({ meta: [
    { title: "Cooling History — SMART MILK CHILLER" },
    { name: "description", content: "Search and filter historical demo runs, inspect cooling details, and export recorded readings as CSV." },
    { property: "og:title", content: "Cooling History — SMART MILK CHILLER" },
    { property: "og:description", content: "Browse chiller run history and export each run’s simulated sensor series." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: CoolingHistoryPage,
});