import { describe, expect, it, vi } from "vitest";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const llm = vi.hoisted(() => ({ calls: [] as { toolName: string; user: string; system: string }[] }));
vi.mock("../src/lib/llm", () => ({
  callStructured: vi.fn(async (_env: unknown, call: { toolName: string; user: string; system: string }) => {
    llm.calls.push(call);
    return { provider: "test", model: "t", data: { guide: "Voice\n- Lead with the judgement, then the evidence.\n- Cut throat-clearing openers." } };
  }),
}));

import * as H from "../src/lib/houseStyle";

describe("house style", () => {
  it("keeps the analyst's rewrites, distils a guide from them and the admired articles, and gives it to the writers", async () => {
    const env = { DB: fakeD1().DB } as unknown as Env;
    expect(await H.houseStyle(env, "analysis")).toBe("");

    const before = { "executive summary 1": "It is important to note that violence increased significantly in the north-east region during the period under review.", title: "Week", "article a1 paragraph 1": "Same text stays the same across the save here." };
    const after = { "executive summary 1": "Violence in the north-east rose by half: al-Shabaab moved its effort onto the Mandera roads.", title: "Week", "article a1 paragraph 1": "Same text stays the same across the save here.", "indicator 1": "A second convoy attack on the Elwak road within the fortnight." };
    const pairs = H.rewritesOf(before, after);
    expect(pairs.map((p) => p.where)).toEqual(["executive summary 1", "indicator 1"]);
    expect(pairs[1].before).toBeNull();
    expect(await H.recordRewrites(env, "analysis", "Kenya weekly", pairs, "u1")).toBe(2);

    const html = `<html><head><title>On the roads</title></head><body><nav><p>Menu menu menu menu menu menu</p></nav><article><h1>The war on the roads of Mandera</h1><p>${"Sharp analytical prose that moves from fact to meaning in a few clean sentences. ".repeat(12)}</p><p>Short.</p></article><script>var x = "<p>not this one at all please ignore</p>"</script></body></html>`;
    const page = H.textOfHtml(html);
    expect(page.title).toBe("On the roads");
    expect(page.text).toContain("Sharp analytical prose");
    expect(page.text).not.toContain("Menu");
    expect(page.text).not.toContain("not this one");
    await H.addArticle(env, { title: page.title, text: page.text, by: "u1" });

    const g = await H.learn(env);
    expect(g?.guide).toContain("Lead with the judgement");
    expect(g?.learned_from).toEqual({ edits: 2, articles: 1 });
    const asked = llm.calls.find((c) => c.toolName === "write_house_style")!;
    expect(asked.user).toContain("BEFORE: It is important to note");
    expect(asked.user).toContain("AFTER: Violence in the north-east rose by half");
    expect(asked.user).toContain("Sharp analytical prose");
    expect(asked.system).toMatch(/never facts/i);

    const brief = await H.houseStyle(env, "analysis");
    expect(brief).toContain("HOUSE STYLE");
    expect(brief).toContain("Lead with the judgement");
    expect(brief).toContain("AFTER: Violence in the north-east rose by half");
    expect(brief).toContain("Sharp analytical prose");

    await H.setPrefs(env, { sectionOrder: ["context", "map"] });
    expect((await H.getGuide(env)).prefs.sectionOrder).toEqual(["context", "map"]);
    expect((await H.getGuide(env)).guide).toContain("Lead with the judgement");
    await H.setGuideText(env, "- Write short.");
    expect((await H.getGuide(env)).guide).toBe("- Write short.");
    expect((await H.getGuide(env)).prefs.sectionOrder).toEqual(["context", "map"]);

    const list = await H.listExamples(env);
    expect(list).toHaveLength(3);
    await H.deleteExample(env, list.find((x) => x.kind === "article")!.id);
    expect(await H.listExamples(env)).toHaveLength(2);
  });
});
