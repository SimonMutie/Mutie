import { describe, expect, it } from "vitest";
import { AFRICA_SOURCES } from "../src/data/africaSources";
import { GLOBAL_SOURCES } from "../src/data/globalSources";
import { isXPostLink } from "../src/escalationIncidents";
import { gateText } from "../src/lib/titleGate";
import { newestPostId } from "../src/lib/xSearch";

describe("collection from X", () => {
  it("fits every followed-account search within X's 512 characters, with the repost filter added once", () => {
    const x = [...AFRICA_SOURCES, ...GLOBAL_SOURCES].filter((s) => /(^|\.)x\.com$/.test(new URL(s.url).hostname));
    expect(x.length).toBeGreaterThan(50);
    for (const s of x) {
      const q = new URL(s.url).searchParams.get("q")!;
      expect(`(${q}) -is:retweet`.length, q.slice(0, 60)).toBeLessThanOrEqual(512);
    }
  });

  it("reads a post on X from its own text, not from x.com's page", () => {
    expect(isXPostLink("https://x.com/radiookapi/status/1870000000000000001")).toBe(true);
    expect(isXPostLink("https://twitter.com/UN/status/12")).toBe(true);
    expect(isXPostLink("https://x.com/search?q=from%3Aa")).toBe(false);
    expect(isXPostLink("https://www.reuters.com/world/")).toBe(false);
    const g = gateText({ title: "@radiookapi [Media]: Attaque à Beni", feedText: "Attaque à Beni\nDes ADF ont tué six civils", origin: "x" });
    expect(g).toContain("ADF");
  });

  it("keeps the newest post id, compared as a number too long for JavaScript", () => {
    expect(newestPostId([{ id: "999" }, { id: "1000" }])).toBe("1000");
    expect(newestPostId([{ id: "1870000000000000001" }, { id: "1869999999999999999" }], "1870000000000000000")).toBe("1870000000000000001");
    expect(newestPostId([], "5")).toBe("5");
    expect(newestPostId([])).toBeNull();
  });
});
