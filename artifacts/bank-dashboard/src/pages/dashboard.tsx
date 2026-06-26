import { useGetMetrics, useListAgents, useListLogs } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Activity, CheckCircle2, Clock, XCircle, AlertCircle } from "lucide-react";
import { format } from "date-fns";

export default function Dashboard() {
  const { data: metrics, isLoading: isMetricsLoading } = useGetMetrics({
    query: { refetchInterval: 30000 }
  });

  const { data: agents, isLoading: isAgentsLoading } = useListAgents({
    query: { refetchInterval: 30000 }
  });

  const { data: logsData, isLoading: isLogsLoading } = useListLogs({ limit: 10 }, {
    query: { refetchInterval: 10000 }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Command Center</h1>
        <p className="text-muted-foreground mt-1">Real-time verification system status and metrics.</p>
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

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
        <Card className="lg:col-span-4 border-border/50 bg-card/50 backdrop-blur">
          <CardHeader>
            <CardTitle className="text-lg font-medium flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" />
              Recent Activity Feed
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLogsLoading ? (
              <div className="space-y-4">
                {[1, 2, 3, 4, 5].map(i => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {logsData?.logs?.map((log) => (
                  <div key={log.id} className="flex items-start gap-4 p-3 rounded-lg border border-border/50 bg-background/50 transition-colors hover:bg-muted/50">
                    <div className="mt-0.5">
                      {log.level === 'error' && <XCircle className="h-4 w-4 text-destructive" />}
                      {log.level === 'warning' && <AlertCircle className="h-4 w-4 text-amber-500" />}
                      {log.level === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                      {log.level === 'info' && <Activity className="h-4 w-4 text-blue-500" />}
                    </div>
                    <div className="flex-1 space-y-1">
                      <p className="text-sm font-medium leading-none">
                        <span className="text-muted-foreground mr-2 font-mono text-xs">[{log.agentName}]</span>
                        {log.message}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(log.createdAt), 'MMM d, yyyy HH:mm:ss')}
                        {log.caseId && (
                          <span className="ml-2 font-mono text-[10px] bg-secondary px-1.5 py-0.5 rounded">
                            CASE-{log.caseId}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                ))}
                {!logsData?.logs?.length && (
                  <div className="text-center text-muted-foreground py-8 text-sm">
                    No recent activity
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3 border-border/50 bg-card/50 backdrop-blur">
          <CardHeader>
            <CardTitle className="text-lg font-medium">Active Swarm</CardTitle>
          </CardHeader>
          <CardContent>
            {isAgentsLoading ? (
              <div className="space-y-4">
                {[1, 2, 3].map(i => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {agents?.map((agent) => (
                  <div key={agent.id} className="flex items-center justify-between p-3 rounded-lg border border-border/50 bg-background/50">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium leading-none">{agent.name}</p>
                        <Badge variant="outline" className="text-[10px] uppercase font-mono px-1.5 py-0">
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
                      variant={agent.status === 'idle' ? 'secondary' : agent.status === 'working' ? 'default' : 'outline'}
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

function MetricCard({ title, value, isLoading, icon: Icon, color = "text-foreground" }: any) {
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
