import { createFileRoute } from "@tanstack/react-router";
import { RunDetailPage } from "@/components/chiller/pages";

export const Route = createFileRoute("/runs/$runId")({
  head: () => ({ meta: [
    { title: "Run Details — SMART MILK CHILLER" },
    { name: "description", content: "Inspect run-specific cooling curves, rates, sensor readings, and linked alerts." },
    { property: "og:title", content: "Run Details — SMART MILK CHILLER" },
    { property: "og:description", content: "Detailed simulated cooling analysis for a Smart Milk Chiller run." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: RunDetailRoute,
});

function RunDetailRoute() {
  const { runId } = Route.useParams();
  return <RunDetailPage runId={runId} />;
}