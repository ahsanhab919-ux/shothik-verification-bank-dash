import { useListAgents, getListAgentsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Cpu, Server, Activity, ServerCog } from "lucide-react";

export default function AgentsPage() {
  const { data: agents, isLoading } = useListAgents({
    query: { queryKey: getListAgentsQueryKey(), refetchInterval: 30000 }
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">AI Agent Swarm</h1>
          <p className="text-muted-foreground mt-1">Live status of specialized verification nodes.</p>
        </div>
        <div className="flex items-center gap-2 bg-card/50 backdrop-blur px-4 py-2 rounded-lg border border-border/50">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-sm font-mono tracking-widest uppercase text-muted-foreground">System Active</span>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="border-border/50 bg-card/50 backdrop-blur">
              <CardHeader className="pb-3">
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-4 w-24 mt-2" />
              </CardHeader>
              <CardContent>
                <div className="flex justify-between items-end mt-4">
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="h-4 w-24" />
                </div>
              </CardContent>
            </Card>
          ))
        ) : (
          agents?.map((agent) => (
            <Card key={agent.id} className="border-border/50 bg-card/50 backdrop-blur relative overflow-hidden group">
              {agent.status === 'working' && (
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500/0 via-blue-500 to-blue-500/0 animate-pulse" />
              )}
              {agent.status === 'failed' && (
                <div className="absolute top-0 left-0 w-full h-1 bg-destructive" />
              )}
              <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <ServerCog className="h-5 w-5 text-primary" />
                    {agent.name}
                  </CardTitle>
                  <CardDescription className="font-mono text-xs mt-1 tracking-widest uppercase">
                    {agent.type}
                  </CardDescription>
                </div>
                <Activity className={`h-5 w-5 ${agent.status === 'working' ? 'text-blue-500 animate-pulse' : agent.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`} />
              </CardHeader>
              <CardContent>
                <div className="flex justify-between items-end mt-4">
                  <Badge 
                    variant={
                      agent.status === 'idle' ? 'secondary' : 
                      agent.status === 'working' ? 'default' : 
                      agent.status === 'failed' ? 'destructive' : 'outline'
                    }
                    className={`uppercase tracking-widest text-[10px] ${agent.status === 'working' ? 'bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 border-blue-500/20 border' : ''}`}
                  >
                    {agent.status}
                  </Badge>
                  {agent.currentCaseId ? (
                    <div className="text-xs font-mono text-muted-foreground bg-muted/50 px-2 py-1 rounded">
                      CASE-{agent.currentCaseId}
                    </div>
                  ) : (
                    <div className="text-xs font-mono text-muted-foreground/50">
                      STANDBY
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
