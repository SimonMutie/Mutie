import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { addArticle, deleteExample, getGuide, learn, listExamples, setGuideText, textOfHtml } from "../lib/houseStyle";

/**
 * The style library (lib/houseStyle.ts), admins only: the house style guide the writers follow, the analyst's rewrites
 * it learned from, and the articles the analyst admires (pasted, uploaded or linked).
 */
export const houseStyleRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
houseStyleRouter.use("*", requireAuth, requireAdmin);

houseStyleRouter.get("/", async (c) => {
  const [guide, examples] = await Promise.all([getGuide(c.env), listExamples(c.env)]);
  return c.json({ guide, examples: examples.map((e) => ({ ...e, after_text: e.kind === "article" ? e.after_text.slice(0, 600) : e.after_text, before_text: e.before_text })) });
});

const articleSchema = z.object({ title: z.string().max(200).optional(), text: z.string().max(200_000).optional(), url: z.string().url().max(1000).optional() }).refine((x) => x.text || x.url, "Paste the article's text, upload a file or give its link");
/** Adds an admired article: its text as given, or read from its link. The guide is relearned. */
houseStyleRouter.post("/articles", async (c) => {
  const p = articleSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Invalid article" }, 400);
  let { title = "", text = "" } = p.data;
  if (!text.trim() && p.data.url) {
    const r = await fetch(p.data.url, { headers: { "user-agent": "Mozilla/5.0 (compatible; AfrilensLens/1.0)", accept: "text/html,text/plain" }, redirect: "follow" }).catch(() => null);
    if (!r?.ok) return c.json({ error: `Could not open the link${r ? ` (${r.status})` : ""}: paste the article's text instead` }, 502);
    const body = await r.text();
    const got = (r.headers.get("content-type") ?? "").includes("html") ? textOfHtml(body) : { title: "", text: body };
    text = got.text;
    title = title || got.title;
  }
  if ((text.match(/\S+/g) ?? []).length < 80) return c.json({ error: "Too little text to learn from (at least 80 words): paste the article's text instead" }, 400);
  const row = await addArticle(c.env, { title, text, url: p.data.url ?? null, by: c.get("userId") });
  const guide = await learn(c.env).catch(() => null);
  return c.json({ ok: true, article: { ...row, after_text: row.after_text.slice(0, 600) }, guide });
});

houseStyleRouter.delete("/examples/:id", async (c) => {
  await deleteExample(c.env, c.req.param("id") ?? "");
  return c.json({ ok: true });
});

/** The analyst writes or corrects the guide by hand. */
houseStyleRouter.put("/guide", async (c) => {
  const p = z.object({ guide: z.string().max(8000) }).safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: "Invalid guide" }, 400);
  await setGuideText(c.env, p.data.guide);
  return c.json({ guide: await getGuide(c.env) });
});

/** Relearns the guide from everything in the library now. */
houseStyleRouter.post("/learn", async (c) => {
  const guide = await learn(c.env);
  if (!guide) return c.json({ error: "The AI did not answer: try again in a minute" }, 502);
  return c.json({ guide });
});
