import { Hono, type Context } from "hono";
import { clearProfile, getStoredProfile, saveProfile } from "../lib/clientEscalation";
import { DEFAULT_PROFILE, MASTER_CODES, SOUNDS, profileSchema } from "../lib/escalationProfile";
import { z } from "zod";
import { all, first, run, nowIso } from "../db";
import { newId } from "../ids";
import { hashPassword } from "../auth";
import { rowToUser } from "../mappers";
import { requireAuth, type AuthedVariables } from "../middleware";
import { passwordSchema } from "../lib/passwordPolicy";
import { splitList } from "../lib/alertPolicy";
import { audit, clientIp } from "../lib/audit";
import { forgetGate } from "../middleware";
import { usageFor, DEFAULT_MONTHLY_LIMITS, DEFAULT_STOCK_LIMITS, QUOTA_LABELS } from "../lib/quota";
import type { Env } from "../bindings";

export const clientsRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
clientsRouter.use("*", requireAuth);

type ClientsContext = Context<{ Bindings: Env; Variables: AuthedVariables }>;

/** True if the caller can manage accounts under `clientId` — either the
 *  platform admin, or a login that belongs to that same client and has been
 *  marked as able to manage its own client's other logins. Looked up fresh
 *  from the database on every call rather than trusted from the session
 *  token (which is long-lived and stateless — see auth.ts), so revoking
 *  someone's client-admin rights takes effect on their very next request
 *  instead of staying valid for up to the token's full 30-day lifetime. */
async function canManageClient(c: ClientsContext, clientId: string): Promise<boolean> {
  if (c.get("role") === "admin") return true;
  const caller = await first<{ client_id: string | null; is_client_admin: number }>(
    c.env.DB,
    `SELECT client_id, is_client_admin FROM users WHERE id = ?`,
    [c.get("userId")]
  );
  return !!caller && caller.client_id === clientId && !!caller.is_client_admin;
}

function requireAdmin(c: ClientsContext): boolean {
  return c.get("role") === "admin";
}

/** Platform-admin only: list every client org with its current account count. */
/** A client as the admin screens see it. One shape for the list, the detail and the edit reply. */
export function clientJson(row: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const text = (v: unknown) => (v != null ? String(v) : "");
  const on = (v: unknown, dflt: boolean) => (v == null ? dflt : Number(v) !== 0);
  return {
    id: String(row.id),
    name: String(row.name),
    max_accounts: Number(row.max_accounts),
    can_view_all_incidents: !!row.can_view_all_incidents,
    can_share_publicly: !!row.can_share_publicly,
    can_screen_people: !!row.can_screen_people,
    can_view_spotlight: !!row.can_view_spotlight,
    can_live_osint: on(row.can_live_osint, true),
    can_trends: on(row.can_trends, true),
    can_afrintel: on(row.can_afrintel, true),
    no_x_data: on(row.no_x_data, false),
    paused: !!row.paused,
    paused_at: row.paused_at != null ? String(row.paused_at) : null,
    pause_reason: text(row.pause_reason),
    contact_name: text(row.contact_name),
    contact_email: text(row.contact_email),
    contact_phone: text(row.contact_phone),
    notes: text(row.notes),
    alert_email_domains: text(row.alert_email_domains),
    alert_signal_numbers: text(row.alert_signal_numbers),
    created_at: row.created_at != null ? String(row.created_at) : undefined,
    ...extra,
  };
}

clientsRouter.get("/", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clients = await all<Record<string, unknown>>(c.env.DB, `SELECT * FROM clients ORDER BY created_at DESC`);
  const counts = await all<{ client_id: string; count: number }>(
    c.env.DB,
    `SELECT client_id, COUNT(*) AS count FROM users WHERE client_id IS NOT NULL GROUP BY client_id`
  );
  const countByClient = new Map(counts.map((r) => [r.client_id, r.count]));
  return c.json(
    clients.map((row) => clientJson(row, { account_count: countByClient.get(String(row.id)) ?? 0 }))
  );
});

const createClientSchema = z.object({
  name: z.string().min(1).max(100_000),
  max_accounts: z.number().int().min(1).max(50).default(3),
  username: z.string().min(3).max(64),
  password: passwordSchema,
  display_name: z.string().max(100_000).optional(),
  /** Set when the account is created to answer an access request: that request is then marked approved. */
  access_request_id: z.string().max(64).optional(),
});

