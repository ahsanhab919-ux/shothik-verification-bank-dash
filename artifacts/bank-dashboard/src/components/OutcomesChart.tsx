import { useMemo } from "react";
import { useListCases, getListCasesQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { format, subDays, startOfDay, parseISO, isAfter } from "date-fns";
import { BarChart2 } from "lucide-react";

interface DayStat {
  day: string;
  approved: number;
  rejected: number;
  review: number;
  pending: number;
  processing: number;
}

const STATUS_COLORS: Record<string, string> = {
  approved: "#10b981",
  rejected: "#ef4444",
  review: "#f59e0b",
  pending: "#6366f1",
  processing: "#3b82f6",
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  const hasData = payload.some((p: any) => p.value > 0);
  if (!hasData) return null;
  return (
    <div className="bg-card border border-border/60 rounded-lg shadow-lg p-3 text-xs space-y-1.5 min-w-[140px]">
      <p className="font-mono font-semibold text-foreground/80 mb-2">{label}</p>
      {payload
        .filter((p: any) => p.value > 0)
        .map((p: any) => (
          <div key={p.name} className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-sm shrink-0"
                style={{ background: p.fill }}
              />
              <span className="capitalize text-muted-foreground">{p.name}</span>
            </div>
            <span className="font-mono font-bold text-foreground">{p.value}</span>
          </div>
        ))}
    </div>
  );
};

export function OutcomesChart() {
  const { data, isLoading } = useListCases(
    { limit: 1000 },
    { query: { queryKey: getListCasesQueryKey({ limit: 1000 }), refetchInterval: 60000 } }
  );

  const chartData: DayStat[] = useMemo(() => {
    const today = startOfDay(new Date());
    const days: DayStat[] = Array.from({ length: 14 }, (_, i) => {
      const d = subDays(today, 13 - i);
      return {
        day: format(d, "MMM d"),
        approved: 0,
        rejected: 0,
        review: 0,
        pending: 0,
        processing: 0,
      };
    });

    if (!data?.cases) return days;

    const cutoff = subDays(today, 14);
    for (const c of data.cases) {
      const created = startOfDay(parseISO(c.createdAt));
      if (!isAfter(created, cutoff)) continue;
      const label = format(created, "MMM d");
      const slot = days.find((d) => d.day === label);
      if (!slot) continue;
      const key = c.status as keyof Omit<DayStat, "day">;
      if (key in slot) slot[key]++;
    }

    // Trim leading zero-rows so the chart starts where data begins
    const firstNonEmpty = days.findIndex((d) =>
      ["approved", "rejected", "review", "pending", "processing"].some(
        (k) => d[k as keyof Omit<DayStat, "day">] > 0
      )
    );
    return firstNonEmpty >= 0 ? days.slice(firstNonEmpty) : days.slice(-7);
  }, [data]);

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur col-span-full">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <BarChart2 className="h-4 w-4 text-primary" />
          Verification Outcomes
          <span className="ml-auto text-[10px] font-mono text-muted-foreground font-normal">
            LAST 14 DAYS
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="h-[220px] flex items-end gap-2 pb-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton
                key={i}
                className="flex-1 rounded-sm"
                style={{ height: `${30 + Math.random() * 60}%` }}
              />
            ))}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart
              data={chartData}
              margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
              barCategoryGap="28%"
              barGap={2}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="hsl(var(--border))"
                opacity={0.5}
              />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))", fontFamily: "monospace" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                width={28}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
              <Legend
                iconType="square"
                iconSize={8}
                formatter={(value) => (
                  <span style={{ fontSize: 11, color: "hsl(var(--muted-foreground))", textTransform: "capitalize", fontFamily: "monospace" }}>
                    {value}
                  </span>
                )}
              />
              <Bar dataKey="approved" fill={STATUS_COLORS.approved} radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Bar dataKey="rejected" fill={STATUS_COLORS.rejected} radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Bar dataKey="review" fill={STATUS_COLORS.review} radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Bar dataKey="pending" fill={STATUS_COLORS.pending} radius={[3, 3, 0, 0]} maxBarSize={24} />
              <Bar dataKey="processing" fill={STATUS_COLORS.processing} radius={[3, 3, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
