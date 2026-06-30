import { useState } from "react";
import {
  useListAssignmentRules,
  useCreateAssignmentRule,
  useUpdateAssignmentRule,
  useDeleteAssignmentRule,
  useRunAutoAssign,
  useGetAutoAssignHistory,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { OFFICERS } from "@/lib/officers";
import { useActiveOfficer } from "@/hooks/use-active-officer";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  Plus, Trash2, Play, Zap, CheckCircle2, ToggleLeft, ToggleRight,
  GripVertical, Shield, TrendingDown, TrendingUp, Users, Inbox,
  ChevronUp, ChevronDown, AlertTriangle, RefreshCw, Clock,
} from "lucide-react";

const CONDITION_TYPES = [
  { value: "loan_amount_gte", label: "Loan amount ≥ threshold", icon: TrendingUp, needsValue: true, needsOfficer: true },
  { value: "loan_amount_lte", label: "Loan amount ≤ threshold", icon: TrendingDown, needsValue: true, needsOfficer: true },
  { value: "risk_tier", label: "Risk tier matches", icon: Shield, needsValue: true, needsOfficer: true },
  { value: "round_robin", label: "Round-robin (balance evenly)", icon: Users, needsValue: false, needsOfficer: false },
  { value: "catch_all", label: "Catch-all (everything else)", icon: Inbox, needsValue: false, needsOfficer: true },
] as const;

const RISK_TIERS = [
  { value: "critical", label: "Critical (0–29)" },
  { value: "high", label: "High (30–59)" },
  { value: "medium", label: "Medium (60–79)" },
  { value: "low", label: "Low (80–100)" },
];

type ConditionType = typeof CONDITION_TYPES[number]["value"];

const CONDITION_META = Object.fromEntries(CONDITION_TYPES.map((c) => [c.value, c]));

function conditionSummary(rule: { conditionType: string; conditionValue?: string | null; targetOfficer?: string | null }) {
  const type = rule.conditionType as ConditionType;
  if (type === "loan_amount_gte") return `Loan ≥ ৳${Number(rule.conditionValue ?? 0).toLocaleString()} → ${rule.targetOfficer}`;
  if (type === "loan_amount_lte") return `Loan ≤ ৳${Number(rule.conditionValue ?? 0).toLocaleString()} → ${rule.targetOfficer}`;
  if (type === "risk_tier") return `Risk tier = ${rule.conditionValue} → ${rule.targetOfficer}`;
  if (type === "round_robin") return "Distribute evenly across all officers";
  if (type === "catch_all") return `Everything else → ${rule.targetOfficer}`;
  return "";
}