/** Platform-admin only: create a client org plus its first login in one step. */
clientsRouter.post("/", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const body = await c.req.json().catch(() => null);
  const parsed = createClientSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const requestId = parsed.data.access_request_id;
  if (requestId) {
    const request = await first<{ status: string }>(c.env.DB, `SELECT status FROM access_requests WHERE id = ?`, [requestId]);
    if (!request) return c.json({ error: "Access request not found" }, 404);
    if (request.status !== "pending") return c.json({ error: "This access request has already been decided" }, 409);
  }

  const existingUsername = await first<{ id: string }>(c.env.DB, `SELECT id FROM users WHERE username = ?`, [parsed.data.username]);
  if (existingUsername) return c.json({ error: "Username already taken" }, 409);

  const clientId = newId();
  const now = nowIso();
  await run(c.env.DB, `INSERT INTO clients (id, name, max_accounts, created_by, created_at) VALUES (?,?,?,?,?)`, [
    clientId,
    parsed.data.name,
    parsed.data.max_accounts,
    c.get("userId"),
    now,
  ]);

  const userId = newId();
  const passwordHash = await hashPassword(parsed.data.password);
  // The first login under a fresh client org is automatically its own
  // client-admin — someone has to be able to invite teammates, and handing
  // over a brand-new account that can't manage its own team without
  // immediately looping back to the platform admin would be an odd first
  // experience for exactly the capability this feature exists to provide.
  await run(
    c.env.DB,
    `INSERT INTO users (id, username, password_hash, display_name, role, client_id, is_client_admin, created_at) VALUES (?,?,?,?,'client',?,1,?)`,
    [userId, parsed.data.username, passwordHash, parsed.data.display_name ?? null, clientId, now]
  );

  if (requestId) {
    // Only now, with the account made, does the request count as approved.
    await run(c.env.DB, `UPDATE access_requests SET status = 'approved', reviewed_at = ? WHERE id = ? AND status = 'pending'`, [now, requestId]);
  }
  await audit(c.env, {
    userId: c.get("userId"),
    action: "client.created",
    detail: `${clientId} ${parsed.data.username}${requestId ? ` from access request ${requestId}` : ""}`,
    ip: clientIp(c.req),
  });

  const userRow = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM users WHERE id = ?`, [userId]);
  return c.json(
    {
      id: clientId,
      name: parsed.data.name,
      max_accounts: parsed.data.max_accounts,
      account_count: 1,
      created_at: now,
      first_account: rowToUser(userRow!),
    },
    201
  );
});

const updateClientSchema = z.object({
  name: z.string().min(1).max(100_000).optional(),
  max_accounts: z.number().int().min(1).max(50).optional(),
  can_view_all_incidents: z.boolean().optional(),
  can_share_publicly: z.boolean().optional(),
  can_screen_people: z.boolean().optional(),
  can_view_spotlight: z.boolean().optional(),
  can_live_osint: z.boolean().optional(),
  can_trends: z.boolean().optional(),
  can_afrintel: z.boolean().optional(),
  no_x_data: z.boolean().optional(),
  contact_name: z.string().max(100_000).optional(),
  contact_email: z.string().max(200).optional(),
  contact_phone: z.string().max(60).optional(),
  notes: z.string().max(100_000).optional(),
  /** Space/comma separated: the email domains this client's alerts may go to. */
  alert_email_domains: z.string().max(500).optional(),
  /** Space/comma separated: Signal numbers approved for this client's alerts. */
  alert_signal_numbers: z.string().max(500).optional(),
});

/** Platform-admin only: rename a client, change its account limit, or
 *  toggle whether its accounts can see the full shared incidents pool
 *  (not just what they've personally uploaded) — read-only visibility, see
 *  effectiveReadScope in incidents.ts for exactly what this does and
 *  doesn't grant. Lowering max_accounts below the current account count is
 *  allowed — it just blocks *new* accounts until some are removed, rather
 *  than force-deleting existing ones as a side effect of a limit change. */
clientsRouter.patch("/:id", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const id = c.req.param("id");
  const existing = await first<{ id: string }>(c.env.DB, `SELECT id FROM clients WHERE id = ?`, [id]);
  if (!existing) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = updateClientSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const updates: string[] = [];
  const params: unknown[] = [];
  if (parsed.data.name !== undefined) {
    updates.push("name = ?");
    params.push(parsed.data.name);
  }
  if (parsed.data.max_accounts !== undefined) {
    updates.push("max_accounts = ?");
    params.push(parsed.data.max_accounts);
  }
  if (parsed.data.can_view_all_incidents !== undefined) {
    updates.push("can_view_all_incidents = ?");
    params.push(parsed.data.can_view_all_incidents ? 1 : 0);
  }
  if (parsed.data.can_share_publicly !== undefined) {
    updates.push("can_share_publicly = ?");
    params.push(parsed.data.can_share_publicly ? 1 : 0);
  }
  if (parsed.data.can_screen_people !== undefined) {
    updates.push("can_screen_people = ?");
    params.push(parsed.data.can_screen_people ? 1 : 0);
  }
  if (parsed.data.can_view_spotlight !== undefined) {
    updates.push("can_view_spotlight = ?");
    params.push(parsed.data.can_view_spotlight ? 1 : 0);
  }
  for (const key of ["can_live_osint", "can_trends", "can_afrintel", "no_x_data"] as const) {
    if (parsed.data[key] !== undefined) {
      updates.push(`${key} = ?`);
      params.push(parsed.data[key] ? 1 : 0);
    }
  }
  for (const key of ["contact_name", "contact_email", "contact_phone", "notes"] as const) {
    if (parsed.data[key] !== undefined) {
      updates.push(`${key} = ?`);
      params.push(parsed.data[key]!.trim() || null);
    }
  }
  if (parsed.data.alert_email_domains !== undefined) {
    updates.push("alert_email_domains = ?");
    params.push(splitList(parsed.data.alert_email_domains).join(", ") || null);
  }
  if (parsed.data.alert_signal_numbers !== undefined) {
    updates.push("alert_signal_numbers = ?");
    params.push(splitList(parsed.data.alert_signal_numbers).join(", ") || null);
  }
  if (updates.length === 0) return c.json({ error: "Nothing to update" }, 400);
  params.push(id);
  await run(c.env.DB, `UPDATE clients SET ${updates.join(", ")} WHERE id = ?`, params);

  // Section access is checked on every request: drop the remembered account states so it applies now.
  forgetGate();
  await audit(c.env, { userId: c.get("userId"), action: "client.updated", detail: `${id}: ${JSON.stringify(parsed.data)}`, ip: clientIp(c.req) });
  const row = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM clients WHERE id = ?`, [id]);
  return c.json(clientJson(row!, { logo_data: row!.logo_data != null ? String(row!.logo_data) : null }));
});

