import { useState } from "react";
import { ShieldCheck, Fingerprint, Loader2, UserPlus, LogIn, ChevronDown, ChevronUp } from "lucide-react";
import { startRegistration, startAuthentication } from "@simplewebauthn/browser";
import { OFFICERS, type OfficerName } from "@/lib/officers";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

async function apiFetch(path: string, body: unknown) {
  const res = await fetch(`${BASE}/api${path}`, {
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

interface LoginPageProps {
  onLogin: (officerName: string, sessionToken: string) => void;
}

export default function LoginPage({ onLogin }: LoginPageProps) {
  const [showRegister, setShowRegister] = useState(false);
  const [selectedOfficer, setSelectedOfficer] = useState<OfficerName | "">("");
  const [enrollmentSecret, setEnrollmentSecret] = useState("");
  const [authState, setAuthState] = useState<"idle" | "loading" | "error">("idle");
  const [regState, setRegState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [authError, setAuthError] = useState("");
  const [regError, setRegError] = useState("");
  const [regSuccess, setRegSuccess] = useState("");

  async function handleSignIn() {
    setAuthState("loading");
    setAuthError("");
    try {
      const options = await apiFetch("/auth/passkey/authentication-options", {
        credentialType: "officer",
      });
      const authResponse = await startAuthentication({ optionsJSON: options });
      const result = await apiFetch("/auth/passkey/verify-authentication", {
        response: authResponse,
        _authNonce: options._authNonce,
      });
      if (result.verified && result.officerName && result.sessionToken) {
        onLogin(result.officerName, result.sessionToken);
      } else {
        setAuthError("Authentication failed. Please try again.");
        setAuthState("error");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Authentication failed";
      if (msg.includes("cancelled") || msg.includes("abort") || msg.includes("NotAllowed")) {
        setAuthError("Authentication was cancelled.");
      } else if (msg.includes("not found") || msg.includes("404")) {
        setAuthError("No passkey found for this device. Please register one below.");
        setShowRegister(true);
      } else {
        setAuthError(msg);
      }
      setAuthState("error");
    }
  }

  async function handleRegister() {
    if (!selectedOfficer) {
      setRegError("Please select your officer name.");
      return;
    }
    setRegState("loading");
    setRegError("");
    setRegSuccess("");
    try {
      const options = await apiFetch("/auth/passkey/registration-options", {
        credentialType: "officer",
        officerName: selectedOfficer,
        enrollmentSecret,
      });
      const regResponse = await startRegistration({ optionsJSON: options });
      const result = await apiFetch("/auth/passkey/verify-registration", {
        response: regResponse,
        credentialType: "officer",
        officerName: selectedOfficer,
        enrollmentSecret,
      });
      if (result.verified) {
        setRegState("success");
        setRegSuccess(`Passkey registered for ${selectedOfficer}. You can now sign in.`);
      } else {
        setRegError("Registration failed. Please try again.");
        setRegState("error");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Registration failed";
      if (msg.includes("cancelled") || msg.includes("abort") || msg.includes("NotAllowed")) {
        setRegError("Registration was cancelled.");
      } else {
        setRegError(msg);
      }
      setRegState("error");
    }
  }

  return (
    <div className="min-h-screen bg-[#0d1117] flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-primary/10 border border-primary/20 mb-2">
            <ShieldCheck className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-white">Shothik</h1>
          <p className="text-sm text-gray-400">Verification Command Centre</p>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="text-center space-y-1">
            <p className="text-sm font-medium text-gray-200">Officer Sign In</p>
            <p className="text-xs text-gray-500">Use your registered passkey to authenticate</p>
          </div>

          <button
            onClick={handleSignIn}
            disabled={authState === "loading"}
            className="w-full flex items-center justify-center gap-3 bg-primary hover:bg-primary/90 disabled:opacity-60 text-white font-semibold py-3 rounded-xl transition-all text-sm"
          >
            {authState === "loading" ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Fingerprint className="h-5 w-5" />
            )}
            {authState === "loading" ? "Authenticating…" : "Sign in with Passkey"}
          </button>

          {authError && (
            <p className="text-xs text-red-400 text-center bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
              {authError}
            </p>
          )}
        </div>

        <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
          <button
            onClick={() => setShowRegister((v) => !v)}
            className="w-full flex items-center justify-between px-5 py-4 text-sm text-gray-400 hover:text-gray-200 transition-colors"
          >
            <span className="flex items-center gap-2">
              <UserPlus className="h-4 w-4" />
              First time? Register a passkey
            </span>
            {showRegister ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showRegister && (
            <div className="px-5 pb-5 space-y-3 border-t border-white/10 pt-4">
              <p className="text-xs text-gray-500">
                Select your name, then tap Register. Your device will ask for a fingerprint or face scan — that becomes your login.
              </p>
              <select
                value={selectedOfficer}
                onChange={(e) => setSelectedOfficer(e.target.value as OfficerName)}
                className="w-full bg-white/5 border border-white/20 text-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-primary/60 transition-colors"
              >
                <option value="" className="bg-gray-900">Select your name…</option>
                {OFFICERS.map((o) => (
                  <option key={o.name} value={o.name} className="bg-gray-900">
                    {o.name} — {o.role}
                  </option>
                ))}
              </select>

              <input
                type="password"
                placeholder="Enrollment secret (from administrator)"
                value={enrollmentSecret}
                onChange={(e) => setEnrollmentSecret(e.target.value)}
                className="w-full bg-white/5 border border-white/20 text-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-primary/60 transition-colors placeholder:text-gray-600"
              />

              <button
                onClick={handleRegister}
                disabled={regState === "loading" || !selectedOfficer}
                className="w-full flex items-center justify-center gap-2 bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white font-medium py-2.5 rounded-lg transition-colors text-sm border border-white/10"
              >
                {regState === "loading" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                {regState === "loading" ? "Registering…" : "Register Passkey"}
              </button>

              {regError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                  {regError}
                </p>
              )}
              {regSuccess && (
                <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                  {regSuccess}
                </p>
              )}
            </div>
          )}
        </div>

        <p className="text-xs text-center text-gray-600">
          Shothik AI Verification · Bank Officer Portal
        </p>
      </div>
    </div>
  );
}
