import { api } from "../../api";

/** Duty of Care (Vigilens) types and calls. Everything goes through /api/duty-of-care on the Lens backend. */

export type DutyStatus = "sos" | "help" | "missed" | "overdue" | "ok" | "awaiting" | "not_enrolled" | "inactive";
export interface DutyStaff {
  id: number; name: string; role: string; phone: string; satImei: string; base: string; kit: string; interval: number; active: boolean;
  enrolled: boolean; enrollCode: string | null; status: DutyStatus; lastStatus: string | null; lastSentAt: number | null; lastContactAt: number | null;
  lat: number | null; lon: number | null; channel: string | null; sosAckedAt: number | null;
}
export interface DutyOrg { id: number; name: string; duty_phones: string; board_sms?: number; lens_client_id?: string | null }
export interface DutyEvent { id: number; kind: string; detail: string; created_at: number; staff_id: number | null }
export interface TrailPoint { lat: number; lon: number; at: number; type: string }
export interface MapReport {
  id: number; occurred_at: number; lat: number; lon: number; tactic_code: string; killed: number | null; injured: number | null; kidnapped: number | null;
  details: string; reporter: string; coded: { tactic: string; operation: string; sector: string; sectorCode: string } | null;
}
export interface EscLevel { level: number; afterMin: number; title: string; who: string; phones: string; actions: string; forHelp: boolean }
export interface AlarmView { kind: string; startedAt: number; level: number; title: string; ackedAt: number | null; next: { level: number; title: string; at: number } | null }
export interface DutyOverview {
  serverTime: number; org: DutyOrg; staff: DutyStaff[]; events: DutyEvent[];
  /** Positions sent in the last 12 hours by people in SOS or asking for help, oldest first. */
  trails?: Record<string, TrailPoint[]>;
  /** Field incident reports of the last 48 hours with a position. */
  reports?: MapReport[];
  rollcall: { id: number; startedAt: number; replied: number[]; total: number } | null;
  /** The SOS escalation matrix and where each open alarm stands on it, keyed by staff id. */
  escalation?: { matrix: EscLevel[]; alarms: Record<string, AlarmView> };
  config: { smsNumber: string; ingestEmail: string; smsLive: boolean; satLive: boolean };
}
export interface DutyIncident {
  id: number; occurred_at: number; received_at: number; lat: number | null; lon: number | null; tactic_code: string; actor: string;
  killed: number | null; injured: number | null; kidnapped: number | null; details: string; channels: string; reporter: string; base: string;
  coded: { tactic: string; operation: string; sector: string; sectorCode: string } | null;
  /** Photos, videos and voice notes the reporter attached. */
  media?: { id: number; kind: "photo" | "video" | "audio"; mime: string; name: string; size: number; createdAt: number }[];
}
export interface Exposure {
  escalation: { id: string; country: string; place: string | null; lat: number; lon: number; level: string; headline: string | null; lastEventDate: string | null };
  staff: { id: number; name: string; base: string; status: DutyStatus; km: number; lastSentAt: number | null }[];
}

export const STATUS_LABEL: Record<DutyStatus, string> = {
  sos: "SOS", help: "Needs help", missed: "Missed check-in", overdue: "Overdue", ok: "Safe", awaiting: "Awaiting first check-in", not_enrolled: "Not enrolled", inactive: "Inactive",
};
export const STATUS_COLOR: Record<DutyStatus, string> = {
  sos: "#d1352b", help: "#c2410c", missed: "#8a1c7c", overdue: "#b3690b", ok: "#17924f", awaiting: "#5b6577", not_enrolled: "#8892a3", inactive: "#c5ccd2",
};
export const RANK: DutyStatus[] = ["sos", "help", "missed", "overdue", "awaiting", "ok", "not_enrolled", "inactive"];
export const CHANNEL_NAME: Record<string, string> = { internet: "Internet", sms: "SMS", sat: "Satellite", mesh: "Mesh", email: "Sat messenger", "sms-plain": "SMS keyword", voice: "Voice relay", p2p: "Phone mesh" };

export const duty = <T,>(path: string, body?: unknown, method?: string) =>
  api.dutyOfCare<T>(path, body === undefined ? (method ? { method } : undefined) : { method: method || "POST", body: JSON.stringify(body) });

export function hhmm(ms: number | null | undefined): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
}
export function ago(ms: number | null | undefined, nowMs = Date.now()): string {
  if (!ms) return "never";
  const m = Math.round((nowMs - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ${m % 60} min ago` : `${Math.floor(h / 24)} days ago`;
}
export function dayTime(ms: number): string {
  return new Date(ms).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
