import { api } from "../api";

/** The Afrilens incident codebook as the server serves it (backend/src/lib/incidentCodebook.ts). Loaded once per page. */
export interface CodebookTactic { code: string; name: string; definition: string; keywords: string[] }
export interface CodebookOperation { code: string; sector: string; name: string; definition: string; tactics: CodebookTactic[] }
export interface CodebookActor { code: string; sector: string; category: string; name: string; aliases: string[]; region: string; theatre: string; status: string; usFto: string | null; ukProscribed: boolean }
export interface Codebook {
  version: string;
  sectors: { code: string; name: string; definition: string }[];
  operations: CodebookOperation[];
  actors: CodebookActor[];
  targets: { code: string; category: string; name: string }[];
  fieldValues: { field: string; value: string; label: string; definition: string }[];
}

let cached: Promise<Codebook> | null = null;
export function loadCodebook(): Promise<Codebook> {
  if (!cached) cached = (api.getIncidentCodebook() as Promise<unknown> as Promise<Codebook>).catch((e) => { cached = null; throw e; });
  return cached;
}

export function findTactic(cb: Codebook, code: string | null | undefined): { op: CodebookOperation; tactic: CodebookTactic } | null {
  if (!code) return null;
  for (const op of cb.operations) for (const t of op.tactics) if (t.code === code) return { op, tactic: t };
  return null;
}
export const fieldOptions = (cb: Codebook, field: string) => cb.fieldValues.filter((f) => f.field === field);
