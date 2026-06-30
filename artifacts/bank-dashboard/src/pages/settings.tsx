import { useState, useEffect, useCallback } from "react";
import { Trash2, Loader2, ShieldOff, RefreshCw } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const OFFICER_NAME_KEY = "shothik_officer_name";

function getSessionToken(): string {
  return localStorage.getItem("shothik_session_token") ?? "";
}

function getCurrentOfficerName(): string {
  return localStorage.getItem(OFFICER_NAME_KEY) ?? "";
}

interface OfficerCredential {
  id: number;
  officerName: string | null;
  credentialId: string;
  createdAt: string;
}

interface GroupedCredentials {
  officerName: string;
  credentials: OfficerCredential[];
  isCurrentOfficer: boolean;
}

async function apiFetch(path: string, options?: RequestInit) {
  const token = getSessionToken();
  const res = await fetch(`${BASE}/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "x-session-token": token,
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

function groupByOfficer(credentials: OfficerCredential[], currentOfficer: string): GroupedCredentials[] {
  const map = new Map<string, OfficerCredential[]>();
  for (const cred of credentials) {
    const name = cred.officerName ?? "(unknown)";
    if (!map.has(name)) map.set(name, []);
    map.get(name)!.push(cred);
  }
  return Array.from(map.entries())
    .map(([officerName, creds]) => ({
      officerName,
      credentials: creds,
      isCurrentOfficer: currentOfficer !== "" && officerName === currentOfficer,
    }))
    .sort((a, b) => {
      if (a.isCurrentOfficer) return -1;
      if (b.isCurrentOfficer) return 1;
      return a.officerName.localeCompare(b.officerName);
    });
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function SettingsPage() {
  const [credentials, setCredentials] = useState<OfficerCredential[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState<number | null>(null);

  const currentOfficer = getCurrentOfficerName();
  const [view, setView] = useState<"mine" | "all">(() =>
    getCurrentOfficerName() ? "mine" : "all",
  );

  const fetchCredentials = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch("/auth/passkey/credentials");
      setCredentials(data.credentials ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load credentials");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCredentials();
  }, [fetchCredentials]);

  async function handleRevoke(id: number) {
    setRevoking(id);
    try {
      await apiFetch(`/auth/passkey/credentials/${id}`, { method: "DELETE" });
      setCredentials((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke credential");
    } finally {
      setRevoking(null);
    }
  }

  const grouped = groupByOfficer(credentials, currentOfficer);
  const showToggle = Boolean(currentOfficer) && credentials.length > 0;
  const visibleGroups =
    showToggle && view === "mine"
      ? grouped.filter((g) => g.isCurrentOfficer)
      : grouped;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {currentOfficer
              ? <>Signed in as <span className="font-medium text-foreground">{currentOfficer}</span>. Manage passkey credentials for all officers.</>
              : "Manage registered passkey credentials for all officers."}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchCredentials} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {showToggle && (
        <div className="inline-flex items-center rounded-lg border border-border bg-muted/30 p-0.5 text-sm">
          <button
            type="button"
            onClick={() => setView("mine")}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              view === "mine"
                ? "bg-primary/20 text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            My keys
          </button>
          <button
            type="button"
            onClick={() => setView("all")}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              view === "all"
                ? "bg-primary/20 text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            All officers
          </button>
        </div>
      )}

      {error && (
        <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {loading && credentials.length === 0 && (
        <div className="flex items-center gap-3 text-muted-foreground text-sm py-8">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading credentials…
        </div>
      )}

      {!loading && credentials.length === 0 && !error && (
        <div className="text-sm text-muted-foreground py-8 text-center border border-dashed border-border rounded-lg">
          No officer passkey credentials found.
        </div>
      )}

      {!loading && credentials.length > 0 && visibleGroups.length === 0 && view === "mine" && (
        <div className="text-sm text-muted-foreground py-8 text-center border border-dashed border-border rounded-lg">
          You have no passkey credentials registered yet.{" "}
          <button
            type="button"
            onClick={() => setView("all")}
            className="text-primary hover:underline font-medium"
          >
            View all officers
          </button>
        </div>
      )}

      {visibleGroups.map(({ officerName, credentials: creds, isCurrentOfficer }) => (
        <div
          key={officerName}
          className={`rounded-xl border overflow-hidden ${
            isCurrentOfficer
              ? "border-primary/50 ring-1 ring-primary/20 bg-card"
              : "border-border bg-card"
          }`}
        >
          <div
            className={`px-5 py-3 border-b flex items-center justify-between gap-3 ${
              isCurrentOfficer ? "border-primary/30 bg-primary/5" : "border-border/50 bg-muted/30"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold truncate">{officerName}</span>
              {isCurrentOfficer && (
                <Badge className="text-[10px] px-1.5 py-0 bg-primary/20 text-primary border-primary/30 shrink-0">
                  You
                </Badge>
              )}
            </div>
            <Badge variant="secondary" className="text-xs shrink-0">
              {creds.length} {creds.length === 1 ? "key" : "keys"}
            </Badge>
          </div>
          <div className="divide-y divide-border/50">
            {creds.map((cred) => (
              <div key={cred.id} className="flex items-center justify-between px-5 py-3 gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-mono text-muted-foreground truncate">
                    ID: {cred.credentialId.slice(0, 24)}…
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Registered {formatDate(cred.createdAt)}
                  </p>
                </div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                      disabled={revoking === cred.id}
                    >
                      {revoking === cred.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span className="ml-1.5">Revoke</span>
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="flex items-center gap-2">
                        <ShieldOff className="h-5 w-5 text-red-400" />
                        Revoke passkey?
                      </AlertDialogTitle>
                      <AlertDialogDescription asChild>
                        <div className="space-y-2">
                          <p>
                            This will permanently remove <strong>{officerName}</strong>&apos;s passkey
                            credential registered on {formatDate(cred.createdAt)}.
                          </p>
                          {creds.length === 1 ? (
                            <p className="text-amber-400 font-medium">
                              ⚠ This is {isCurrentOfficer ? "your" : `${officerName}'s`} only passkey.
                              Revoking it will lock {isCurrentOfficer ? "you" : "them"} out until a new passkey is registered using the enrollment secret.
                            </p>
                          ) : (
                            <p>
                              They will still have {creds.length - 1} other passkey{creds.length - 1 !== 1 ? "s" : ""} registered.
                            </p>
                          )}
                        </div>
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => void handleRevoke(cred.id)}
                        className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
                      >
                        Revoke
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
