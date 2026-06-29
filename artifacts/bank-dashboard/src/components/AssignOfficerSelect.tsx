import { useState } from "react";
import { useUpdateCase, getGetCaseQueryKey, getListCasesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { OFFICERS, officerColor, getOfficer } from "@/lib/officers";
import { useToast } from "@/hooks/use-toast";
import { UserCheck, ChevronDown, X } from "lucide-react";

export function AssignOfficerSelect({
  caseId,
  currentOfficer,
}: {
  caseId: number;
  currentOfficer: string | null | undefined;
}) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const updateCase = useUpdateCase();

  const officerInfo = getOfficer(currentOfficer);

  function assign(name: string | null) {
    updateCase.mutate(
      { id: caseId, data: { assignedOfficer: name } },
      {
        onSuccess: () => {
          toast({
            title: name ? "Officer Assigned" : "Assignment Cleared",
            description: name
              ? `Case #${caseId} assigned to ${name}.`
              : `Case #${caseId} is now unassigned.`,
          });
          queryClient.invalidateQueries({ queryKey: getGetCaseQueryKey(caseId) });
          queryClient.invalidateQueries({ queryKey: getListCasesQueryKey() });
          setOpen(false);
        },
        onError: () => {
          toast({ title: "Failed to assign officer", variant: "destructive" });
        },
      }
    );
  }

  return (
    <div className="relative">
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
        <UserCheck className="h-3 w-3" /> Assigned Officer
      </div>

      <button
        onClick={() => setOpen((o) => !o)}
        disabled={updateCase.isPending}
        className="w-full flex items-center gap-2.5 rounded-lg border border-border/60 bg-background/50 px-3 py-2.5 text-sm hover:bg-muted/40 transition-colors disabled:opacity-50"
      >
        {officerInfo ? (
          <>
            <span
              className={`h-6 w-6 rounded-full border flex items-center justify-center text-[9px] font-bold shrink-0 ${officerColor(officerInfo.name)}`}
            >
              {officerInfo.initials}
            </span>
            <div className="flex-1 text-left min-w-0">
              <p className="font-medium truncate text-foreground">{officerInfo.name}</p>
              <p className="text-[10px] text-muted-foreground">{officerInfo.role}</p>
            </div>
          </>
        ) : (
          <>
            <span className="h-6 w-6 rounded-full border border-dashed border-muted-foreground/40 flex items-center justify-center shrink-0">
              <UserCheck className="h-3 w-3 text-muted-foreground/60" />
            </span>
            <span className="flex-1 text-left text-muted-foreground">Unassigned</span>
          </>
        )}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-border/60 bg-card shadow-xl overflow-hidden">
            {/* Unassign option */}
            {currentOfficer && (
              <button
                onClick={() => assign(null)}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted/40 transition-colors border-b border-border/40"
              >
                <span className="h-6 w-6 rounded-full border border-dashed border-muted-foreground/30 flex items-center justify-center shrink-0">
                  <X className="h-3 w-3" />
                </span>
                <span>Remove assignment</span>
              </button>
            )}

            {OFFICERS.map((officer) => (
              <button
                key={officer.name}
                onClick={() => assign(officer.name)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-muted/40 transition-colors ${
                  currentOfficer === officer.name ? "bg-primary/5" : ""
                }`}
              >
                <span
                  className={`h-6 w-6 rounded-full border flex items-center justify-center text-[9px] font-bold shrink-0 ${officerColor(officer.name)}`}
                >
                  {officer.initials}
                </span>
                <div className="flex-1 text-left min-w-0">
                  <p className="font-medium truncate">{officer.name}</p>
                  <p className="text-[10px] text-muted-foreground">{officer.role}</p>
                </div>
                {currentOfficer === officer.name && (
                  <span className="text-[10px] text-primary font-mono shrink-0">assigned</span>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
