import { describe, expect, it } from "vitest";
import { fakeD1 } from "./fakeD1";
import type { Env } from "../src/bindings";
import { deleteLesson, exportDataset, lessonsForArticle, listLessons, setLessonActive, taughtPlace, taughtSourceRating, teach, flushLessonUses } from "../src/lib/training";

const env = () => ({ DB: fakeD1().DB }) as unknown as Env;

describe("training", () => {
  it("remembers a corrected place, for its country only, and can be switched off", async () => {
    const e = env();
    const l = await teach(e, { kind: "place", country: "Yemen", subject: "Al Jawf", detail: { lat: 16.2, lon: 45.3, label: "Al Jawf" }, origin: "correction", authorId: "u1" });
    expect(l?.country).toBe("YE");
    expect(await taughtPlace(e, "al-Jawf", "YE")).toMatchObject({ lat: 16.2, lon: 45.3 });
    expect(await taughtPlace(e, "Al Jawf", "LY")).toBeNull();
    await setLessonActive(e, l!.id, false);
    expect(await taughtPlace(e, "Al Jawf", "YE")).toBeNull();
  });

  it("gives the coder the rules and the examples like the article", async () => {
    const e = env();
    await teach(e, { kind: "rule", country: "KE", subject: "In Kenya, 'goons' are hired political thugs: code their attacks as POL." });
    await teach(e, { kind: "rule", country: "NG", subject: "A Nigeria-only rule." });
    await teach(e, { kind: "not_incident", country: "KE", subject: "Police hold security drill at Nairobi mall ahead of holidays" });
    await teach(e, { kind: "example", country: "KE", subject: "Goons disrupt rally in Kisumu, injure supporters", detail: { category: "POL", place: "Kisumu" } });
    const text = await lessonsForArticle(e, { title: "Goons attack supporters at Kisumu rally", text: "In Kenya, goons injured several supporters at a rally in Kisumu." });
    expect(text).toMatch(/goons' are hired political thugs/);
    expect(text).not.toMatch(/Nigeria-only/);
    expect(text).toMatch(/Kisumu.*POL/);
    expect(await lessonsForArticle(e, { title: "Floods in Beira", text: "Mozambique floods." })).toBe("");
    await flushLessonUses(e);
    const rule = (await listLessons(e, { kind: "rule" })).find((r) => r.country === "KE");
    expect(rule?.uses).toBe(1);
  });

  it("mutes a source, lets authors delete their own, admins any, and exports a dataset", async () => {
    const e = env();
    const s = await teach(e, { kind: "source", subject: "fake.example", detail: { rating: "muted" }, authorId: "a" });
    expect(await taughtSourceRating(e, "www.fake.example")).toBe("muted");
    expect(await deleteLesson(e, s!.id, { userId: "b", admin: false })).toBe(false);
    expect(await deleteLesson(e, s!.id, { userId: "a", admin: false })).toBe(true);
    await teach(e, { kind: "keyword", subject: "panya road", detail: { category: "CRI" } });
    const lines = (await exportDataset(e, null)).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.some((l) => l.type === "lesson" && l.input === "panya road")).toBe(true);
  });
});
