import { useGetMetrics, useListAgents, useGetAnalytics, getGetMetricsQueryKey, getListAgentsQueryKey, getGetAnalyticsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Activity, CheckCircle2, Clock, XCircle } from "lucide-react";
import { LiveActivityLog } from "@/components/LiveActivityLog";
import { OutcomesChart } from "@/components/OutcomesChart";
import { TrustDistribution } from "@/components/TrustDistribution";
import { OfficerWorkloadChart } from "@/components/OfficerWorkloadChart";

export default function Dashboard() {
  const { data: metrics, isLoading: isMetricsLoading } = useGetMetrics({
    query: { queryKey: getGetMetricsQueryKey(), refetchInterval: 30000 },
  });

  const { data: agents, isLoading: isAgentsLoading } = useListAgents({
    query: { queryKey: getListAgentsQueryKey(), refetchInterval: 30000 },
  });

  const { data: analytics } = useGetAnalytics({
    query: { queryKey: getGetAnalyticsQueryKey(), refetchInterval: 60000 },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Command Center</h1>
        <p className="text-muted-foreground mt-1">
          Real-time verification system status and metrics.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Total Cases"
          value={metrics?.totalCases}
          isLoading={isMetricsLoading}
          icon={Activity}
        />
        <MetricCard
          title="Pending Review"
          value={metrics?.pendingCases}
          isLoading={isMetricsLoading}
          icon={Clock}
          color="text-amber-500"
        />
        <MetricCard
          title="Approved Today"
          value={metrics?.approvedToday}
          isLoading={isMetricsLoading}
          icon={CheckCircle2}
          color="text-emerald-500"
        />
        <MetricCard
          title="Rejected Today"
          value={metrics?.rejectedToday}
          isLoading={isMetricsLoading}
          icon={XCircle}
          color="text-destructive"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-7">
        <div className="lg:col-span-5">
          <OutcomesChart />
        </div>
        <div className="lg:col-span-2">
          <TrustDistribution />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <OfficerWorkloadChart />

        <Card className="border-border/50 bg-card/50 backdrop-blur">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">System Overview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {[
                { label: "Avg Trust Score", value: `${analytics?.approvalRate ?? 0}% approval rate`, color: "text-emerald-600" },
                { label: "Processing", value: `${metrics?.processingCases ?? 0} cases under AI review`, color: "text-blue-600" },
                { label: "Manual Review", value: `${metrics?.reviewCases ?? 0} cases awaiting officer`, color: "text-amber-600" },
                { label: "Agent Uptime", value: `${metrics?.agentUptime ?? 0}%`, color: "text-indigo-600" },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between py-2 border-b border-border/30 last:border-0">
                  <span className="text-sm text-muted-foreground">{item.label}</span>
                  <span className={`text-sm font-semibold ${item.color}`}>{item.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
        <LiveActivityLog
          limit={15}
          title="Live Activity Feed"
          pollInterval={4000}
          showCaseLink={false}
          className="lg:col-span-4"
        />

        <Card className="lg:col-span-3 border-border/50 bg-card/50 backdrop-blur">
          <CardHeader>
            <CardTitle className="text-lg font-medium">Active Swarm</CardTitle>
          </CardHeader>
          <CardContent>
            {isAgentsLoading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {agents?.map((agent) => (
                  <div
                    key={agent.id}
                    className="flex items-center justify-between p-3 rounded-lg border border-border/50 bg-background/50"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium leading-none">
                          {agent.name}
                        </p>
                        <Badge
                          variant="outline"
                          className="text-[10px] uppercase font-mono px-1.5 py-0"
                        >
                          {agent.type}
                        </Badge>
                      </div>
                      {agent.currentCaseId && (
                        <p className="text-xs text-muted-foreground font-mono">
                          Working on CASE-{agent.currentCaseId}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={
                        agent.status === "idle"
                          ? "secondary"
                          : agent.status === "working"
                            ? "default"
                            : "outline"
                      }
                      className="uppercase text-[10px] tracking-wider"
                    >
                      {agent.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  isLoading,
  icon: Icon,
  color = "text-foreground",
}: {
  title: string;
  value?: number;
  isLoading: boolean;
  icon: React.ElementType;
  color?: string;
}) {
  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <Icon className={`h-4 w-4 ${color}`} />
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-8 w-16" />
        ) : (
          <div className="text-3xl font-bold tracking-tight">{value ?? 0}</div>
        )}
      </CardContent>
    </Card>
  );
}
