import type { LucideIcon } from "lucide-react";

interface MetricCardProps {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: "normal" | "warning" | "critical" | "success";
}

const iconTones = {
  normal: "bg-primary/10 text-primary",
  warning: "bg-warning/15 text-warning",
  critical: "bg-destructive/10 text-destructive",
  success: "bg-success/10 text-success",
};

export function MetricCard({ label, value, detail, icon: Icon, tone = "normal" }: MetricCardProps) {
  return (
    <article className="min-w-0 rounded-lg border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium leading-5 text-muted-foreground">{label}</p>
        <span className={`grid size-8 shrink-0 place-items-center rounded-md ${iconTones[tone]}`}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-3 break-words text-[24px] font-semibold leading-tight tabular-nums text-foreground">
        {value}
      </p>
      <p className="mt-1 break-words text-[11px] leading-4 text-muted-foreground">{detail}</p>
    </article>
  );
}