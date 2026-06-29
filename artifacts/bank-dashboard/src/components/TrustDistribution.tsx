import { useMemo } from "react";
import { useListCases, getListCasesQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { ShieldAlert } from "lucide-react";

const TIERS = [
  { label: "High Risk", range: "0 – 20", min: 0, max: 20, color: "#ef4444", bg: "bg-red-500/10", text: "text-red-400", border: "border-red-500/20" },
  { label: "Elevated", range: "21 – 50", min: 21, max: 50, color: "#f59e0b", bg: "bg-amber-500/10", text: "text-amber-400", border: "border-amber-500/20" },
  { label: "Moderate", range: "51 – 80", min: 51, max: 80, color: "#6366f1", bg: "bg-indigo-500/10", text: "text-indigo-400", border: "border-indigo-500/20" },
  { label: "Verified", range: "81 – 100", min: 81, max: 100, color: "#10b981", bg: "bg-emerald-500/10", text: "text-emerald-400", border: "border-emerald-500/20" },
];

const CustomTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const d = payload[0];
  return (
    <div className="bg-card border border-border/60 rounded-lg shadow-lg px-3 py-2 text-xs">
      <p className="font-mono font-semibold" style={{ color: d.payload.color }}>{d.name}</p>
      <p className="text-muted-foreground mt-0.5">
        {d.value} case{d.value !== 1 ? "s" : ""} &nbsp;·&nbsp;{d.payload.pct}%
      </p>
    </div>
  );
};

const RADIAN = Math.PI / 180;
function CustomLabel({ cx, cy, midAngle, innerRadius, outerRadius, pct }: any) {
  if (pct < 8) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="fill-white font-mono" fontSize={11} fontWeight={700}>
      {pct}%
    </text>
  );
}

export function TrustDistribution() {
  const { data, isLoading } = useListCases(
    { limit: 1000 },
    { query: { queryKey: getListCasesQueryKey({ limit: 1000 }), refetchInterval: 60000 } }
  );

  const { slices, total, avg } = useMemo(() => {
    const cases = data?.cases ?? [];
    const total = cases.length;
    const counts = TIERS.map((t) => ({
      ...t,
      count: cases.filter((c) => c.trustScore >= t.min && c.trustScore <= t.max).length,
    }));
    const sum = cases.reduce((s, c) => s + (c.trustScore ?? 0), 0);
    const avg = total ? Math.round(sum / total) : 0;
    const slices = counts.map((t) => ({
      name: t.label,
      value: t.count,
      color: t.color,
      pct: total ? Math.round((t.count / total) * 100) : 0,
    }));
    return { slices, total, avg };
  }, [data]);

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-primary" />
          Risk Profile
          <span className="ml-auto text-[10px] font-mono text-muted-foreground font-normal">
            TRUST SCORE DIST.
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex flex-col items-center gap-4">
            <Skeleton className="h-[160px] w-[160px] rounded-full" />
            <div className="w-full space-y-2">
              {TIERS.map((t) => <Skeleton key={t.label} className="h-9 w-full rounded-md" />)}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            {/* Donut */}
            <div className="relative w-full" style={{ height: 180 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={slices}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="value"
                    labelLine={false}
                    label={<CustomLabel />}
                  >
                    {slices.map((s, i) => (
                      <Cell key={i} fill={s.color} stroke="transparent" />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              {/* Centre label */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-bold tabular-nums">{avg}</span>
                <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">avg score</span>
              </div>
            </div>

            {/* Tier breakdown */}
            <div className="w-full space-y-2">
              {TIERS.map((tier, i) => {
                const s = slices[i];
                return (
                  <div
                    key={tier.label}
                    className={`flex items-center justify-between rounded-md border px-3 py-2 ${tier.bg} ${tier.border}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full shrink-0`} style={{ background: tier.color }} />
                      <span className={`text-xs font-semibold ${tier.text}`}>{tier.label}</span>
                      <span className="text-[10px] font-mono text-muted-foreground">{tier.range}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-foreground">{s.value}</span>
                      <span className="text-[10px] font-mono text-muted-foreground w-8 text-right">{s.pct}%</span>
                    </div>
                  </div>
                );
              })}

              <div className="flex justify-between items-center pt-1 px-1">
                <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wide">Total cases</span>
                <span className="text-xs font-mono font-bold">{total}</span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
