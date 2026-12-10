import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { SensorReading } from "@/lib/chiller/types";

export type TelemetrySeries =
  | "milkTemperature"
  | "hotSideTemperature"
  | "ambientTemperature"
  | "humidity"
  | "currentDraw";

const seriesDetails: Record<TelemetrySeries, { name: string; color: string }> = {
  milkTemperature: { name: "Milk temperature", color: "var(--color-chart-1)" },
  hotSideTemperature: { name: "Hot-side temperature", color: "var(--color-chart-3)" },
  ambientTemperature: { name: "Ambient temperature", color: "var(--color-chart-2)" },
  humidity: { name: "Humidity", color: "var(--color-chart-5)" },
  currentDraw: { name: "Current draw", color: "var(--color-chart-4)" },
};

function tickTime(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(11, 16);
}

export function TelemetryChart({
  readings,
  series,
  targetTemperature,
  height = 270,
}: {
  readings: SensorReading[];
  series: TelemetrySeries[];
  targetTemperature?: number | undefined;
  height?: number;
}) {
  const data = readings.slice(-90);
  return (
    <div className="w-full" style={{ height }} role="img" aria-label="Sensor readings over time">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="timestamp"
            tickFormatter={tickTime}
            minTickGap={34}
            tick={{ fill: "var(--color-muted-foreground)", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={44}
            tick={{ fill: "var(--color-muted-foreground)", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            domain={["auto", "auto"]}
          />
          <Tooltip
            labelFormatter={(value) => `${tickTime(Number(value))} UTC`}
            formatter={(value, name) => [
              `${Number(value).toFixed(2)} ${name === "Current draw" ? "A" : name === "Humidity" ? "%" : "°C"}`,
              name,
            ]}
          />
          <Legend verticalAlign="top" height={28} iconType="plainline" />
          {targetTemperature !== undefined && series.includes("milkTemperature") && (
            <ReferenceLine
              y={targetTemperature}
              stroke="var(--color-muted-foreground)"
              strokeDasharray="5 5"
              label={{ value: "Target", fill: "var(--color-muted-foreground)", fontSize: 10 }}
            />
          )}
          {series.map((key) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={seriesDetails[key].name}
              stroke={seriesDetails[key].color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 3 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}