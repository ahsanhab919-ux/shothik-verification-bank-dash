import { useState } from "react";
import { Fingerprint, Loader2, X, CheckCircle2 } from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

async function apiFetch(path: string, body: unknown) {
  const res = await fetch(`${BASE}/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

interface PasskeyPromptProps {
  caseId: number;
  onDone: () => void;
}

export function PasskeyPrompt({ caseId, onDone }: PasskeyPromptProps) {
  const [state, setState] = useState<"idle" | "loading" | "success" | "error" | "skipped">("idle");
  const [error, setError] = useState("");

  async function handleSave() {
    setState("loading");
    setError("");
    try {
      const options = await apiFetch("/auth/passkey/registration-options", {
        credentialType: "customer",
        caseId,
      });
      const regResponse = await startRegistration({ optionsJSON: options });
      const result = await apiFetch("/auth/passkey/verify-registration", {
        response: regResponse,
        credentialType: "customer",
        caseId,
      });
      if (result.verified) {
        setState("success");
        setTimeout(onDone, 1800);
      } else {
        setState("error");
        setError("Registration failed. Use your reference number instead.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("cancelled") || msg.includes("abort") || msg.includes("NotAllowed")) {
        setState("skipped");
        setTimeout(onDone, 800);
      } else {
        setState("error");
        setError("Could not save passkey. Use your reference number to check status.");
      }
    }
  }

  if (state === "success") {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3">
        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
        <p className="text-sm text-emerald-800 font-medium">Passkey saved! You can check status with your fingerprint.</p>
      </div>
    );
  }

  if (state === "skipped") {
    return null;
  }

  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Fingerprint className="h-5 w-5 text-primary shrink-0" />
          <p className="text-sm font-semibold text-foreground">Save a passkey to track easily</p>
        </div>
        <button
          onClick={() => { setState("skipped"); onDone(); }}
          className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Instead of remembering your reference number, tap your fingerprint or face to check your application status next time.
      </p>
      {error && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">{error}</p>
      )}
      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={state === "loading"}
          className="flex-1 flex items-center justify-center gap-2 bg-primary text-white text-sm font-medium py-2 rounded-lg hover:bg-primary/90 disabled:opacity-60 transition-colors"
        >
          {state === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" />}
          {state === "loading" ? "Saving…" : "Save passkey"}
        </button>
        <button
          onClick={() => { setState("skipped"); onDone(); }}
          className="px-3 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          Skip
        </button>
      </div>
    </div>
  );
}