function RuleCard({
  rule,
  index,
  total,
  onToggle,
  onDelete,
  onPriorityChange,
}: {
  rule: { id: number; name: string; conditionType: string; conditionValue?: string | null; targetOfficer?: string | null; enabled: boolean; priority: number };
  index: number;
  total: number;
  onToggle: (id: number, enabled: boolean) => void;
  onDelete: (id: number) => void;
  onPriorityChange: (id: number, delta: -1 | 1) => void;
}) {
  const meta = CONDITION_META[rule.conditionType as ConditionType];
  const Icon = meta?.icon ?? Shield;

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-all ${
        rule.enabled ? "border-border/50 bg-card/60" : "border-border/30 bg-muted/20 opacity-60"
      }`}
    >
      <div className="flex flex-col gap-0.5 shrink-0">
        <button
          onClick={() => onPriorityChange(rule.id, -1)}
          disabled={index === 0}
          className="text-muted-foreground hover:text-foreground disabled:opacity-20 transition-colors"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => onPriorityChange(rule.id, 1)}
          disabled={index === total - 1}
          className="text-muted-foreground hover:text-foreground disabled:opacity-20 transition-colors"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      <GripVertical className="h-4 w-4 text-muted-foreground/40 shrink-0" />

      <span className="h-6 w-6 rounded-md bg-muted flex items-center justify-center text-[11px] font-mono font-semibold text-muted-foreground shrink-0">
        {index + 1}
      </span>

      <div className="flex items-center gap-2 shrink-0">
        <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
          <Icon className="h-4 w-4 text-primary" />
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm truncate">{rule.name}</p>
        <p className="text-xs text-muted-foreground truncate">{conditionSummary(rule)}</p>
      </div>

      <Badge
        variant={rule.enabled ? "default" : "secondary"}
        className="shrink-0 text-[11px]"
      >
        {rule.enabled ? "Active" : "Paused"}
      </Badge>

      <button
        onClick={() => onToggle(rule.id, !rule.enabled)}
        className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
        title={rule.enabled ? "Pause rule" : "Enable rule"}
      >
        {rule.enabled ? (
          <ToggleRight className="h-5 w-5 text-primary" />
        ) : (
          <ToggleLeft className="h-5 w-5" />
        )}
      </button>

      <button
        onClick={() => onDelete(rule.id)}
        className="text-muted-foreground hover:text-destructive transition-colors shrink-0"
        title="Delete rule"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

const EMPTY_FORM = {
  name: "",
  conditionType: "loan_amount_gte" as ConditionType,
  conditionValue: "",
  targetOfficer: "",
  priority: 0,
};

export default function RulesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const activeOfficer = useActiveOfficer();

  const { data: rules = [], isLoading } = useListAssignmentRules();
  const { data: history = [], isLoading: historyLoading } = useGetAutoAssignHistory({ limit: 20 });
  const createRule = useCreateAssignmentRule();
  const updateRule = useUpdateAssignmentRule();
  const deleteRule = useDeleteAssignmentRule();
  const autoAssign = useRunAutoAssign();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [enableFallback, setEnableFallback] = useState(false);
  const [lastResult, setLastResult] = useState<{
    assigned: number;
    skipped: number;
    assignments: { caseId: number; officer: string; ruleName: string }[];
    skippedCases: { caseId: number; reason: string }[];
  } | null>(null);

  const meta = CONDITION_META[form.conditionType];

  function invalidateRules() {
    queryClient.invalidateQueries({ queryKey: ["/api/assignment-rules"] });
  }

  async function handleCreate() {
    if (!form.name.trim()) {
      toast({ title: "Name is required", variant: "destructive" });
      return;
    }
    if (meta.needsValue && !form.conditionValue.trim()) {
      toast({ title: "Condition value is required", variant: "destructive" });
      return;
    }
    if (meta.needsOfficer && !form.targetOfficer) {
      toast({ title: "Target officer is required", variant: "destructive" });
      return;
    }

    await createRule.mutateAsync({
      data: {
        name: form.name.trim(),
        conditionType: form.conditionType,
        conditionValue: meta.needsValue ? form.conditionValue.trim() : null,
        targetOfficer: meta.needsOfficer ? form.targetOfficer : null,
        priority: rules.length,
        enabled: true,
      },
    });

    setForm(EMPTY_FORM);
    setShowForm(false);
    invalidateRules();
    toast({ title: "Rule created" });
  }

  async function handleToggle(id: number, enabled: boolean) {
    await updateRule.mutateAsync({ id, data: { enabled } });
    invalidateRules();
  }

  async function handleDelete(id: number) {
    await deleteRule.mutateAsync({ id });
    invalidateRules();
    toast({ title: "Rule deleted" });
  }

  async function handlePriorityChange(id: number, delta: -1 | 1) {
    const sorted = [...rules].sort((a, b) => a.priority - b.priority || a.id - b.id);
    const idx = sorted.findIndex((r) => r.id === id);
    const swapIdx = idx + delta;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;

    const a = sorted[idx];
    const b = sorted[swapIdx];
    await Promise.all([
      updateRule.mutateAsync({ id: a.id, data: { priority: b.priority === a.priority ? b.priority + delta : b.priority } }),
      updateRule.mutateAsync({ id: b.id, data: { priority: a.priority } }),
    ]);
    invalidateRules();
  }

  async function handleAutoAssign() {
    const result = await autoAssign.mutateAsync({
      data: { enableFallback, triggeredBy: activeOfficer ?? "manual" },
    });
    setLastResult(result);
    queryClient.invalidateQueries({ queryKey: ["/api/cases"] });
    queryClient.invalidateQueries({ queryKey: ["/api/cases/auto-assign/history"] });
    toast({
      title: `Auto-assign complete`,
      description: `${result.assigned} case${result.assigned !== 1 ? "s" : ""} assigned, ${result.skipped} skipped`,
    });
  }

  const sorted = [...rules].sort((a, b) => a.priority - b.priority || a.id - b.id);

  return (
    <div className="space-y-6 pb-12">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Assignment Rules</h1>
          <p className="text-muted-foreground mt-1">
            Configure auto-assignment logic. Rules are evaluated top-to-bottom — first match wins.
          </p>
        </div>
        <div className="flex gap-2 shrink-0 items-center">
          <Button
            variant="outline"
            onClick={() => setShowForm((v) => !v)}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            New Rule
          </Button>
          <div className="flex items-center gap-2 rounded-lg border border-border/50 bg-card/60 px-3 py-1.5">
            <button
              onClick={() => setEnableFallback((v) => !v)}
              className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
              title={enableFallback ? "Disable fallback round-robin" : "Enable fallback round-robin"}
            >
              {enableFallback ? (
                <ToggleRight className="h-5 w-5 text-primary" />
              ) : (
                <ToggleLeft className="h-5 w-5" />
              )}
            </button>
            <span className="text-xs text-muted-foreground whitespace-nowrap">
              Fallback round-robin
            </span>
          </div>
          <Button
            onClick={handleAutoAssign}
            disabled={autoAssign.isPending || (rules.filter((r) => r.enabled).length === 0 && !enableFallback)}
            className="gap-2"
          >
            {autoAssign.isPending ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            Run Auto-Assign
          </Button>
        </div>
      </div>

      {/* Daily schedule info */}
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-primary/30 bg-primary/5 px-4 py-2.5 text-sm text-muted-foreground">
        <Zap className="h-4 w-4 text-primary shrink-0" />
        <span>
          Rules also run automatically every day at <strong className="text-foreground">9:00 AM Bangladesh time</strong> — assigning all new unassigned cases overnight.
        </span>
      </div>

      {/* Create form */}
      {showForm && (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">New Assignment Rule</CardTitle>
            <CardDescription>Runs top-to-bottom against each unassigned case.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Rule Name</label>
                <Input
                  placeholder="e.g. High-value to Karim"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Condition Type</label>
                <Select
                  value={form.conditionType}
                  onValueChange={(v) => setForm({ ...form, conditionType: v as ConditionType, conditionValue: "", targetOfficer: "" })}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONDITION_TYPES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {meta.needsValue && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {form.conditionType === "risk_tier" ? "Risk Tier" : "Threshold (৳)"}
                  </label>
                  {form.conditionType === "risk_tier" ? (
                    <Select
                      value={form.conditionValue}
                      onValueChange={(v) => setForm({ ...form, conditionValue: v })}
                    >
                      <SelectTrigger className="bg-background">
                        <SelectValue placeholder="Select tier" />
                      </SelectTrigger>
                      <SelectContent>
                        {RISK_TIERS.map((t) => (
                          <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      type="number"
                      placeholder="e.g. 1000000"
                      value={form.conditionValue}
                      onChange={(e) => setForm({ ...form, conditionValue: e.target.value })}
                      className="bg-background"
                    />
                  )}
                </div>
              )}

              {meta.needsOfficer && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Assign To</label>
                  <Select
                    value={form.targetOfficer}
                    onValueChange={(v) => setForm({ ...form, targetOfficer: v })}
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue placeholder="Select officer" />
                    </SelectTrigger>
                    <SelectContent>
                      {OFFICERS.map((o) => (
                        <SelectItem key={o.name} value={o.name}>{o.name} — {o.role}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }}>
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={createRule.isPending} className="gap-2">
                <Plus className="h-4 w-4" />
                Add Rule
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rules list */}
      <Card className="border-border/50 bg-card/50 backdrop-blur">
        <CardContent className="p-4 space-y-2">
          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))
          ) : sorted.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center text-muted-foreground gap-3">
              <Zap className="h-10 w-10 opacity-25" />
              <p className="text-sm">No rules yet. Create your first rule to start auto-assigning cases.</p>
            </div>
          ) : (
            sorted.map((rule, i) => (
              <RuleCard
                key={rule.id}
                rule={rule}
                index={i}
                total={sorted.length}
                onToggle={handleToggle}
                onDelete={handleDelete}
                onPriorityChange={handlePriorityChange}
              />
            ))
          )}
        </CardContent>
      </Card>

      {/* Last run result */}
      {lastResult && (
        <div className="space-y-3">
          {/* Assigned cases */}
          <Card className="border-emerald-500/30 bg-emerald-500/5">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="font-semibold text-sm text-emerald-700 dark:text-emerald-400">
                  Last Run — {lastResult.assigned} assigned, {lastResult.skipped} skipped
                </span>
              </div>
              {lastResult.assignments.length > 0 ? (
                <div className="space-y-1.5">
                  {lastResult.assignments.map((a) => (
                    <div key={a.caseId} className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-muted-foreground w-14">#{a.caseId}</span>
                      <span className="text-foreground font-medium">{a.officer}</span>
                      <span className="text-muted-foreground">via rule "{a.ruleName}"</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No unassigned cases were found — all cases are already assigned.</p>
              )}
            </CardContent>
          </Card>

          {/* Skipped cases */}
          {lastResult.skippedCases.length > 0 && (
            <Card className="border-amber-500/30 bg-amber-500/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <span className="font-semibold text-sm text-amber-700 dark:text-amber-400">
                    {lastResult.skippedCases.length} case{lastResult.skippedCases.length !== 1 ? "s" : ""} skipped — no rule matched
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mb-2">
                  These cases were not assigned. Enable the <strong>fallback round-robin</strong> toggle above and re-run to assign them automatically.
                </p>
                <div className="space-y-1.5">
                  {lastResult.skippedCases.map((s) => (
                    <div key={s.caseId} className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-muted-foreground w-14">#{s.caseId}</span>
                      <span className="text-amber-700 dark:text-amber-400">{s.reason}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* History */}
      <Card className="border-border/50 bg-card/50 backdrop-blur">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">Run History</CardTitle>
          </div>
          <CardDescription>
            Past auto-assign runs — including overnight scheduled runs. Shows the last 20.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 pt-0 space-y-3">
          {historyLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))
          ) : history.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center text-muted-foreground gap-2">
              <Clock className="h-8 w-8 opacity-25" />
              <p className="text-sm">No runs recorded yet. Run auto-assign to see history here.</p>
            </div>
          ) : (
            history.map((run) => (
              <HistoryRunCard key={run.id} run={run} />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function HistoryRunCard({ run }: {
  run: {
    id: number;
    triggeredBy: string;
    assignedCount: number;
    skippedCount: number;
    assignments: { caseId: number; officer: string; ruleName: string }[];
    skippedCases: { caseId: number; reason: string }[];
    createdAt: string;
  };
}) {
  const [expanded, setExpanded] = useState(false);
  const date = new Date(run.createdAt);
  const label =
    run.triggeredBy === "scheduler"
      ? "Scheduled (overnight)"
      : `Manual — ${run.triggeredBy}`;

  return (
    <div className="rounded-xl border border-border/50 bg-card/60 overflow-hidden">
      <button
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/20 transition-colors"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium truncate">{label}</span>
            <Badge variant={run.skippedCount > 0 ? "secondary" : "default"} className="text-[11px] shrink-0">
              {run.assignedCount} assigned
            </Badge>
            {run.skippedCount > 0 && (
              <Badge variant="outline" className="text-[11px] shrink-0 border-amber-500/50 text-amber-600 dark:text-amber-400">
                {run.skippedCount} skipped
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}{" "}
            at {date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
          </p>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border/30 px-4 pb-3 pt-3 space-y-3">
          {run.assignments.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1.5">Assigned</p>
              <div className="space-y-1">
                {run.assignments.map((a) => (
                  <div key={a.caseId} className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-muted-foreground w-14">#{a.caseId}</span>
                    <span className="font-medium">{a.officer}</span>
                    <span className="text-muted-foreground">via "{a.ruleName}"</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {run.skippedCases.length > 0 && (
            <div>
              <p className="text-xs font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wide mb-1.5">Skipped</p>
              <div className="space-y-1">
                {run.skippedCases.map((s) => (
                  <div key={s.caseId} className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-muted-foreground w-14">#{s.caseId}</span>
                    <span className="text-amber-700 dark:text-amber-400">{s.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {run.assignments.length === 0 && run.skippedCases.length === 0 && (
            <p className="text-xs text-muted-foreground">No unassigned cases found — nothing to do.</p>
          )}
        </div>
      )}
    </div>
  );
}
