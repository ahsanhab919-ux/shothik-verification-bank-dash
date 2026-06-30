import { useState } from "react";
import { Link } from "wouter";
import {
  useListAppeals,
  useReviewAppeal,
  getListAppealsQueryKey,
} from "@workspace/api-client-react";
import { useActiveOfficer } from "@/hooks/use-active-officer";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { OFFICERS, officerColor } from "@/lib/officers";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Gavel, Clock, CheckCircle2, XCircle, MessageSquare, ExternalLink, Filter,
} from "lucide-react";
import { format } from "date-fns";

const STATUS_CONFIG = {
  pending: { label: "Pending", color: "bg-amber-500/10 text-amber-600 border-amber-500/20 border", icon: Clock },
  upheld: { label: "Upheld", color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 border", icon: CheckCircle2 },
  dismissed: { label: "Dismissed", color: "bg-red-500/10 text-red-600 border-red-500/20 border", icon: XCircle },
};

function ReviewForm({
  appealId,
  reviewedBy,
  onDone,
}: {
  appealId: number;
  reviewedBy: string;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const reviewAppeal = useReviewAppeal();
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleReview(status: "upheld" | "dismissed") {
    setLoading(true);
    try {
      await reviewAppeal.mutateAsync({
        id: appealId,
        data: { status, reviewedBy, reviewNote: note.trim() || undefined },
      });
      queryClient.invalidateQueries({ queryKey: getListAppealsQueryKey() });
      toast({
        title: status === "upheld" ? "Appeal Upheld" : "Appeal Dismissed",
        description: `Decision recorded by ${reviewedBy}.`,
      });
      onDone();
    } catch (err: unknown) {
      let description: string | undefined;
      if (err && typeof err === "object" && "data" in err) {
        const data = (err as { data?: { error?: string } }).data;
        description = data?.error;
      }
      toast({
        title: "Review failed",
        description: description ?? "An unexpected error occurred.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  if (!reviewedBy) {
    return (
      <div className="mt-3 pt-3 border-t border-border/40">
        <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
          <Gavel className="h-3.5 w-3.5 shrink-0" />
          Select an officer profile in{" "}
          <Link href="/my-queue" className="underline underline-offset-2 font-medium">
            My Queue
          </Link>{" "}
          before submitting a review decision.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 pt-3 border-t border-border/40 space-y-2">
      <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
        Review Note (optional)
      </label>
      <textarea
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Add a note explaining your decision…"
        className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary"
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => handleReview("upheld")}
          disabled={loading || !reviewedBy}
          className="flex-1 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Uphold Appeal
        </Button>
        <Button
          size="sm"
          variant="destructive"
          onClick={() => handleReview("dismissed")}
          disabled={loading || !reviewedBy}
          className="flex-1 gap-1.5"
        >
          <XCircle className="h-3.5 w-3.5" /> Dismiss
        </Button>
      </div>
    </div>
  );
}

export default function AppealsPage() {
  const activeOfficer = useActiveOfficer();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const appealsParams = { status: statusFilter !== "all" ? (statusFilter as "pending" | "upheld" | "dismissed") : undefined };
  const { data: appeals = [], isLoading } = useListAppeals(
    appealsParams,
    { query: { queryKey: getListAppealsQueryKey(appealsParams), refetchInterval: 10000 } }
  );

  const pendingCount = appeals.filter((a) => a.status === "pending").length;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
            Appeal Audit Log
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 text-sm font-semibold text-amber-600">
                <Clock className="h-3.5 w-3.5" />
                {pendingCount} pending
              </span>
            )}
          </h1>
          <p className="text-muted-foreground mt-1">
            Review and action officer appeals on rejected cases.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[160px] bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Appeals</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="upheld">Upheld</SelectItem>
              <SelectItem value="dismissed">Dismissed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Active officer banner */}
      {activeOfficer && (
        <div className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-4 py-2.5 text-sm">
          <span
            className={`h-6 w-6 rounded-full border flex items-center justify-center text-[10px] font-bold shrink-0 ${officerColor(activeOfficer)}`}
          >
            {OFFICERS.find((o) => o.name === activeOfficer)?.initials}
          </span>
          <span className="text-muted-foreground">
            Reviewing as <strong className="text-foreground">{activeOfficer}</strong> — your name will be recorded on each decision.
          </span>
        </div>
      )}

      {!activeOfficer && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-2.5 text-sm text-amber-700 dark:text-amber-400">
          <Gavel className="h-4 w-4 shrink-0" />
          <span>
            Select your officer profile in{" "}
            <Link href="/my-queue" className="underline underline-offset-2 font-medium">My Queue</Link>{" "}
            to record who is reviewing appeals.
          </span>
        </div>
      )}

      {/* Appeals list */}
      <div className="space-y-3">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full rounded-xl" />
          ))
        ) : appeals.length === 0 ? (
          <Card className="border-border/50 bg-card/50">
            <CardContent className="flex flex-col items-center py-16 text-muted-foreground gap-3">
              <Gavel className="h-10 w-10 opacity-25" />
              <p className="text-sm">
                {statusFilter === "all" ? "No appeals submitted yet." : `No ${statusFilter} appeals.`}
              </p>
            </CardContent>
          </Card>
        ) : (
          appeals.map((appeal) => {
            const sc = STATUS_CONFIG[appeal.status as keyof typeof STATUS_CONFIG];
            const StatusIcon = sc.icon;
            const officerInfo = OFFICERS.find((o) => o.name === appeal.appealingOfficer);
            const isExpanded = expandedId === appeal.id;

            return (
              <Card
                key={appeal.id}
                className={`border-border/50 bg-card/50 transition-all ${appeal.status === "pending" ? "border-amber-500/20" : ""}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    {/* Officer avatar */}
                    <span
                      className={`h-9 w-9 rounded-full border flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${officerColor(appeal.appealingOfficer)}`}
                    >
                      {officerInfo?.initials ?? "??"}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <span className="font-semibold text-sm">{appeal.appealingOfficer}</span>
                          <span className="text-muted-foreground text-xs ml-2">
                            on Case{" "}
                            <Link href={`/cases/${appeal.caseId}`} className="font-mono underline underline-offset-2 hover:text-foreground">
                              #{appeal.caseId}
                            </Link>
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">
                            {format(new Date(appeal.createdAt), "MMM d, yyyy · HH:mm")}
                          </span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${sc.color}`}>
                            <StatusIcon className="h-3 w-3" />
                            {sc.label}
                          </span>
                        </div>
                      </div>

                      {/* Reason */}
                      <div className="mt-2 rounded-lg bg-muted/30 border border-border/40 px-3 py-2">
                        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                          <MessageSquare className="h-3 w-3" /> Reason
                        </div>
                        <p className="text-sm text-foreground leading-relaxed">{appeal.reason}</p>
                      </div>

                      {/* Review result if done */}
                      {appeal.reviewedBy && (
                        <div className="mt-2 rounded-lg bg-muted/20 border border-border/30 px-3 py-2">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-0.5">
                            Decision by {appeal.reviewedBy}
                          </div>
                          {appeal.reviewNote ? (
                            <p className="text-sm text-muted-foreground">{appeal.reviewNote}</p>
                          ) : (
                            <p className="text-xs text-muted-foreground italic">No note added.</p>
                          )}
                        </div>
                      )}

                      {/* Actions for pending */}
                      {appeal.status === "pending" && activeOfficer && activeOfficer !== appeal.appealingOfficer && (
                        <div>
                          <button
                            onClick={() => setExpandedId(isExpanded ? null : appeal.id)}
                            className="mt-2 text-xs text-primary underline underline-offset-2 hover:text-primary/80"
                          >
                            {isExpanded ? "Cancel" : "Review this appeal →"}
                          </button>
                          {isExpanded && (
                            <ReviewForm
                              appealId={appeal.id}
                              reviewedBy={activeOfficer}
                              onDone={() => setExpandedId(null)}
                            />
                          )}
                        </div>
                      )}

                      {appeal.status === "pending" && !activeOfficer && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                          <Gavel className="h-3 w-3 shrink-0" />
                          Select an officer in{" "}
                          <Link href="/my-queue" className="underline underline-offset-2 font-medium">
                            My Queue
                          </Link>{" "}
                          to review this appeal.
                        </p>
                      )}

                      {appeal.status === "pending" && activeOfficer && activeOfficer === appeal.appealingOfficer && (
                        <p className="mt-2 text-xs text-muted-foreground italic">
                          A different officer must review this appeal.
                        </p>
                      )}

                      {/* Link to case */}
                      <Link
                        href={`/cases/${appeal.caseId}`}
                        className="inline-flex items-center gap-1 mt-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <ExternalLink className="h-3 w-3" /> Open Case #{appeal.caseId}
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
