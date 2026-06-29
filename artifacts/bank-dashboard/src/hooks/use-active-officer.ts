import { OFFICERS, type OfficerName } from "@/lib/officers";

const STORAGE_KEY = "shothik_active_officer";

export function useActiveOfficer(): OfficerName | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  return (OFFICERS.find((o) => o.name === stored)?.name ?? null) as OfficerName | null;
}
