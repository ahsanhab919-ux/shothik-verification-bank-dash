import { useState, useMemo } from "react";
import { useListCases, getListCasesQueryKey } from "@workspace/api-client-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { BarChart2, Download, FileSpreadsheet, TrendingUp, AlertTriangle } from "lucide-react";
import { format, getYear, getMonth, startOfMonth, endOfMonth, parseISO, isWithinInterval } from "date-fns";

const CURRENT_YEAR = getYear(new Date());
const CURRENT_MONTH = getMonth(new Date()); // 0-indexed

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const YEARS = Array.from({ length: 3 }, (_, i) => CURRENT_YEAR - i);

const LOAN_BUCKETS = [
  { label: "< ৳100K", min: 0, max: 99_999 },
  { label: "৳100K – ৳500K", min: 100_000, max: 499_999 },
  { label: "৳500K – ৳1M", min: 500_000, max: 999_999 },
  { label: "৳1M – ৳5M", min: 1_000_000, max: 4_999_999 },
  { label: "> ৳5M", min: 5_000_000, max: Infinity },
];

const RISK_TIERS = [
  { label: "High Risk (0–20)", min: 0, max: 20 },
  { label: "Elevated (21–50)", min: 21, max: 50 },
  { label: "Moderate (51–80)", min: 51, max: 80 },
  { label: "Verified (81–100)", min: 81, max: 100 },
];

function pct(n: number, total: number) {
  if (total === 0) return "0%";
  return `${((n / total) * 100).toFixed(1)}%`;
}