const pauseSchema = z.object({ paused: z.boolean(), reason: z.string().max(500).optional() });

/** Platform-admin only: pause a client (all of its logins stop working at once, nothing is deleted) or resume it. */
clientsRouter.post("/:id/pause", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const id = c.req.param("id");
  const parsed = pauseSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const existing = await first<{ id: string }>(c.env.DB, `SELECT id FROM clients WHERE id = ?`, [id]);
  if (!existing) return c.json({ error: "Not found" }, 404);
  if (parsed.data.paused) {
    await run(c.env.DB, `UPDATE clients SET paused = 1, paused_at = ?, pause_reason = ? WHERE id = ?`, [nowIso(), parsed.data.reason?.trim() || null, id]);
  } else {
    await run(c.env.DB, `UPDATE clients SET paused = 0, paused_at = NULL, pause_reason = NULL WHERE id = ?`, [id]);
  }
  forgetGate();
  await audit(c.env, { userId: c.get("userId"), action: parsed.data.paused ? "client.paused" : "client.resumed", detail: `${id}${parsed.data.reason ? `: ${parsed.data.reason}` : ""}`, ip: clientIp(c.req) });
  const row = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM clients WHERE id = ?`, [id]);
  return c.json(clientJson(row!, { logo_data: row!.logo_data != null ? String(row!.logo_data) : null }));
});

/** Platform-admin only: delete a client org — removes its logins too, since
 *  an orphaned login with no client and no elevated rights would be a dead
 *  end rather than a meaningful standalone account worth keeping. */
clientsRouter.delete("/:id", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const id = c.req.param("id");
  const existing = await first<{ id: string }>(c.env.DB, `SELECT id FROM clients WHERE id = ?`, [id]);
  if (!existing) return c.json({ error: "Not found" }, 404);
  await run(c.env.DB, `DELETE FROM users WHERE client_id = ?`, [id]);
  await run(c.env.DB, `DELETE FROM clients WHERE id = ?`, [id]);
  forgetGate();
  await audit(c.env, { userId: c.get("userId"), action: "client.deleted", detail: id, ip: clientIp(c.req) });
  return c.json({ ok: true });
});

/** Admin, or that client's own client-admin: this one client's own metadata
 *  (name, limit, current count) — the list endpoint above is platform-admin
 *  only, so a client-admin managing their own team needs this instead. */
clientsRouter.get("/:id", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);
  const row = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM clients WHERE id = ?`, [clientId]);
  if (!row) return c.json({ error: "Not found" }, 404);
  const countRow = await first<{ count: number }>(c.env.DB, `SELECT COUNT(*) AS count FROM users WHERE client_id = ?`, [clientId]);
  return c.json(clientJson(row, { logo_data: row.logo_data != null ? String(row.logo_data) : null, account_count: countRow?.count ?? 0 }));
});

