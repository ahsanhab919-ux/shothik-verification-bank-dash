import { useState, useEffect } from "react";
import { OFFICERS, type OfficerName } from "@/lib/officers";

const SESSION_KEY = "shothik_session_token";
const BASE = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "");

export function useActiveOfficer(): OfficerName | null {
  const [officer, setOfficer] = useState<OfficerName | null>(null);

  useEffect(() => {
    const token = localStorage.getItem(SESSION_KEY);
    if (!token) return;
    fetch(`${BASE}/api/sessions/${token}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((session: unknown) => {
        const name = (session as { stepData?: { officerName?: string } } | null)
          ?.stepData?.officerName;
        const match = OFFICERS.find((o) => o.name === name);
        setOfficer(match ? (match.name as OfficerName) : null);
      })
      .catch(() => setOfficer(null));
  }, []);

  return officer;
}
