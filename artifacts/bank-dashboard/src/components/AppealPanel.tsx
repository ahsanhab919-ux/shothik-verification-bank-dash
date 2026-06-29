import { useState } from "react";
import {
  useListCaseAppeals,
  useCreateAppeal,
  getListCaseAppealsQueryKey,
} from "@workspace/api-client-react";
import { useActiveOfficer } from "@/hooks/use-active-officer";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { OFFICERS, officerColor } from "@/lib/officers";
import {
  Gavel, CheckCircle2, XCircle, Clock, Send, AlertTriangle, MessageSquare,
} from "lucide-react";
import { format } from "date-fns";

const STATUS_CONFIG = {
  pending: { label: "Pending Review", color: "bg-amber-500/10 text-amber-600 border-amber-500/20", icon: Clock },
  upheld: { label: "Upheld", color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20", icon: CheckCircle2 },
  dismissed: { label: "Dismissed", color: "bg-red-500/10 text-red-600 border-red-500/20", icon: XCircle },
};

export function AppealPanel({ caseId, assignedOfficer }: { caseId: number; assignedOfficer: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { activeOfficer } = useActiveOfficer();

  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: appeals = [], isLoading } = useListCaseAppeals(caseId, {
    query: { queryKey: getListCaseAppealsQueryKey(caseId), refetchInterval: 10000 },
  });

  const createAppeal = useCreateAppeal();

  const existingAppeal = appeals[0];
  const officerInfo = OFFICERS.find((o) => o.name === assignedOfficer);

  const canAppeal =
    !existingAppeal &&
    activeOfficer === assignedOfficer;

  async function handleSubmit() {
    if (reason.trim().length < 10) {
      toast({ title: "Reason too short", description: "Please provide at least 10 characters.", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      await createAppeal.mutateAsync({
        id: caseId,
        data: { appealingOfficer: assignedOfficer, reason: reason.trim() },
      });
      setReason("");
      queryClient.invalidateQueries({ queryKey: getListCaseAppealsQueryKey(caseId) });
      toast({ title: "Appeal submitted", description: "A senior officer will review your appeal." });
    } catch {
      toast({ title: "Submission failed", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="border-amber-500/30 bg-amber-500/5">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base text-amber-700 dark:text-amber-400">
          <Gavel className="h-4 w-4" />
          Appeal Rejection
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : existingAppeal ? (
          /* Show existing appeal */
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`h-7 w-7 rounded-full border flex items-center justify-center text-[10px] font-bold shrink-0 ${officerColor(assignedOfficer)}`}
                >
                  {officerInfo?.initials ?? "??"}
                </span>
                <div>
                  <p className="text-xs font-semibold">{existingAppeal.appealingOfficer}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {format(new Date(existingAppeal.createdAt), "MMM d, yyyy · HH:mm")}
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                  STATUS_CONFIG[existingAppeal.status as keyof typeof STATUS_CONFIG]?.color
                }`}
              >
                {STATUS_CONFIG[existingAppeal.status as keyof typeof STATUS_CONFIG]?.label}
              </span>
            </div>

            <div className="rounded-lg bg-background/60 border border-border/40 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 flex items-center gap-1">
                <MessageSquare className="h-3 w-3" /> Appeal Reason
              </div>
              <p className="text-sm text-foreground leading-relaxed">{existingAppeal.reason}</p>
            </div>

            {existingAppeal.reviewedBy && (
              <div className="rounded-lg bg-background/60 border border-border/40 p-3 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Reviewed by {existingAppeal.reviewedBy}
                </div>
                {existingAppeal.reviewNote && (
                  <p className="text-sm text-muted-foreground leading-relaxed">{existingAppeal.reviewNote}</p>
                )}
              </div>
            )}
          </div>
        ) : canAppeal ? (
          /* Submit form — only if this officer is active */
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span
                className={`h-7 w-7 rounded-full border flex items-center justify-center text-[10px] font-bold shrink-0 ${officerColor(assignedOfficer)}`}
              >
                {officerInfo?.initials ?? "??"}
              </span>
              <div>
                <p className="text-xs font-semibold">{assignedOfficer}</p>
                <p className="text-[10px] text-muted-foreground">{officerInfo?.role}</p>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-1.5">
                Reason for Appeal
              </label>
              <textarea
                rows={4}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why this rejection should be reconsidered. Include any supporting evidence or context…"
                className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                {reason.trim().length}/10 characters minimum
              </p>
            </div>
            <Button
              size="sm"
              onClick={handleSubmit}
              disabled={submitting || reason.trim().length < 10}
              className="gap-2 w-full"
            >
              <Send className="h-3.5 w-3.5" />
              Submit Appeal
            </Button>
          </div>
        ) : (
          /* Not the assigned officer */
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              {assignedOfficer} can submit an appeal from their{" "}
              <strong>My Queue</strong> profile.
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