/** Platform-admin only: this month's use against each allowance, and the
 *  limits in force (defaults unless the admin has set this client's own). */
clientsRouter.get("/:id/usage", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clientId = c.req.param("id");
  const row = await first<{ quota_json: string | null }>(c.env.DB, `SELECT quota_json FROM clients WHERE id = ?`, [clientId]);
  if (!row) return c.json({ error: "Not found" }, 404);
  let overrides: Record<string, number> = {};
  try {
    overrides = row.quota_json ? JSON.parse(row.quota_json) : {};
  } catch {
    overrides = {};
  }
  const stock = Object.keys(DEFAULT_STOCK_LIMITS).map((k) => ({
    kind: k,
    label: QUOTA_LABELS[k as keyof typeof QUOTA_LABELS],
    limit: typeof overrides[k] === "number" ? overrides[k] : DEFAULT_STOCK_LIMITS[k as keyof typeof DEFAULT_STOCK_LIMITS],
  }));
  return c.json({ monthly: await usageFor(c.env, clientId), stock, defaults: { ...DEFAULT_MONTHLY_LIMITS, ...DEFAULT_STOCK_LIMITS }, overrides });
});

const quotaSchema = z.record(z.string(), z.number().int().min(0).max(10_000_000));

/** Platform-admin only: set (or clear, with an empty object) this client's own allowance limits. */
clientsRouter.put("/:id/quotas", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clientId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = quotaSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Limits must be whole numbers." }, 400);
  const allowed = new Set([...Object.keys(DEFAULT_MONTHLY_LIMITS), ...Object.keys(DEFAULT_STOCK_LIMITS)]);
  const clean = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => allowed.has(k)));
  const existing = await first<{ id: string }>(c.env.DB, `SELECT id FROM clients WHERE id = ?`, [clientId]);
  if (!existing) return c.json({ error: "Not found" }, 404);
  await run(c.env.DB, `UPDATE clients SET quota_json = ? WHERE id = ?`, [Object.keys(clean).length ? JSON.stringify(clean) : null, clientId]);
  await audit(c.env, { userId: c.get("userId"), action: "quotas.set", detail: `${clientId}: ${JSON.stringify(clean)}`, ip: clientIp(c.req) });
  return c.json({ ok: true, overrides: clean });
});

/** Admin, or that client's own client-admin: list this client's accounts.
 *  404 rather than 403 for an unauthorized client-scoped caller — same
 *  reasoning used throughout this app's other ownership checks: a client
 *  shouldn't be able to distinguish "exists but isn't yours" from "doesn't
 *  exist" by probing arbitrary ids. */
/* ── The client's own escalation profile (lib/escalationProfile.ts, lib/clientEscalation.ts), 14 Dec 2026 ── */

/** Admin, or that client's own client-admin: the profile in force (its own, or the platform's rules if none). */
clientsRouter.get("/:id/escalation-profile", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);
  const stored = await getStoredProfile(c.env, clientId);
  return c.json({ profile: stored ?? DEFAULT_PROFILE, custom: !!stored, defaults: DEFAULT_PROFILE, sounds: SOUNDS, categories: MASTER_CODES });
});

/** Admin, or that client's own client-admin: set the profile. Anything left out takes the platform's value. */
clientsRouter.put("/:id/escalation-profile", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);
  if (c.get("readOnly")) return c.json({ error: "This login is read-only." }, 403);
  const parsed = profileSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, 400);
  await saveProfile(c.env, clientId, parsed.data, c.get("userId"));
  return c.json({ profile: parsed.data, custom: true });
});

