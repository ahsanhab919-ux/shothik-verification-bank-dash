import { useState, useEffect } from "react";
import { OFFICERS, type OfficerName } from "@/lib/officers";

const STORAGE_KEY = "shothik_active_officer";

export function useActiveOfficer() {
  const [activeOfficer, setActiveOfficerState] = useState<OfficerName | null>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return (OFFICERS.find((o) => o.name === stored)?.name ?? null) as OfficerName | null;
  });

  useEffect(() => {
    if (activeOfficer) {
      localStorage.setItem(STORAGE_KEY, activeOfficer);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [activeOfficer]);

  function setActiveOfficer(name: OfficerName | null) {
    setActiveOfficerState(name);
  }

  return { activeOfficer, setActiveOfficer };
}
