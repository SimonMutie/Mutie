import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { first } from "../db";
import { LESSON_KINDS, deleteLesson, exportDataset, listLessons, setLessonActive, teach, type LessonKind } from "../lib/training";
import { asTaxonomyCode, TAXONOMY } from "../lib/incidentTaxonomy";

/**
 * Training (lib/training.ts): what the Lens has learned, and teaching it more. Admins and analysts (staff accounts,
 * not client accounts) may teach; anyone may switch off or delete what they taught, admins any lesson.
 */
export const trainingRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
trainingRouter.use("*", requireAuth);

/** Who is teaching: their name for the lesson, or null when they may not teach (client or read-only accounts). */
export async function teacher(env: Env, userId: string, role: string): Promise<{ id: string; name: string } | null> {
  const u = await first<{ display_name: string | null; username: string; client_id: string | null; read_only: number | null }>(
    env.DB,
    `SELECT display_name, username, client_id, read_only FROM users WHERE id = ?`,
    [userId]
  ).catch(() => null);
  if (!u) return role === "admin" ? { id: userId, name: "Admin" } : null;
  if (role !== "admin" && (u.client_id || u.read_only)) return null;
  return { id: userId, name: u.display_name || u.username };
}

trainingRouter.use("*", async (c, next) => {
  if (!(await teacher(c.env, c.get("userId"), c.get("role")))) return c.json({ error: "Only admins and analysts can see or teach the Lens's lessons." }, 403);
  await next();
});

trainingRouter.get("/", async (c) => {
  const lessons = await listLessons(c.env, { kind: c.req.query("kind") || null, country: c.req.query("country") || null, q: c.req.query("q") || null, limit: Number(c.req.query("limit")) || 500 });
  return c.json({ lessons, kinds: LESSON_KINDS, categories: TAXONOMY.map((t) => ({ code: t.code, label: t.label })) });
});

const lessonSchema = z.object({
  kind: z.enum(["place", "rule", "example", "not_incident", "keyword", "source"]),
  country: z.string().max(60).nullable().optional(),
  subject: z.string().min(2).max(600),
  note: z.string().max(600).nullable().optional(),
  detail: z
    .object({
      lat: z.number().min(-90).max(90).optional(),
      lon: z.number().min(-180).max(180).optional(),
      label: z.string().max(120).optional(),
      admin1: z.string().max(120).optional(),
      category: z.string().max(4).optional(),
      place: z.string().max(120).optional(),
      rating: z.enum(["muted", "low", "high"]).optional(),
    })
    .partial()
    .optional(),
});

trainingRouter.post("/", async (c) => {
  const parsed = lessonSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  if (d.kind === "place" && (d.detail?.lat == null || d.detail?.lon == null)) return c.json({ error: "A place lesson needs a latitude and longitude (pick the spot)." }, 400);
  if (d.kind === "source" && !d.detail?.rating) return c.json({ error: "Choose how to treat the source." }, 400);
  if (d.detail?.category && !asTaxonomyCode(d.detail.category)) return c.json({ error: "Unknown category." }, 400);
  const who = (await teacher(c.env, c.get("userId"), c.get("role")))!;
  const subject = d.kind === "source" ? d.subject.trim().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase() : d.subject;
  const lesson = await teach(c.env, { kind: d.kind as LessonKind, country: d.country ?? null, subject, detail: d.detail ?? {}, note: d.note ?? null, origin: "manual", authorId: who.id, authorName: who.name });
  return lesson ? c.json(lesson) : c.json({ error: "Could not save the lesson." }, 400);
});

trainingRouter.patch("/:id", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { active?: unknown };
  if (typeof body.active !== "boolean") return c.json({ error: "active (true or false) is required" }, 400);
  return (await setLessonActive(c.env, c.req.param("id"), body.active)) ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
});

trainingRouter.delete("/:id", async (c) => {
  const ok = await deleteLesson(c.env, c.req.param("id"), { userId: c.get("userId"), admin: c.get("role") === "admin" });
  return ok ? c.json({ ok: true }) : c.json({ error: "Not found, or taught by someone else (only admins can delete others' lessons)." }, 404);
});

/** The labelled dataset, as JSON Lines (?since=YYYY-MM-DD). */
trainingRouter.get("/dataset", async (c) => {
  const since = /^\d{4}-\d{2}-\d{2}$/.test(c.req.query("since") ?? "") ? c.req.query("since")! : null;
  const body = await exportDataset(c.env, since);
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Content-Disposition": `attachment; filename="lens-training-${new Date().toISOString().slice(0, 10)}.jsonl"` },
  });
});
