/**
 * The incident taxonomy's categories as the map shows them: code, label and marker colour. Kept in step with the
 * backend's lib/incidentTaxonomy.ts, which codes every incident.
 */
export const TAXONOMY: Record<string, { label: string; color: string }> = {
  CON: { label: "Non-State Armed Group (NSAG)", color: "#dc2626" },
  // "TER" (Terrorism) was folded into CON in December 2026; older incidents may still carry it.
  TER: { label: "Non-State Armed Group (NSAG)", color: "#dc2626" },
  CRI: { label: "Criminal", color: "#2563eb" },
  SEC: { label: "State Security Forces", color: "#166534" },
  PRO: { label: "Protest & unrest", color: "#f59e0b" },
  COM: { label: "Communal violence", color: "#eab308" },
  POL: { label: "Political violence", color: "#c026d3" },
  DIS: { label: "Natural disaster", color: "#0ea5e9" },
  ACC: { label: "Accident", color: "#b45309" },
  HEA: { label: "Health emergency", color: "#10b981" },
  MAR: { label: "Maritime", color: "#1e3a8a" },
  BOR: { label: "Border", color: "#0f766e" },
  KID: { label: "Kidnapping", color: "#7c3aed" },
  HUM: { label: "Humanitarian", color: "#38bdf8" },
  INF: { label: "Infrastructure & cyber", color: "#f97316" },
};
export const PRIORITY_LABEL: Record<string, string> = { P1: "Critical", P2: "High", P3: "Moderate", P4: "Low / monitoring" };
export const taxonomyLabel = (code: string | null | undefined) => (code && TAXONOMY[code]?.label) || null;
export const taxonomyColor = (code: string | null | undefined, fallback: string) => (code && TAXONOMY[code]?.color) || fallback;
