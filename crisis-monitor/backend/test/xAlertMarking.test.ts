import { describe, expect, it } from "vitest";
import { markXSources, xHandle, type Notification } from "../src/lib/notify";

const base = (sections: Notification["sections"], links: Notification["links"] = []): Notification => ({ subject: "[CRITICAL] Escalation alert: Kadugli", overview: "Conflict escalation feed: 1 new.", sections, links });

describe("alerts say when they rest on X", () => {
  it("names X handles", () => {
    expect(xHandle("https://x.com/RadioDabanga/status/123")).toBe("@RadioDabanga");
    expect(xHandle("https://twitter.com/i/web/status/123")).toBe("X");
    expect(xHandle("https://dabangasudan.org/a")).toBeNull();
  });
  it("marks a section known only from X, its links, the overview and the subject", () => {
    const n = markXSources(base([{ heading: "CRITICAL · Kadugli", changed: "New.", analysis: "Assessment.", links: [{ title: "post", url: "https://x.com/RadioDabanga/status/1", source: "x.com" }] }]));
    expect(n.subject).toBe("[CRITICAL] Escalation alert: Kadugli (from X)");
    expect(n.overview).toMatch(/posts on X only/);
    expect(n.sections[0].analysis).toBe("Assessment. Reported so far only in posts on X (@RadioDabanga, national media); not yet confirmed by other sources.");
    expect(n.sections[0].links[0].source).toBe("X @RadioDabanga (National media)");
  });
  it("notes X alongside other sources, and leaves alerts without X as they are", () => {
    const n = markXSources(base([{ heading: "h", changed: "c", analysis: "", links: [{ title: "a", url: "https://dabangasudan.org/a" }, { title: "b", url: "https://x.com/UNOCHA/status/2" }] }]));
    expect(n.subject).not.toMatch(/from X/);
    expect(n.overview).toMatch(/Some of this comes from posts on X/);
    expect(n.sections[0].analysis).toMatch(/Includes posts on X \(@UNOCHA, UN agency\)/);
    const plain = base([{ heading: "h", changed: "c", analysis: "x", links: [{ title: "a", url: "https://bbc.com/a" }] }]);
    expect(markXSources(plain)).toBe(plain);
  });
});
