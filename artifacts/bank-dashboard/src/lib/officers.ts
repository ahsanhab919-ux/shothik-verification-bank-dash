export const OFFICERS = [
  { name: "Md. Karim Ahmed", role: "Senior Officer", initials: "KA" },
  { name: "Fatima Begum", role: "Verification Lead", initials: "FB" },
  { name: "Tariq Hossain", role: "Field Officer", initials: "TH" },
  { name: "Nusrat Islam", role: "Junior Officer", initials: "NI" },
  { name: "Shafiq Rahman", role: "Senior Analyst", initials: "SR" },
] as const;

export type OfficerName = (typeof OFFICERS)[number]["name"];

export function getOfficer(name: string | null | undefined) {
  return OFFICERS.find((o) => o.name === name) ?? null;
}

// Deterministic color per officer index
const COLORS = [
  "bg-violet-500/20 text-violet-400 border-violet-500/30",
  "bg-sky-500/20 text-sky-400 border-sky-500/30",
  "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  "bg-amber-500/20 text-amber-400 border-amber-500/30",
  "bg-rose-500/20 text-rose-400 border-rose-500/30",
];

export function officerColor(name: string) {
  const idx = OFFICERS.findIndex((o) => o.name === name);
  return COLORS[idx >= 0 ? idx : 0];
}
