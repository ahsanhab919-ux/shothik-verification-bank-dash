import { useState } from "react";
import { useListNotifications, useMarkNotificationRead, useMarkAllNotificationsRead, getListNotificationsQueryKey } from "@workspace/api-client-react";
import { useActiveOfficer } from "@/hooks/use-active-officer";
import { Bell, CheckCircle2, Gavel, UserCheck, X } from "lucide-react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Link } from "wouter";

const TYPE_CONFIG: Record<string, { icon: React.ElementType; color: string; bg: string }> = {
  assignment: { icon: UserCheck, color: "text-indigo-500", bg: "bg-indigo-50" },
  appeal_submitted: { icon: Gavel, color: "text-amber-500", bg: "bg-amber-50" },
  appeal_reviewed: { icon: CheckCircle2, color: "text-emerald-500", bg: "bg-emerald-50" },
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const activeOfficer = useActiveOfficer();

  const notifParams = activeOfficer ? { officer: activeOfficer } : { officer: "" };
  const { data: notifications, refetch } = useListNotifications(
    notifParams,
    {
      query: {
        queryKey: getListNotificationsQueryKey(notifParams),
        enabled: !!activeOfficer,
        refetchInterval: 15000,
      },
    }
  );

  const { mutate: markRead } = useMarkNotificationRead();
  const { mutate: markAllRead } = useMarkAllNotificationsRead();

  const items = notifications ?? [];
  const unreadCount = items.filter((n) => !n.readAt).length;

  function handleMarkAll() {
    if (!activeOfficer) return;
    markAllRead(
      { data: { officer: activeOfficer } },
      { onSuccess: () => refetch() }
    );
  }

  function handleMarkOne(id: number) {
    markRead({ id }, { onSuccess: () => refetch() });
  }

  if (!activeOfficer) {
    return (
      <button className="relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors">
        <Bell className="h-4 w-4" />
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-primary text-[10px] font-bold text-white flex items-center justify-center leading-none">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-80 rounded-xl border border-border/60 bg-card shadow-xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/50 bg-muted/20">
              <div>
                <span className="text-sm font-semibold">Notifications</span>
                {unreadCount > 0 && (
                  <span className="ml-2 text-[10px] font-mono text-primary">{unreadCount} unread</span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  onClick={handleMarkAll}
                  className="text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                >
                  Mark all read
                </button>
              )}
            </div>

            {/* List */}
            <div className="max-h-80 overflow-y-auto divide-y divide-border/30">
              {items.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  <Bell className="h-6 w-6 mx-auto mb-2 opacity-30" />
                  No notifications yet
                </div>
              ) : (
                items.map((n) => {
                  const cfg = TYPE_CONFIG[n.type] ?? TYPE_CONFIG.assignment;
                  const Icon = cfg.icon;
                  const isUnread = !n.readAt;
                  return (
                    <div
                      key={n.id}
                      className={`flex items-start gap-3 px-4 py-3 transition-colors ${isUnread ? "bg-primary/5" : ""}`}
                    >
                      <div className={`mt-0.5 shrink-0 h-7 w-7 rounded-full flex items-center justify-center ${cfg.bg}`}>
                        <Icon className={`h-3.5 w-3.5 ${cfg.color}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm leading-snug ${isUnread ? "font-semibold" : "font-medium"}`}>
                          {n.title}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.body}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {formatDistanceToNow(parseISO(n.createdAt), { addSuffix: true })}
                          </span>
                          {n.caseId && (
                            <Link
                              href={`/cases/${n.caseId}`}
                              onClick={() => { handleMarkOne(n.id); setOpen(false); }}
                              className="text-[10px] text-primary underline underline-offset-2 hover:opacity-80"
                            >
                              Case #{n.caseId}
                            </Link>
                          )}
                        </div>
                      </div>
                      {isUnread && (
                        <button
                          onClick={() => handleMarkOne(n.id)}
                          className="shrink-0 mt-0.5 text-muted-foreground hover:text-foreground transition-colors"
                          title="Mark as read"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 border-t border-border/30 bg-muted/10">
              <p className="text-[11px] text-muted-foreground">
                Signed in as <span className="font-medium text-foreground">{activeOfficer}</span> ·{" "}
                <Link href="/my-queue" onClick={() => setOpen(false)} className="text-primary hover:opacity-80">
                  My Queue
                </Link>
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
