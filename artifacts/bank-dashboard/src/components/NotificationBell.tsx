import { useMemo, useState } from "react";
import { useListCases } from "@workspace/api-client-react";
import { Bell, CheckCircle2, XCircle, Clock } from "lucide-react";
import { format, isToday, parseISO } from "date-fns";
import { Link } from "wouter";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { data } = useListCases({ limit: 200 }, { query: { refetchInterval: 15000 } });

  const notifications = useMemo(() => {
    if (!data?.cases) return [];
    return data.cases
      .filter((c) => {
        const updated = parseISO(c.updatedAt);
        return isToday(updated) && (c.status === "approved" || c.status === "rejected" || c.status === "review");
      })
      .sort((a, b) => parseISO(b.updatedAt).getTime() - parseISO(a.updatedAt).getTime())
      .slice(0, 20);
  }, [data]);

  const approved = notifications.filter((c) => c.status === "approved").length;
  const rejected = notifications.filter((c) => c.status === "rejected").length;
  const review = notifications.filter((c) => c.status === "review").length;
  const count = notifications.length;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
      >
        <Bell className="h-4 w-4" />
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-primary text-[10px] font-bold text-white flex items-center justify-center leading-none">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-80 rounded-xl border border-border/60 bg-card shadow-xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 bg-muted/20">
              <span className="text-sm font-semibold">Today's Activity</span>
              <div className="flex items-center gap-2 text-[10px] font-mono">
                {approved > 0 && (
                  <span className="flex items-center gap-0.5 text-emerald-600">
                    <CheckCircle2 className="h-3 w-3" /> {approved}
                  </span>
                )}
                {rejected > 0 && (
                  <span className="flex items-center gap-0.5 text-red-500">
                    <XCircle className="h-3 w-3" /> {rejected}
                  </span>
                )}
                {review > 0 && (
                  <span className="flex items-center gap-0.5 text-amber-500">
                    <Clock className="h-3 w-3" /> {review}
                  </span>
                )}
              </div>
            </div>

            {/* List */}
            <div className="max-h-72 overflow-y-auto divide-y divide-border/30">
              {notifications.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  No decisions made today
                </div>
              ) : (
                notifications.map((c) => (
                  <Link
                    key={c.id}
                    href={`/cases/${c.id}`}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-muted/40 transition-colors"
                  >
                    <span className="mt-0.5 shrink-0">
                      {c.status === "approved" && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                      {c.status === "rejected" && <XCircle className="h-4 w-4 text-red-500" />}
                      {c.status === "review" && <Clock className="h-4 w-4 text-amber-500" />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{c.applicantName}</p>
                      <p className="text-xs text-muted-foreground">
                        #{c.id} ·{" "}
                        <span
                          className={
                            c.status === "approved"
                              ? "text-emerald-600"
                              : c.status === "rejected"
                              ? "text-red-500"
                              : "text-amber-500"
                          }
                        >
                          {c.status === "approved" ? "Approved" : c.status === "rejected" ? "Rejected" : "Sent for review"}
                        </span>
                      </p>
                    </div>
                    <span className="text-[10px] text-muted-foreground font-mono shrink-0 mt-0.5">
                      {format(parseISO(c.updatedAt), "HH:mm")}
                    </span>
                  </Link>
                ))
              )}
            </div>

            {/* Footer */}
            {notifications.length > 0 && (
              <div className="px-4 py-2.5 border-t border-border/30 bg-muted/10">
                <Link
                  href="/cases"
                  onClick={() => setOpen(false)}
                  className="text-xs text-primary hover:opacity-80 transition-opacity"
                >
                  View all cases →
                </Link>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
