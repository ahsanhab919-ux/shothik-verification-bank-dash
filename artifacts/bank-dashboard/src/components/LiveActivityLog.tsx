import { useState, useEffect, useRef } from "react";
import { useListLogs, getListLogsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { Activity, CheckCircle2, XCircle, AlertCircle, Radio } from "lucide-react";
import { format } from "date-fns";

interface LogEntry {
  id: number;
  level: "info" | "warning" | "error" | "success";
  agentName: string;
  message: string;
  caseId?: number | null;
  createdAt: string;
}

interface LiveActivityLogProps {
  caseId?: number;
  limit?: number;
  title?: string;
  pollInterval?: number;
  showCaseLink?: boolean;
  className?: string;
}

const LEVEL_ICON: Record<string, React.ReactNode> = {
  error: <XCircle className="h-3.5 w-3.5 text-destructive shrink-0 mt-0.5" />,
  warning: <AlertCircle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />,
  success: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />,
  info: <Activity className="h-3.5 w-3.5 text-blue-400 shrink-0 mt-0.5" />,
};

const LEVEL_DOT: Record<string, string> = {
  error: "bg-destructive",
  warning: "bg-amber-500",
  success: "bg-emerald-500",
  info: "bg-blue-400",
};

function LogRow({ log, isNew }: { log: LogEntry; isNew: boolean }) {
  return (
    <div
      data-testid={`log-entry-${log.id}`}
      className={[
        "flex items-start gap-3 px-3 py-2.5 rounded-md border transition-all duration-500",
        isNew
          ? "border-primary/30 bg-primary/5 animate-pulse-once"
          : "border-border/40 bg-background/40 hover:bg-muted/40",
      ].join(" ")}
    >
      {LEVEL_ICON[log.level]}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono text-[11px] font-semibold text-foreground/80 uppercase tracking-wide">
            {log.agentName}
          </span>
          {log.caseId && (
            <span className="font-mono text-[10px] bg-secondary px-1.5 py-0.5 rounded text-muted-foreground">
              CASE-{log.caseId}
            </span>
          )}
          {isNew && (
            <span className="text-[9px] font-mono uppercase tracking-widest text-primary animate-fade-in">
              NEW
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed break-words">
          {log.message}
        </p>
      </div>
      <span className="text-[10px] text-muted-foreground/60 font-mono shrink-0 mt-0.5 tabular-nums">
        {format(new Date(log.createdAt), "HH:mm:ss")}
      </span>
    </div>
  );
}

export function LiveActivityLog({
  caseId,
  limit = 20,
  title = "Live Activity",
  pollInterval = 4000,
  showCaseLink = true,
  className = "",
}: LiveActivityLogProps) {
  const queryClient = useQueryClient();
  const params = { limit, ...(caseId != null ? { caseId } : {}) };

  const { data: logs, isLoading } = useListLogs(params, {
    query: {
      refetchInterval: pollInterval,
      queryKey: getListLogsQueryKey(params),
    },
  });

  // Track IDs seen on first load so we can detect truly new ones
  const seenIds = useRef<Set<number>>(new Set());
  const [newIds, setNewIds] = useState<Set<number>>(new Set());
  const initialized = useRef(false);

  useEffect(() => {
    if (!logs) return;
    const arr = Array.isArray(logs) ? logs : [];
    if (!initialized.current) {
      // Seed on first load — nothing is "new" yet
      arr.forEach((l) => seenIds.current.add(l.id));
      initialized.current = true;
      return;
    }
    const incoming = arr.filter((l) => !seenIds.current.has(l.id));
    if (incoming.length > 0) {
      incoming.forEach((l) => seenIds.current.add(l.id));
      const ids = new Set(incoming.map((l) => l.id));
      setNewIds(ids);
      // Clear the "new" highlight after 6 seconds
      const t = setTimeout(() => setNewIds(new Set()), 6000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [logs]);

  const entries: LogEntry[] = Array.isArray(logs) ? (logs as LogEntry[]) : [];

  const [isLive, setIsLive] = useState(true);
  // Briefly flash the indicator whenever data arrives
  const blinkRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!logs) return;
    setIsLive(true);
    if (blinkRef.current) clearTimeout(blinkRef.current);
    blinkRef.current = setTimeout(() => setIsLive(false), 1200);
    return () => { if (blinkRef.current) clearTimeout(blinkRef.current); };
  }, [logs]);

  return (
    <Card className={`border-border/50 bg-card/50 backdrop-blur flex flex-col ${className}`}>
      <CardHeader className="pb-3 shrink-0">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <Activity className="h-4 w-4 text-primary" />
          {title}
          <div className="ml-auto flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground">
            <span
              className={[
                "h-1.5 w-1.5 rounded-full transition-colors duration-300",
                isLive ? "bg-emerald-400 animate-pulse" : "bg-muted-foreground/40",
              ].join(" ")}
            />
            <span>{isLive ? "LIVE" : "POLLING"}</span>
            <Radio className="h-3 w-3 ml-0.5" />
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-hidden p-0 px-4 pb-4">
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-10 rounded-md bg-muted/40 animate-pulse" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
            <Radio className="h-6 w-6 opacity-30" />
            <p className="text-sm">No activity yet — agents will report here</p>
          </div>
        ) : (
          <div className="space-y-1.5 overflow-y-auto max-h-[420px] pr-1 scrollbar-thin">
            {entries.map((log) => (
              <LogRow
                key={log.id}
                log={log}
                isNew={newIds.has(log.id)}
              />
            ))}
          </div>
        )}

        {showCaseLink && entries.length > 0 && (
          <div className="mt-3 text-center">
            <Link
              href="/cases"
              className="text-xs text-muted-foreground hover:text-primary transition-colors font-mono"
            >
              View all cases →
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
