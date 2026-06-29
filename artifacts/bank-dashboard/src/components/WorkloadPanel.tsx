import { useMemo } from "react";
import { useListCases, getListCasesQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users } from "lucide-react";
import { OFFICERS, officerColor } from "@/lib/officers";

export function WorkloadPanel() {
  const { data } = useListCases({ limit: 200 }, { query: { queryKey: getListCasesQueryKey({ limit: 200 }), refetchInterval: 20000 } });

  const stats = useMemo(() => {
    const cases = data?.cases ?? [];
    return OFFICERS.map((officer) => {
      const assigned = cases.filter((c) => c.assignedOfficer === officer.name);
      const open = assigned.filter((c) => c.status !== "approved" && c.status !== "rejected").length;
      const done = assigned.filter((c) => c.status === "approved" || c.status === "rejected").length;
      return { officer, total: assigned.length, open, done };
    });
  }, [data]);

  const maxTotal = Math.max(...stats.map((s) => s.total), 1);
  const totalAssigned = stats.reduce((sum, s) => sum + s.total, 0);
  const unassigned = (data?.cases ?? []).filter((c) => !c.assignedOfficer).length;

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Users className="h-4 w-4 text-primary" />
          Officer Workload
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {totalAssigned} assigned · {unassigned} unassigned
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {stats.map(({ officer, total, open, done }) => (
          <div key={officer.name} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span
                  className={`h-5 w-5 rounded-full border flex items-center justify-center text-[9px] font-bold shrink-0 ${officerColor(officer.name)}`}
                >
                  {officer.initials}
                </span>
                <div className="flex flex-col">
                  <span className="font-medium text-foreground leading-none">{officer.name}</span>
                  <span className="text-[10px] text-muted-foreground">{officer.role}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 font-mono shrink-0">
                {open > 0 && (
                  <span className="text-amber-400 text-[10px]">{open} open</span>
                )}
                {done > 0 && (
                  <span className="text-emerald-400 text-[10px]">{done} done</span>
                )}
                <span className="text-muted-foreground text-[11px]">{total}</span>
              </div>
            </div>
            {/* Progress bar */}
            <div className="h-1 w-full bg-muted/50 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500 bg-primary/60"
                style={{ width: `${(total / maxTotal) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
