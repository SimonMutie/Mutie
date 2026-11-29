import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthedVariables } from "../middleware";
import type { Env } from "../bindings";
import { deleteNotification, listNotifications, markRead } from "../lib/notifications";

/** The bell beside the account name: each person's own notifications. */
export const notificationsRouter = new Hono<{ Bindings: Env; Variables: AuthedVariables }>();
notificationsRouter.use("*", requireAuth);

notificationsRouter.get("/", async (c) => c.json(await listNotifications(c.env, c.get("userId"))));

const readSchema = z.object({ ids: z.array(z.string()).max(200).optional() });
notificationsRouter.post("/read", async (c) => {
  const parsed = readSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "ids must be a list" }, 400);
  await markRead(c.env, c.get("userId"), parsed.data.ids);
  return c.json({ ok: true });
});

notificationsRouter.delete("/:id", async (c) => {
  await deleteNotification(c.env, c.get("userId"), c.req.param("id"));
  return c.body(null, 204);
});
