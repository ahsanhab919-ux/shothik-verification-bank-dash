import { useState, useMemo } from "react";
import { Link } from "wouter";
import { useListCases } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import {
  Search,
  Filter,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X,
  Download,
} from "lucide-react";
import { StatusBadge, TrustScore } from "@/components/StatusBadge";
import { NewCaseDialog } from "@/components/NewCaseDialog";
import { AnalyticsReportDialog } from "@/components/AnalyticsReportDialog";
import { WorkloadPanel } from "@/components/WorkloadPanel";
import { OFFICERS } from "@/lib/officers";

type SortField = "id" | "applicantName" | "loanAmount" | "trustScore" | "createdAt";
type SortDir = "asc" | "desc";

const RISK_TIERS = [
  { value: "all", label: "All Risk Tiers" },
  { value: "high", label: "High Risk (0–20)", min: 0, max: 20 },
  { value: "elevated", label: "Elevated (21–50)", min: 21, max: 50 },
  { value: "moderate", label: "Moderate (51–80)", min: 51, max: 80 },
  { value: "verified", label: "Verified (81–100)", min: 81, max: 100 },
] as const;

const RISK_TIER_COLORS: Record<string, string> = {
  high: "text-red-400 bg-red-500/10 border-red-500/20",
  elevated: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  moderate: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
  verified: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
};

function SortButton({
  field,
  label,
  sortField,
  sortDir,
  onSort,
}: {
  field: SortField;
  label: string;
  sortField: SortField;
  sortDir: SortDir;
  onSort: (f: SortField) => void;
}) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 hover:text-foreground transition-colors group"
    >
      {label}
      <span className="opacity-50 group-hover:opacity-100">
        {active ? (
          sortDir === "asc" ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3" />
        )}
      </span>
    </button>
  );
}

