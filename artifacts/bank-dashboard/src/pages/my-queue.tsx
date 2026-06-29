import { useMemo } from "react";
import { Link } from "wouter";
import { useListCases } from "@workspace/api-client-react";
import { useActiveOfficer } from "@/hooks/use-active-officer";
import { OFFICERS, officerColor, type OfficerName } from "@/lib/officers";
import { StatusBadge, TrustScore } from "@/components/StatusBadge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  UserCheck, ClipboardList, CheckCircle2, Clock, AlertTriangle, LogOut,
} from "lucide-react";
import { format } from "date-fns";

function OfficerPicker({
  activeOfficer,
  onSelect,
}: {
  activeOfficer: OfficerName | null;
  onSelect: (name: OfficerName | null) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">My Queue</h1>
        <p className="text-muted-foreground mt-1">
          Select your officer profile to see your assigned cases.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        {OFFICERS.map((officer) => {
          const isActive = activeOfficer === officer.name;
          return (
            <button
              key={officer.name}
              onClick={() => onSelect(officer.name as OfficerName)}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all hover:shadow-md ${
                isActive
                  ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/30"
                  : "border-border/50 bg-card/50 hover:bg-muted/30"
              }`}
            >
              <span
                className={`h-10 w-10 rounded-full border flex items-center justify-center text-sm font-bold shrink-0 ${officerColor(officer.name)}`}
              >
                {officer.initials}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-sm truncate">{officer.name}</p>
                <p className="text-xs text-muted-foreground">{officer.role}</p>
              </div>
              {isActive && (
                <div className="ml-auto shrink-0">
                  <div className="h-2 w-2 rounded-full bg-primary" />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <div className={`rounded-xl border p-4 ${color}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        {icon}
      </div>
      <div className="text-3xl font-bold">{value}</div>
    </div>
  );
}

export default function MyQueuePage() {
  const { activeOfficer, setActiveOfficer } = useActiveOfficer();

  const { data, isLoading } = useListCases(
    { limit: 200, assignedOfficer: activeOfficer ?? undefined },
    { query: { enabled: !!activeOfficer, refetchInterval: 15000 } }
  );

  const cases = data?.cases ?? [];

  const stats = useMemo(() => {
    const open = cases.filter((c) =>
      c.status === "pending" || c.status === "processing"
    ).length;
    const review = cases.filter((c) => c.status === "review").length;
    const done = cases.filter(
      (c) => c.status === "approved" || c.status === "rejected"
    ).length;
    const total = cases.length;
    return { open, review, done, total };
  }, [cases]);

  const officerInfo = OFFICERS.find((o) => o.name === activeOfficer);

  return (
    <div className="space-y-6 pb-12">
      <OfficerPicker activeOfficer={activeOfficer} onSelect={setActiveOfficer} />

      {activeOfficer && (
        <>
          {/* Active officer banner */}
          <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-5 py-3">
            <div className="flex items-center gap-3">
              <span
                className={`h-9 w-9 rounded-full border flex items-center justify-center text-xs font-bold shrink-0 ${officerColor(activeOfficer)}`}
              >
                {officerInfo?.initials}
              </span>
              <div>
                <p className="font-semibold text-sm">{activeOfficer}</p>
                <p className="text-xs text-muted-foreground">{officerInfo?.role}</p>
              </div>
            </div>
            <button
              onClick={() => setActiveOfficer(null)}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Switch officer
            </button>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Total Assigned"
              value={stats.total}
              icon={<ClipboardList className="h-4 w-4 text-muted-foreground" />}
              color="border-border/50 bg-card/50"
            />
            <StatCard
              label="Open"
              value={stats.open}
              icon={<Clock className="h-4 w-4 text-blue-400" />}
              color="border-blue-500/20 bg-blue-500/5"
            />
            <StatCard
              label="In Review"
              value={stats.review}
              icon={<AlertTriangle className="h-4 w-4 text-amber-400" />}
              color="border-amber-500/20 bg-amber-500/5"
            />
            <StatCard
              label="Decided"
              value={stats.done}
              icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              color="border-emerald-500/20 bg-emerald-500/5"
            />
          </div>

          {/* Cases table */}
          <Card className="border-border/50 bg-card/50 backdrop-blur">
            <CardContent className="p-0">
              <div className="px-4 py-3 border-b border-border/40 flex items-center gap-2 bg-muted/20">
                <UserCheck className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold">Assigned Cases</span>
                {!isLoading && (
                  <Badge variant="secondary" className="ml-auto font-mono text-xs">
                    {stats.total}
                  </Badge>
                )}
              </div>

              <div className="relative w-full overflow-auto">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="w-[80px] font-mono text-xs">ID</TableHead>
                      <TableHead>Applicant</TableHead>
                      <TableHead className="hidden md:table-cell text-right">Loan Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="hidden sm:table-cell">Trust Score</TableHead>
                      <TableHead className="hidden lg:table-cell">Submitted</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <TableRow key={i}>
                          <TableCell><Skeleton className="h-4 w-10" /></TableCell>
                          <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                          <TableCell className="hidden md:table-cell"><Skeleton className="h-4 w-24 ml-auto" /></TableCell>
                          <TableCell><Skeleton className="h-6 w-20" /></TableCell>
                          <TableCell className="hidden sm:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                          <TableCell className="hidden lg:table-cell"><Skeleton className="h-4 w-20" /></TableCell>
                        </TableRow>
                      ))
                    ) : cases.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-40 text-center">
                          <div className="flex flex-col items-center gap-2 text-muted-foreground">
                            <ClipboardList className="h-8 w-8 opacity-30" />
                            <p className="text-sm">No cases assigned yet.</p>
                            <p className="text-xs">
                              Go to{" "}
                              <Link href="/cases" className="underline underline-offset-2 hover:text-foreground">
                                Verification Cases
                              </Link>{" "}
                              and assign cases to {activeOfficer.split(" ")[1]}.
                            </p>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                      cases.map((c) => (
                        <TableRow key={c.id} className="hover:bg-muted/50 cursor-pointer">
                          <TableCell className="font-mono text-xs font-medium">
                            <Link href={`/cases/${c.id}`} className="block w-full">#{c.id}</Link>
                          </TableCell>
                          <TableCell className="font-medium">
                            <Link href={`/cases/${c.id}`} className="block w-full">{c.applicantName}</Link>
                          </TableCell>
                          <TableCell className="hidden md:table-cell text-right font-mono text-sm">
                            <Link href={`/cases/${c.id}`} className="block w-full">৳{c.loanAmount.toLocaleString()}</Link>
                          </TableCell>
                          <TableCell>
                            <Link href={`/cases/${c.id}`} className="block w-full">
                              <StatusBadge status={c.status} />
                            </Link>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <Link href={`/cases/${c.id}`} className="block w-full">
                              <TrustScore score={c.trustScore} size="sm" />
                            </Link>
                          </TableCell>
                          <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                            <Link href={`/cases/${c.id}`} className="block w-full">
                              {format(new Date(c.createdAt), "MMM d, yyyy")}
                            </Link>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* No officer selected empty state */}
      {!activeOfficer && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/50 py-16 text-center text-muted-foreground gap-3">
          <UserCheck className="h-10 w-10 opacity-30" />
          <p className="text-sm">Select your officer profile above to view your queue.</p>
        </div>
      )}
    </div>
  );
}
