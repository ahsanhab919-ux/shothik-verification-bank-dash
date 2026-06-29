import { useGetAnalytics, getGetAnalyticsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { Users } from "lucide-react";

const OFFICER_COLORS = ["#6366f1", "#10b981", "#f59e0b", "#3b82f6", "#8b5cf6"];

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border/60 rounded-lg shadow-lg p-3 text-xs space-y-1 min-w-[160px]">
      <p className="font-semibold text-foreground/80 mb-1.5 truncate">{label}</p>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex justify-between gap-4">
          <span className="text-muted-foreground capitalize">{p.dataKey}</span>
          <span className="font-mono font-bold">{p.value}</span>
        </div>
      ))}
    </div>
  );
};

export function OfficerWorkloadChart() {
  const { data, isLoading } = useGetAnalytics({
    query: { queryKey: getGetAnalyticsQueryKey(), refetchInterval: 60000 },
  });

  const workload = data?.officerWorkload ?? [];
  const approvalRate = data?.approvalRate ?? 0;

  const chartData = workload.map((w, i) => ({
    name: w.officer.split(" ").slice(1).join(" ") || w.officer,
    total: w.total,
    approved: w.approved,
    rejected: w.rejected,
    pending: w.pending + w.review,
    color: OFFICER_COLORS[i % OFFICER_COLORS.length],
  }));

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" />
          Officer Workload
          {!isLoading && approvalRate > 0 && (
            <span className="ml-auto text-[10px] font-mono text-emerald-600 font-normal bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
              {approvalRate}% APPROVAL RATE
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}
          </div>
        ) : workload.length === 0 ? (
          <div className="h-[180px] flex items-center justify-center text-sm text-muted-foreground">
            No assigned cases yet
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={180}>
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 0, right: 8, left: 0, bottom: 0 }}
              barCategoryGap="30%"
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" opacity={0.4} />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={72}
                tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.3 }} />
              <Bar dataKey="approved" stackId="a" fill="#10b981" maxBarSize={16} radius={[0, 0, 0, 0]} name="approved" />
              <Bar dataKey="rejected" stackId="a" fill="#ef4444" maxBarSize={16} name="rejected" />
              <Bar dataKey="pending" stackId="a" fill="#f59e0b" maxBarSize={16} radius={[0, 3, 3, 0]} name="pending/review" />
            </BarChart>
          </ResponsiveContainer>
        )}

        {/* Legend */}
        {!isLoading && workload.length > 0 && (
          <div className="flex items-center gap-3 mt-2 text-[10px] font-mono text-muted-foreground">
            {[
              { color: "#10b981", label: "Approved" },
              { color: "#ef4444", label: "Rejected" },
              { color: "#f59e0b", label: "Pending/Review" },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-sm" style={{ background: item.color }} />
                {item.label}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