export default function CasesPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [riskFilter, setRiskFilter] = useState("all");
  const [officerFilter, setOfficerFilter] = useState("all");
  const [sortField, setSortField] = useState<SortField>("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const { data, isLoading } = useListCases({
    search: search || undefined,
    status: statusFilter !== "all" ? (statusFilter as any) : undefined,
    assignedOfficer: officerFilter !== "all" ? officerFilter : undefined,
    limit: 200,
  });

  const tier = RISK_TIERS.find((t) => t.value === riskFilter);

  const filteredCases = useMemo(() => {
    let list = data?.cases ?? [];
    if (riskFilter !== "all" && tier && "min" in tier) {
      list = list.filter(
        (c) => c.trustScore >= tier.min && c.trustScore <= tier.max
      );
    }
    list = [...list].sort((a, b) => {
      let va: any = a[sortField as keyof typeof a];
      let vb: any = b[sortField as keyof typeof b];
      if (sortField === "createdAt") {
        va = new Date(va).getTime();
        vb = new Date(vb).getTime();
      }
      if (typeof va === "string") va = va.toLowerCase();
      if (typeof vb === "string") vb = vb.toLowerCase();
      if (va < vb) return sortDir === "asc" ? -1 : 1;
      if (va > vb) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return list;
  }, [data, riskFilter, tier, sortField, sortDir]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  }

  const hasActiveFilters =
    search !== "" || statusFilter !== "all" || riskFilter !== "all" || officerFilter !== "all";

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
    setRiskFilter("all");
    setOfficerFilter("all");
  }

  function exportCSV() {
    const headers = ["Case ID", "Applicant Name", "NID Number", "Loan Amount (BDT)", "Status", "Trust Score", "Created"];
    const rows = filteredCases.map((c) => [
      `#${c.id}`,
      c.applicantName,
      c.nidNumber,
      c.loanAmount,
      c.status,
      c.trustScore,
      format(new Date(c.createdAt), "yyyy-MM-dd"),
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const dateStr = format(new Date(), "yyyy-MM-dd");
    const suffix = hasActiveFilters ? "-filtered" : "";
    a.download = `shothik-cases-${dateStr}${suffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Verification Cases</h1>
          <p className="text-muted-foreground mt-1">
            Review and action loan applications.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <AnalyticsReportDialog />
          <Button
            variant="outline"
            size="sm"
            onClick={exportCSV}
            disabled={isLoading || filteredCases.length === 0}
            className="gap-2 font-mono text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
            {hasActiveFilters && (
              <Badge variant="secondary" className="px-1 py-0 font-mono text-[10px]">
                {filteredCases.length}
              </Badge>
            )}
          </Button>
          <NewCaseDialog />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
      <div className="min-w-0">
      <Card className="border-border/50 bg-card/50 backdrop-blur">
        <CardContent className="p-0">
          {/* Filter bar */}
          <div className="p-4 border-b border-border/50 flex flex-col sm:flex-row gap-3 items-start sm:items-center bg-muted/20">
            {/* Search */}
            <div className="relative flex-1 w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, NID or address…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 bg-background"
              />
            </div>

            {/* Status */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="h-4 w-4 text-muted-foreground shrink-0 hidden sm:block" />
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-[170px] bg-background">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="review">Review Required</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Risk tier */}
            <div className="w-full sm:w-auto">
              <Select value={riskFilter} onValueChange={setRiskFilter}>
                <SelectTrigger className="w-full sm:w-[185px] bg-background">
                  <SelectValue placeholder="All Risk Tiers" />
                </SelectTrigger>
                <SelectContent>
                  {RISK_TIERS.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Officer */}
            <div className="w-full sm:w-auto">
              <Select value={officerFilter} onValueChange={setOfficerFilter}>
                <SelectTrigger className="w-full sm:w-[185px] bg-background">
                  <SelectValue placeholder="All Officers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Officers</SelectItem>
                  <SelectItem value="__unassigned__">Unassigned</SelectItem>
                  {OFFICERS.map((o) => (
                    <SelectItem key={o.name} value={o.name}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Clear */}
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="shrink-0 text-muted-foreground hover:text-foreground gap-1.5"
              >
                <X className="h-3.5 w-3.5" />
                Clear
              </Button>
            )}
          </div>

          {/* Result count */}
          <div className="px-4 py-2 border-b border-border/30 flex items-center gap-2 text-xs text-muted-foreground bg-muted/10">
            {isLoading ? (
              <Skeleton className="h-3.5 w-24" />
            ) : (
              <>
                <Badge variant="secondary" className="font-mono text-[11px] px-1.5 py-0">
                  {filteredCases.length}
                </Badge>
                <span>
                  {filteredCases.length === 1 ? "case" : "cases"} found
                  {hasActiveFilters ? " · filters active" : ""}
                </span>
                {riskFilter !== "all" && tier && "min" in tier && (
                  <span
                    className={`ml-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold ${
                      RISK_TIER_COLORS[riskFilter]
                    }`}
                  >
                    {tier.label}
                  </span>
                )}
              </>
            )}
          </div>

          {/* Table */}
          <div className="relative w-full overflow-auto">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="w-[90px] font-mono text-xs">
                    <SortButton field="id" label="ID" sortField={sortField} sortDir={sortDir} onSort={toggleSort} />
                  </TableHead>
                  <TableHead>
                    <SortButton field="applicantName" label="Applicant" sortField={sortField} sortDir={sortDir} onSort={toggleSort} />
                  </TableHead>
                  <TableHead className="hidden md:table-cell">NID Number</TableHead>
                  <TableHead className="text-right">
                    <SortButton field="loanAmount" label="Loan Amount" sortField={sortField} sortDir={sortDir} onSort={toggleSort} />
                  </TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    <SortButton field="trustScore" label="Trust Score" sortField={sortField} sortDir={sortDir} onSort={toggleSort} />
                  </TableHead>
                  <TableHead className="hidden lg:table-cell">
                    <SortButton field="createdAt" label="Created" sortField={sortField} sortDir={sortDir} onSort={toggleSort} />
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-4 w-10" /></TableCell>
                      <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                      <TableCell className="hidden md:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                      <TableCell className="text-right"><Skeleton className="h-4 w-20 ml-auto" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-20" /></TableCell>
                      <TableCell className="hidden sm:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                      <TableCell className="hidden lg:table-cell"><Skeleton className="h-4 w-20" /></TableCell>
                    </TableRow>
                  ))
                ) : filteredCases.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                      No cases match your filters.
                      {hasActiveFilters && (
                        <button
                          onClick={clearFilters}
                          className="ml-2 underline underline-offset-2 hover:text-foreground transition-colors"
                        >
                          Clear filters
                        </button>
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredCases.map((c) => (
                    <TableRow
                      key={c.id}
                      className="hover:bg-muted/50 cursor-pointer group"
                    >
                      <TableCell className="font-mono text-xs font-medium">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          #{c.id}
                        </Link>
                      </TableCell>
                      <TableCell className="font-medium">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          {c.applicantName}
                        </Link>
                      </TableCell>
                      <TableCell className="hidden md:table-cell font-mono text-xs text-muted-foreground">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          {c.nidNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        <Link href={`/cases/${c.id}`} className="block w-full">
                          ৳{c.loanAmount.toLocaleString()}
                        </Link>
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
      </div>
      {/* Workload sidebar */}
      <div className="hidden lg:block">
        <WorkloadPanel />
      </div>
      </div>
    </div>
  );
}