function avg(nums: number[]) {
  if (nums.length === 0) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function buildCSV(cases: any[], month: number, year: number): string {
  const lines: string[] = [];

  const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const row = (...cells: any[]) => lines.push(cells.map(esc).join(","));
  const blank = () => lines.push("");
  const section = (title: string) => {
    blank();
    row(`=== ${title.toUpperCase()} ===`);
    blank();
  };

  // ── Header ─────────────────────────────────────────────────────────────────
  row("SHOTHIK AI VERIFICATION — MONTHLY ANALYTICS REPORT");
  row(`Period: ${MONTHS[month]} ${year}`);
  row(`Generated: ${format(new Date(), "yyyy-MM-dd HH:mm")}`);
  row(`Total Cases in Period: ${cases.length}`);
  blank();

  // ── 1. Outcome Summary ─────────────────────────────────────────────────────
  section("1. Outcome Summary");
  const outcomes = ["approved", "rejected", "review", "processing", "pending"];
  const outcomeCounts = outcomes.map((s) => ({ status: s, count: cases.filter((c) => c.status === s).length }));
  const decidedCount = outcomeCounts.find((o) => o.status === "approved")!.count +
    outcomeCounts.find((o) => o.status === "rejected")!.count;
  const approvalRate = decidedCount > 0
    ? pct(outcomeCounts.find((o) => o.status === "approved")!.count, decidedCount)
    : "N/A";

  row("Status", "Count", "% of Total");
  for (const { status, count } of outcomeCounts) {
    row(status.charAt(0).toUpperCase() + status.slice(1), count, pct(count, cases.length));
  }
  blank();
  row("Approval Rate (of decided cases)", approvalRate);
  row("Avg Trust Score (all cases)", avg(cases.map((c) => c.trustScore)));
  row("Total Loan Value (BDT)", cases.reduce((sum, c) => sum + c.loanAmount, 0).toLocaleString());
  row("Avg Loan Amount (BDT)", avg(cases.map((c) => c.loanAmount)).toLocaleString());

  // ── 2. By Risk Tier ────────────────────────────────────────────────────────
  section("2. Breakdown by Risk Tier");
  row("Risk Tier", "Trust Score Range", "Count", "% of Total", "Approved", "Rejected", "Approval Rate", "Avg Loan (BDT)");
  for (const tier of RISK_TIERS) {
    const tierCases = cases.filter((c) => c.trustScore >= tier.min && c.trustScore <= tier.max);
    const tierApproved = tierCases.filter((c) => c.status === "approved").length;
    const tierRejected = tierCases.filter((c) => c.status === "rejected").length;
    const tierDecided = tierApproved + tierRejected;
    row(
      tier.label,
      `${tier.min}–${tier.max === 100 ? "100" : tier.max}`,
      tierCases.length,
      pct(tierCases.length, cases.length),
      tierApproved,
      tierRejected,
      tierDecided > 0 ? pct(tierApproved, tierDecided) : "N/A",
      avg(tierCases.map((c) => c.loanAmount)).toLocaleString(),
    );
  }

  // ── 3. By Loan Amount ──────────────────────────────────────────────────────
  section("3. Breakdown by Loan Amount Range");
  row("Loan Range", "Count", "% of Total", "Approved", "Rejected", "Approval Rate", "Avg Trust Score");
  for (const bucket of LOAN_BUCKETS) {
    const bucketCases = cases.filter((c) => c.loanAmount >= bucket.min && c.loanAmount <= bucket.max);
    const bucketApproved = bucketCases.filter((c) => c.status === "approved").length;
    const bucketRejected = bucketCases.filter((c) => c.status === "rejected").length;
    const bucketDecided = bucketApproved + bucketRejected;
    row(
      bucket.label,
      bucketCases.length,
      pct(bucketCases.length, cases.length),
      bucketApproved,
      bucketRejected,
      bucketDecided > 0 ? pct(bucketApproved, bucketDecided) : "N/A",
      avg(bucketCases.map((c) => c.trustScore)),
    );
  }

  // ── 4. Individual Case Records ─────────────────────────────────────────────
  section("4. Individual Case Records");
  row("Case ID", "Applicant Name", "NID Number", "Loan Amount (BDT)", "Status", "Trust Score", "Risk Tier", "Created", "Last Updated");
  for (const c of cases) {
    const tier =
      c.trustScore <= 20 ? "High Risk" :
      c.trustScore <= 50 ? "Elevated" :
      c.trustScore <= 80 ? "Moderate" : "Verified";
    row(
      `#${c.id}`,
      c.applicantName,
      c.nidNumber,
      c.loanAmount,
      c.status,
      c.trustScore,
      tier,
      format(parseISO(c.createdAt), "yyyy-MM-dd"),
      format(parseISO(c.updatedAt), "yyyy-MM-dd"),
    );
  }

  return lines.join("\n");
}

export function AnalyticsReportDialog() {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(CURRENT_MONTH);
  const [year, setYear] = useState(CURRENT_YEAR);

  const { data, isLoading } = useListCases({ limit: 1000 }, { query: { queryKey: getListCasesQueryKey({ limit: 1000 }), enabled: open } });

  const periodCases = useMemo(() => {
    if (!data?.cases) return [];
    const start = startOfMonth(new Date(year, month));
    const end = endOfMonth(new Date(year, month));
    return data.cases.filter((c) =>
      isWithinInterval(parseISO(c.createdAt), { start, end })
    );
  }, [data, month, year]);

  const approvedCount = periodCases.filter((c) => c.status === "approved").length;
  const rejectedCount = periodCases.filter((c) => c.status === "rejected").length;
  const pendingCount = periodCases.filter((c) => c.status === "pending" || c.status === "processing" || c.status === "review").length;
  const totalLoan = periodCases.reduce((sum, c) => sum + c.loanAmount, 0);

  function generateReport() {
    if (periodCases.length === 0) return;
    const csv = buildCSV(periodCases, month, year);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shothik-report-${year}-${String(month + 1).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 font-mono text-xs">
          <BarChart2 className="h-3.5 w-3.5" />
          Monthly Report
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Monthly Analytics Report
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 pt-1">
          <p className="text-sm text-muted-foreground">
            Generate a detailed CSV report for any calendar month — includes outcome summary, risk tier breakdown, loan amount distribution, and full case records.
          </p>

          {/* Period picker */}
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
                Month
              </label>
              <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m, i) => (
                    <SelectItem key={i} value={String(i)}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-28">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1.5 block">
                Year
              </label>
              <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {YEARS.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Preview stats */}
          {!isLoading && (
            <div className="rounded-xl border border-border/50 bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">
                  {MONTHS[month]} {year}
                </span>
                <Badge variant="secondary" className="font-mono text-xs">
                  {periodCases.length} cases
                </Badge>
              </div>

              {periodCases.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-1">
                  <AlertTriangle className="h-4 w-4" />
                  No cases found for this period.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2.5 text-center">
                    <div className="text-lg font-bold text-emerald-600">{approvedCount}</div>
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Approved</div>
                  </div>
                  <div className="rounded-lg bg-red-500/10 border border-red-500/20 p-2.5 text-center">
                    <div className="text-lg font-bold text-red-500">{rejectedCount}</div>
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Rejected</div>
                  </div>
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5 text-center">
                    <div className="text-lg font-bold text-amber-600">{pendingCount}</div>
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">In Progress</div>
                  </div>
                  <div className="rounded-lg bg-primary/10 border border-primary/20 p-2.5 text-center">
                    <div className="text-sm font-bold text-primary font-mono">
                      ৳{totalLoan >= 1_000_000
                        ? `${(totalLoan / 1_000_000).toFixed(1)}M`
                        : `${(totalLoan / 1_000).toFixed(0)}K`}
                    </div>
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Total Loan Value</div>
                  </div>
                </div>
              )}

              {periodCases.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground pt-0.5">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Report includes 4 sections: outcomes, risk tiers, loan ranges, and full case records.
                </div>
              )}
            </div>
          )}

          {isLoading && (
            <div className="rounded-xl border border-border/50 bg-muted/20 p-6 text-center text-sm text-muted-foreground">
              Loading case data…
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={generateReport}
              disabled={periodCases.length === 0 || isLoading}
              className="gap-2"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
