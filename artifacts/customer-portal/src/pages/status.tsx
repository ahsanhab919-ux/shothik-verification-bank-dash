import { useState, useEffect, useRef } from "react";
import { Link, useParams, useLocation } from "wouter";
import { useGetCase, useListCaseAppeals } from "@workspace/api-client-react";
import {
  ShieldCheck,
  ArrowLeft,
  Search,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Activity,
  ChevronRight,
  Gavel,
  Fingerprint,
} from "lucide-react";
import { format } from "date-fns";
import { startAuthentication } from "@simplewebauthn/browser";

async function apiFetch(path: string, body: unknown) {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

const STATUS_CONFIG = {
  pending: {
    label: "Pending Review",
    icon: <Clock className="h-6 w-6 text-indigo-500" />,
    bg: "bg-indigo-50",
    border: "border-indigo-200",
    text: "text-indigo-700",
    bar: "bg-indigo-500",
    desc: "Your application has been received and is queued for AI verification.",
    progress: 15,
  },
  processing: {
    label: "Under Verification",
    icon: <Activity className="h-6 w-6 text-blue-500" />,
    bg: "bg-blue-50",
    border: "border-blue-200",
    text: "text-blue-700",
    bar: "bg-blue-500",
    desc: "Our AI agents are actively verifying your identity and details.",
    progress: 55,
  },
  review: {
    label: "Manual Review",
    icon: <AlertTriangle className="h-6 w-6 text-amber-500" />,
    bg: "bg-amber-50",
    border: "border-amber-200",
    text: "text-amber-700",
    bar: "bg-amber-500",
    desc: "A bank officer is reviewing your application. This usually takes 1–2 business days.",
    progress: 75,
  },
  approved: {
    label: "Approved",
    icon: <CheckCircle2 className="h-6 w-6 text-emerald-500" />,
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    text: "text-emerald-700",
    bar: "bg-emerald-500",
    desc: "Congratulations! Your loan application has been approved.",
    progress: 100,
  },
  rejected: {
    label: "Not Approved",
    icon: <XCircle className="h-6 w-6 text-red-500" />,
    bg: "bg-red-50",
    border: "border-red-200",
    text: "text-red-700",
    bar: "bg-red-500",
    desc: "Unfortunately, your application could not be approved at this time.",
    progress: 100,
  },
} as const;

const STATUS_LABELS: Record<string, string> = {
  approved: "🎉 Your loan application has been approved!",
  rejected: "Your application could not be approved at this time.",
  review: "Your application has been escalated for manual review.",
  processing: "Verification is now in progress.",
  pending: "Application received and queued.",
};

function StatusChangeBanner({ status, prevStatus }: { status: string; prevStatus: string | null }) {
  const [visible, setVisible] = useState(true);
  const changed = prevStatus !== null && prevStatus !== status;
  if (!changed || !visible) return null;

  const isGood = status === "approved";
  const isBad = status === "rejected";

  return (
    <div
      className={`rounded-xl border p-4 flex items-start gap-3 animate-in slide-in-from-top-2 duration-300 ${
        isGood
          ? "bg-emerald-50 border-emerald-200"
          : isBad
          ? "bg-red-50 border-red-200"
          : "bg-blue-50 border-blue-200"
      }`}
    >
      <span className="text-xl shrink-0">{isGood ? "🎉" : isBad ? "📋" : "🔄"}</span>
      <div className="flex-1 min-w-0">
        <p className={`font-semibold text-sm ${isGood ? "text-emerald-800" : isBad ? "text-red-800" : "text-blue-800"}`}>
          Status Updated
        </p>
        <p className={`text-sm mt-0.5 ${isGood ? "text-emerald-700" : isBad ? "text-red-700" : "text-blue-700"}`}>
          {STATUS_LABELS[status] ?? "Your application status has changed."}
        </p>
      </div>
      <button
        onClick={() => setVisible(false)}
        className="text-muted-foreground hover:text-foreground shrink-0 mt-0.5 text-lg leading-none"
      >
        ×
      </button>
    </div>
  );
}

function AppealStatus({ caseId }: { caseId: number }) {
  const { data: appeals } = useListCaseAppeals(caseId, {
    query: { queryKey: ["appeals", caseId], refetchInterval: 15000 },
  });

  if (!appeals || appeals.length === 0) return null;

  const latest = appeals[0];
  const isUpheld = latest.status === "upheld";
  const isDismissed = latest.status === "dismissed";

  return (
    <div
      className={`rounded-xl border p-5 space-y-3 ${
        isUpheld
          ? "bg-emerald-50 border-emerald-200"
          : isDismissed
          ? "bg-slate-50 border-slate-200"
          : "bg-amber-50 border-amber-200"
      }`}
    >
      <div className="flex items-center gap-2">
        <Gavel
          className={`h-4 w-4 shrink-0 ${
            isUpheld ? "text-emerald-600" : isDismissed ? "text-slate-500" : "text-amber-600"
          }`}
        />
        <p
          className={`text-sm font-semibold ${
            isUpheld ? "text-emerald-800" : isDismissed ? "text-slate-700" : "text-amber-800"
          }`}
        >
          {isUpheld
            ? "Appeal Upheld — Please Contact Us"
            : isDismissed
            ? "Appeal Reviewed"
            : "Appeal Under Review"}
        </p>
      </div>
      <p
        className={`text-sm ${
          isUpheld ? "text-emerald-700" : isDismissed ? "text-slate-600" : "text-amber-700"
        }`}
      >
        {isUpheld
          ? "Our officer has reviewed the appeal and found in your favour. Please visit your nearest Shothik branch to complete the process."
          : isDismissed
          ? "The appeal has been reviewed and the original decision has been upheld. You may contact us if you have additional documentation."
          : "A bank officer is reviewing the appeal for your application. This typically takes 1–3 business days."}
      </p>
      {latest.reviewNote && (
        <div className="rounded-lg bg-white/60 border border-white/80 px-3 py-2">
          <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-0.5">
            Officer Note
          </p>
          <p className="text-sm text-foreground">{latest.reviewNote}</p>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground font-mono">
        Submitted {format(new Date(latest.createdAt), "d MMM yyyy")}
        {latest.reviewedBy && ` · Reviewed by ${latest.reviewedBy}`}
      </p>
    </div>
  );
}

function CaseResult({ id }: { id: number }) {
  const { data, isLoading, error } = useGetCase(id, {
    query: { queryKey: ["case", id], refetchInterval: 10000 },
  });

  const prevStatusRef = useRef<string | null>(null);
  const [prevStatus, setPrevStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!data?.status) return;
    const storageKey = `case_status_${id}`;
    const stored = localStorage.getItem(storageKey);
    if (prevStatusRef.current === null) {
      setPrevStatus(stored);
    } else if (prevStatusRef.current !== data.status) {
      setPrevStatus(prevStatusRef.current);
    }
    prevStatusRef.current = data.status;
    localStorage.setItem(storageKey, data.status);
  }, [data?.status, id]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-muted-foreground">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <span className="text-sm">Looking up your application…</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="text-center py-12 space-y-2">
        <XCircle className="h-10 w-10 text-muted-foreground mx-auto" />
        <p className="font-medium">Application not found</p>
        <p className="text-sm text-muted-foreground">No application exists with reference #{id}. Please check the number and try again.</p>
      </div>
    );
  }

  const cfg = STATUS_CONFIG[data.status] ?? STATUS_CONFIG.pending;

  return (
    <div className="space-y-5">
      <StatusChangeBanner status={data.status} prevStatus={prevStatus} />
      <div className={`rounded-xl border p-5 ${cfg.bg} ${cfg.border}`}>
        <div className="flex items-start gap-3">
          {cfg.icon}
          <div className="flex-1 min-w-0">
            <p className={`font-bold text-base ${cfg.text}`}>{cfg.label}</p>
            <p className="text-sm text-muted-foreground mt-0.5">{cfg.desc}</p>
          </div>
        </div>
        <div className="mt-4">
          <div className="flex justify-between text-[10px] font-mono text-muted-foreground mb-1.5">
            <span>Submitted</span>
            <span>Processing</span>
            <span>Review</span>
            <span>Decision</span>
          </div>
          <div className="h-1.5 bg-white/60 rounded-full overflow-hidden border border-white/40">
            <div
              className={`h-full ${cfg.bar} transition-all duration-700 rounded-full`}
              style={{ width: `${cfg.progress}%` }}
            />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border p-5 space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Application Details</p>
        {[
          { label: "Reference", value: `#${data.id}`, mono: true },
          { label: "Applicant", value: data.applicantName },
          { label: "NID Number", value: data.nidNumber, mono: true },
          { label: "Loan Amount", value: `৳${data.loanAmount.toLocaleString()}` },
          { label: "Submitted", value: format(new Date(data.createdAt), "d MMM yyyy, h:mm a") },
          { label: "Last Updated", value: format(new Date(data.updatedAt), "d MMM yyyy, h:mm a") },
        ].map(({ label, value, mono }) => (
          <div key={label} className="flex justify-between items-center text-sm gap-4">
            <span className="text-muted-foreground shrink-0">{label}</span>
            <span className={`font-medium text-right ${mono ? "font-mono text-xs" : ""}`}>{value}</span>
          </div>
        ))}
      </div>

      {data.trustScore > 0 && (
        <div className="bg-white rounded-xl border p-5">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Verification Score</p>
          <div className="flex items-center gap-3">
            <span
              className={`text-3xl font-bold tabular-nums ${
                data.trustScore >= 80 ? "text-emerald-600" : data.trustScore >= 50 ? "text-amber-600" : "text-red-600"
              }`}
            >
              {data.trustScore}
            </span>
            <div className="flex-1">
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    data.trustScore >= 80 ? "bg-emerald-500" : data.trustScore >= 50 ? "bg-amber-500" : "bg-red-500"
                  }`}
                  style={{ width: `${data.trustScore}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {data.trustScore >= 80 ? "Strong verification score" : data.trustScore >= 50 ? "Moderate score — may require review" : "Low score — additional review required"}
              </p>
            </div>
          </div>
        </div>
      )}

      {data.agentNotes?.length > 0 && (
        <div className="bg-white rounded-xl border p-5">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Verification Notes</p>
          <ul className="space-y-2">
            {data.agentNotes.map((note, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span
                  className={`mt-0.5 h-2 w-2 rounded-full shrink-0 ${
                    note.severity === "error" ? "bg-red-500" : note.severity === "warning" ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                />
                <span className="text-muted-foreground">{note.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.status === "rejected" && <AppealStatus caseId={data.id} />}

      <p className="text-xs text-center text-muted-foreground">
        Auto-refreshing every 10 seconds · <Link href="/apply" className="underline underline-offset-2 hover:text-foreground">Start a new application</Link>
      </p>
    </div>
  );
}

function BiometricCheckButton({
  onResolved,
  inputValue,
}: {
  onResolved: (caseId: number) => void;
  inputValue?: string;
}) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearHint() {
    setHint("");
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }

  function showHint(msg: string) {
    clearHint();
    setHint(msg);
    hintTimerRef.current = setTimeout(() => {
      setHint("");
      hintTimerRef.current = null;
    }, 5000);
  }

  useEffect(() => {
    if (inputValue) clearHint();
  }, [inputValue]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  async function handleBiometric() {
    setState("loading");
    setError("");
    clearHint();
    try {
      const options = await apiFetch("/auth/passkey/authentication-options", {
        credentialType: "customer",
      });
      const authResponse = await startAuthentication({ optionsJSON: options });
      const result = await apiFetch("/auth/passkey/verify-authentication", {
        response: authResponse,
        _authNonce: options._authNonce,
      });
      if (result.verified && result.caseId) {
        onResolved(result.caseId);
      } else {
        setError("Could not find your application. Use your reference number below.");
        setState("error");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      const name = err instanceof Error ? (err as { name?: string }).name ?? "" : "";
      const isNotAllowed =
        name === "NotAllowedError" ||
        msg.includes("cancelled") ||
        msg.includes("abort") ||
        msg.toLowerCase().includes("not allowed");
      if (isNotAllowed) {
        setState("idle");
        showHint("No saved passkey found — enter your reference number below");
      } else if (msg.includes("not found") || msg.includes("404")) {
        setError("No passkey found. Please enter your reference number below.");
        setState("error");
      } else {
        setError("Biometric check failed. Please use your reference number.");
        setState("error");
      }
    }
  }

  return (
    <div className="space-y-2">
      <button
        onClick={handleBiometric}
        disabled={state === "loading"}
        className="w-full flex items-center justify-center gap-2 border border-primary/30 bg-primary/5 hover:bg-primary/10 disabled:opacity-60 text-primary font-medium py-2.5 rounded-lg transition-colors text-sm"
      >
        {state === "loading" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Fingerprint className="h-4 w-4" />
        )}
        {state === "loading" ? "Checking…" : "Check with fingerprint / face"}
      </button>
      {hint && (
        <p className="text-xs text-muted-foreground text-center" data-testid="passkey-hint">{hint}</p>
      )}
      {error && (
        <p className="text-xs text-amber-700 text-center">{error}</p>
      )}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <div className="flex-1 h-px bg-border" />
        <span>or enter reference number</span>
        <div className="flex-1 h-px bg-border" />
      </div>
    </div>
  );
}

export default function Status() {
  const params = useParams<{ id?: string }>();
  const [, navigate] = useLocation();
  const [inputId, setInputId] = useState(params?.id ?? "");
  const [caseId, setCaseId] = useState<number | null>(params?.id ? Number(params.id) : null);

  useEffect(() => {
    if (params?.id) {
      const n = Number(params.id);
      if (!isNaN(n)) { setCaseId(n); setInputId(String(n)); }
    }
  }, [params?.id]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(inputId.replace(/[^0-9]/g, ""));
    if (n > 0) setCaseId(n);
  }

  function handleBiometricResolved(resolvedCaseId: number) {
    navigate(`/status/${resolvedCaseId}`);
  }

  return (
    <div className="min-h-screen bg-muted/30 flex flex-col">
      <header className="border-b bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center gap-3">
          <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <span className="font-semibold">Track Application</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center py-10 px-4">
        <div className="w-full max-w-lg space-y-5">
          <div className="bg-white rounded-2xl border shadow-sm p-6">
            <h2 className="font-bold text-lg mb-1">Check Application Status</h2>
            <p className="text-sm text-muted-foreground mb-4">Use your saved passkey or enter your reference number.</p>

            <div className="space-y-4">
              <BiometricCheckButton onResolved={handleBiometricResolved} inputValue={inputId} />

              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-mono text-sm">#</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Reference number"
                    value={inputId}
                    onChange={(e) => setInputId(e.target.value)}
                    className="w-full border border-input rounded-lg pl-7 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="flex items-center gap-2 bg-primary text-white font-semibold px-4 py-2.5 rounded-lg hover:bg-primary/90 transition-colors text-sm shrink-0"
                >
                  <Search className="h-4 w-4" />
                  Track
                </button>
              </form>

              {!caseId && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <ChevronRight className="h-3 w-3" />
                  Don't have a reference number?{" "}
                  <Link href="/apply" className="text-primary underline underline-offset-2 hover:opacity-80">
                    Apply here
                  </Link>
                </p>
              )}
            </div>
          </div>

          {caseId && (
            <div className="bg-white rounded-2xl border shadow-sm p-6">
              <CaseResult id={caseId} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
