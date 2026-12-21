import { describe, expect, it } from "vitest";
import { xAccountLean, xSourceName, X_ACCOUNT_LEANS } from "../src/data/xAccountLeans";
import { AFRICA_SOURCES } from "../src/data/africaSources";

describe("who each followed X account is", () => {
  it("labels every account The Lens follows", () => {
    const handles = new Set<string>();
    for (const s of AFRICA_SOURCES) {
      if (!s.url.includes("x.com/search")) continue;
      for (const m of decodeURIComponent(new URL(s.url).searchParams.get("q") ?? "").matchAll(/from:(\w+)/g)) handles.add(m[1].toLowerCase());
    }
    expect([...handles].filter((h) => !X_ACCOUNT_LEANS[h])).toEqual([]);
  });
  it("names X sources with who the account is", () => {
    expect(xAccountLean("@LawrenceKanyuka")).toBe("Armed group (M23/AFC spokesperson)");
    expect(xSourceName("https://x.com/wembi_steve/status/2134902482547474542")).toBe("X @wembi_steve (Journalist)");
    expect(xSourceName("https://x.com/someoneelse/status/1")).toBe("X @someoneelse");
    expect(xSourceName("https://radiookapi.net/a")).toBeNull();
  });
});