/** Admin, or that client's own client-admin: back to the platform's rules. */
clientsRouter.delete("/:id/escalation-profile", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);
  if (c.get("readOnly")) return c.json({ error: "This login is read-only." }, 403);
  await clearProfile(c.env, clientId);
  return c.json({ profile: DEFAULT_PROFILE, custom: false });
});

clientsRouter.get("/:id/accounts", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);
  const rows = await all<Record<string, unknown>>(c.env.DB, `SELECT * FROM users WHERE client_id = ? ORDER BY created_at ASC`, [clientId]);
  return c.json(rows.map(rowToUser));
});

const accountSchema = z.object({
  username: z.string().min(3).max(64),
  password: passwordSchema,
  display_name: z.string().max(100_000).optional(),
  /** Viewer login: can look at everything it's allowed to see, can't change or export anything. */
  read_only: z.boolean().optional(),
});

/** Admin, or that client's own client-admin: add a teammate login, capped at
 *  the client's max_accounts. */
clientsRouter.post("/:id/accounts", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);

  const client = await first<{ max_accounts: number }>(c.env.DB, `SELECT max_accounts FROM clients WHERE id = ?`, [clientId]);
  if (!client) return c.json({ error: "Not found" }, 404);
  const countRow = await first<{ count: number }>(c.env.DB, `SELECT COUNT(*) AS count FROM users WHERE client_id = ?`, [clientId]);
  if ((countRow?.count ?? 0) >= client.max_accounts) {
    return c.json({ error: `This client is already at its limit of ${client.max_accounts} account${client.max_accounts === 1 ? "" : "s"}.` }, 409);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = accountSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const existingUsername = await first<{ id: string }>(c.env.DB, `SELECT id FROM users WHERE username = ?`, [parsed.data.username]);
  if (existingUsername) return c.json({ error: "Username already taken" }, 409);

  const id = newId();
  const passwordHash = await hashPassword(parsed.data.password);
  await run(
    c.env.DB,
    `INSERT INTO users (id, username, password_hash, display_name, role, client_id, is_client_admin, read_only, created_at) VALUES (?,?,?,?,'client',?,0,?,?)`,
    [id, parsed.data.username, passwordHash, parsed.data.display_name ?? null, clientId, parsed.data.read_only ? 1 : 0, nowIso()]
  );
  await audit(c.env, { userId: c.get("userId"), action: "account.created", detail: `${parsed.data.username} on client ${clientId}${parsed.data.read_only ? " (viewer)" : ""}`, ip: clientIp(c.req) });
  const row = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM users WHERE id = ?`, [id]);
  return c.json(rowToUser(row!), 201);
});

const updateAccountSchema = z.object({
  is_client_admin: z.boolean().optional(),
  display_name: z.string().max(100_000).optional(),
  read_only: z.boolean().optional(),
  /** Switch a login off (and end its sessions) without deleting its history. */
  disabled: z.boolean().optional(),
});

/** Admin, or that client's own client-admin: toggle whether a teammate can
 *  also manage the client's other logins, or update their display name. */
clientsRouter.patch("/:id/accounts/:userId", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);

  const targetId = c.req.param("userId");
  const target = await first<{ client_id: string | null }>(c.env.DB, `SELECT client_id FROM users WHERE id = ?`, [targetId]);
  if (!target || target.client_id !== clientId) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = updateAccountSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const updates: string[] = [];
  const params: unknown[] = [];
  if (parsed.data.is_client_admin !== undefined) {
    updates.push("is_client_admin = ?");
    params.push(parsed.data.is_client_admin ? 1 : 0);
  }
  if (parsed.data.display_name !== undefined) {
    updates.push("display_name = ?");
    params.push(parsed.data.display_name);
  }
  if (parsed.data.read_only !== undefined) {
    updates.push("read_only = ?");
    params.push(parsed.data.read_only ? 1 : 0);
    // A viewer can't also manage the team.
    if (parsed.data.read_only && parsed.data.is_client_admin === undefined) updates.push("is_client_admin = 0");
    if (parsed.data.read_only && parsed.data.is_client_admin) return c.json({ error: "A viewer login can't manage the team." }, 400);
  }
  if (parsed.data.disabled !== undefined) {
    if (targetId === c.get("userId")) return c.json({ error: "You can't disable your own login." }, 400);
    updates.push("disabled = ?");
    params.push(parsed.data.disabled ? 1 : 0);
  }
  if (updates.length === 0) return c.json({ error: "Nothing to update" }, 400);
  params.push(targetId);
  await run(c.env.DB, `UPDATE users SET ${updates.join(", ")} WHERE id = ?`, params);
  forgetGate(targetId);
  await audit(c.env, { userId: c.get("userId"), action: "account.updated", detail: `${targetId}: ${JSON.stringify(parsed.data)}`, ip: clientIp(c.req) });

  const row = await first<Record<string, unknown>>(c.env.DB, `SELECT * FROM users WHERE id = ?`, [targetId]);
  return c.json(rowToUser(row!));
});

/** Admin, or that client's own client-admin: remove a teammate login. Can't
 *  remove your own login through this endpoint — that's a more deliberate
 *  action than routine team management, and not something to fold into the
 *  same click. Can't leave a client with zero accounts either, since
 *  there'd be nothing left to log in as and no way back in without the
 *  platform admin stepping in. */
clientsRouter.delete("/:id/accounts/:userId", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);

  const targetId = c.req.param("userId");
  if (targetId === c.get("userId")) return c.json({ error: "You can't remove your own login from here." }, 400);

  const target = await first<{ client_id: string | null }>(c.env.DB, `SELECT client_id FROM users WHERE id = ?`, [targetId]);
  if (!target || target.client_id !== clientId) return c.json({ error: "Not found" }, 404);

  const countRow = await first<{ count: number }>(c.env.DB, `SELECT COUNT(*) AS count FROM users WHERE client_id = ?`, [clientId]);
  if ((countRow?.count ?? 0) <= 1) return c.json({ error: "Can't remove the last account on a client — delete the client instead." }, 400);

  await run(c.env.DB, `DELETE FROM users WHERE id = ?`, [targetId]);
  await audit(c.env, { userId: c.get("userId"), action: "account.removed", detail: targetId, ip: clientIp(c.req) });
  return c.json({ ok: true });
});

/** Platform-admin only: which dashboards a client has been explicitly
 *  granted access to. Sharing is a platform-level decision, not something
 *  a client's own client-admin can do for themselves — unlike the
 *  team-management endpoints above, these use requireAdmin directly rather
 *  than canManageClient. */
clientsRouter.get("/:id/dashboards", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clientId = c.req.param("id");
  const rows = await all<{ dashboard_id: string; name: string; created_at: string }>(
    c.env.DB,
    `SELECT a.dashboard_id, d.name, a.created_at
     FROM client_dashboard_access a JOIN custom_dashboards d ON a.dashboard_id = d.id
     WHERE a.client_id = ? ORDER BY a.created_at DESC`,
    [clientId]
  );
  return c.json(rows);
});

const grantDashboardSchema = z.object({ dashboard_id: z.string().min(1) });

clientsRouter.post("/:id/dashboards", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clientId = c.req.param("id");
  const client = await first<{ id: string }>(c.env.DB, `SELECT id FROM clients WHERE id = ?`, [clientId]);
  if (!client) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = grantDashboardSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const dashboard = await first<{ id: string }>(c.env.DB, `SELECT id FROM custom_dashboards WHERE id = ?`, [parsed.data.dashboard_id]);
  if (!dashboard) return c.json({ error: "That dashboard doesn't exist" }, 404);

  await run(
    c.env.DB,
    `INSERT INTO client_dashboard_access (client_id, dashboard_id, created_at) VALUES (?,?,?)
     ON CONFLICT (client_id, dashboard_id) DO NOTHING`,
    [clientId, parsed.data.dashboard_id, nowIso()]
  );
  return c.json({ ok: true }, 201);
});

clientsRouter.delete("/:id/dashboards/:dashboardId", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  await run(c.env.DB, `DELETE FROM client_dashboard_access WHERE client_id = ? AND dashboard_id = ?`, [c.req.param("id"), c.req.param("dashboardId")]);
  return c.json({ ok: true });
});

/** Platform-admin only: which datasets a client has been explicitly granted
 *  access to — same reasoning as the dashboard endpoints above. */
clientsRouter.get("/:id/datasets", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clientId = c.req.param("id");
  const rows = await all<{ dataset_id: string; name: string; created_at: string }>(
    c.env.DB,
    `SELECT a.dataset_id, d.name, a.created_at
     FROM client_dataset_access a JOIN datasets d ON a.dataset_id = d.id
     WHERE a.client_id = ? ORDER BY a.created_at DESC`,
    [clientId]
  );
  return c.json(rows);
});

const grantDatasetSchema = z.object({ dataset_id: z.string().min(1) });

clientsRouter.post("/:id/datasets", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clientId = c.req.param("id");
  const client = await first<{ id: string }>(c.env.DB, `SELECT id FROM clients WHERE id = ?`, [clientId]);
  if (!client) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = grantDatasetSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const dataset = await first<{ id: string }>(c.env.DB, `SELECT id FROM datasets WHERE id = ?`, [parsed.data.dataset_id]);
  if (!dataset) return c.json({ error: "That dataset doesn't exist" }, 404);

  await run(
    c.env.DB,
    `INSERT INTO client_dataset_access (client_id, dataset_id, created_at) VALUES (?,?,?)
     ON CONFLICT (client_id, dataset_id) DO NOTHING`,
    [clientId, parsed.data.dataset_id, nowIso()]
  );
  return c.json({ ok: true }, 201);
});

clientsRouter.delete("/:id/datasets/:datasetId", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  await run(c.env.DB, `DELETE FROM client_dataset_access WHERE client_id = ? AND dataset_id = ?`, [c.req.param("id"), c.req.param("datasetId")]);
  return c.json({ ok: true });
});

// A data: URL this size caps the underlying image at roughly 300KB, which
// keeps a base64-in-D1 logo (see migration_016) comfortably practical
// without needing real object storage for something this small.
const MAX_LOGO_DATA_URL_LENGTH = 400_000;
const logoSchema = z.object({
  logo_data: z
    .string()
    .max(MAX_LOGO_DATA_URL_LENGTH, "That image is too large — try a smaller file (roughly 300KB or less).")
    .regex(/^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,/, "Must be a PNG, JPEG, GIF, WebP, or SVG image.")
    .nullable(),
});

/** Admin, or that client's own client-admin: set or remove this client's
 *  logo. Unlike renaming a client or changing its account limit — kept
 *  platform-admin-only earlier, since those are platform-level decisions —
 *  a client's own branding is naturally theirs to set for themselves. */
clientsRouter.patch("/:id/logo", async (c) => {
  const clientId = c.req.param("id");
  if (!(await canManageClient(c, clientId))) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = logoSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  await run(c.env.DB, `UPDATE clients SET logo_data = ? WHERE id = ?`, [parsed.data.logo_data, clientId]);
  return c.json({ ok: true });
});

/** Platform-admin only: which countries a client is restricted to for
 *  incidents (both viewing and uploading — see effectiveCountryScope and
 *  the upload/edit validation in incidents.ts). Empty means unrestricted —
 *  this is a business decision (what a client is actually paying for
 *  access to), not something a client's own client-admin can grant
 *  themselves, same reasoning as renaming a client or changing its account
 *  limit. */
clientsRouter.get("/:id/countries", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const rows = await all<{ country: string; created_at: string }>(
    c.env.DB,
    `SELECT country, created_at FROM client_country_access WHERE client_id = ? ORDER BY country ASC`,
    [c.req.param("id")]
  );
  return c.json(rows);
});

const grantCountrySchema = z.object({ country: z.string().min(1).max(100) });

clientsRouter.post("/:id/countries", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const clientId = c.req.param("id");
  const client = await first<{ id: string }>(c.env.DB, `SELECT id FROM clients WHERE id = ?`, [clientId]);
  if (!client) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = grantCountrySchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  await run(
    c.env.DB,
    `INSERT INTO client_country_access (client_id, country, created_at) VALUES (?,?,?)
     ON CONFLICT (client_id, country) DO NOTHING`,
    [clientId, parsed.data.country.trim(), nowIso()]
  );
  return c.json({ ok: true }, 201);
});

// A query param, not a path segment, for the country being removed — real
// country names can contain spaces and punctuation ("Côte d'Ivoire",
// "S. Sudan") that are awkward and error-prone to round-trip through a URL
// path segment reliably; a properly encoded query string handles that
// cleanly instead.
clientsRouter.delete("/:id/countries", async (c) => {
  if (!requireAdmin(c)) return c.json({ error: "Admin access required" }, 403);
  const country = c.req.query("country");
  if (!country) return c.json({ error: "country query param is required" }, 400);
  await run(c.env.DB, `DELETE FROM client_country_access WHERE client_id = ? AND country = ?`, [c.req.param("id"), country]);
  return c.json({ ok: true });
});
