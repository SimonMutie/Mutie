import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AFRICA_SOURCES } from "../src/data/africaSources";
import { GLOBAL_SOURCES } from "../src/data/globalSources";
import { X_ACCOUNT_LEANS } from "../src/data/xAccountLeans";
import { accountSearches, X_SECURITY_ACCOUNTS, X_SECURITY_SOURCES } from "../src/data/xSecurityAccounts";
import { followedHandles, readFollowed, withHandles, xAccountHealth } from "../src/lib/xAccounts";
import { sanitizeXQuery } from "../src/lib/xPolicy";
import { getXSettings, setXDailyLimit, setXToken } from "../src/lib/xSearch";
import type { Env } from "../src/bindings";
import { fakeD1 } from "./fakeD1";

const q = (s: { url: string }) => new URL(s.url).searchParams.get("q")!;
const post = (id: string, user: string, name = user) => ({ id, user, name, at: new Date().toISOString() });
const page = (posts: ReturnType<typeof post>[], next?: string) =>
  new Response(JSON.stringify({ data: posts.map((p) => ({ id: p.id, text: `t${p.id}`, created_at: p.at, author_id: p.user })), includes: { users: [...new Map(posts.map((p) => [p.user, { id: p.user, username: p.user, name: p.name }])).values()] }, meta: next ? { next_token: next } : {} }), { status: 200 });
const refuse = (status: number, detail: string) => new Response(JSON.stringify({ detail }), { status });

describe("the security and conflict accounts on X", () => {
  it("reads each account once, with valid handles, within X's length and with a label", () => {
    const hs = X_SECURITY_ACCOUNTS.map((x) => x.handle.toLowerCase());
    expect(new Set(hs).size).toBe(hs.length);
    for (const x of X_SECURITY_ACCOUNTS) {
      expect(x.handle).toMatch(/^\w{1,15}$/);
      expect(X_ACCOUNT_LEANS[x.handle.toLowerCase()]).toBeTruthy();
    }
    expect(new Set(X_SECURITY_SOURCES.flatMap((s) => followedHandles(q(s)).map((h) => h.toLowerCase())))).toEqual(new Set(hs));
    for (const s of X_SECURITY_SOURCES) {
      expect(`(${q(s)}) -is:retweet`.length).toBeLessThanOrEqual(512);
      expect(sanitizeXQuery(q(s))).toBe(q(s)); // no protest terms to take out
    }
    expect(AFRICA_SOURCES.slice(-X_SECURITY_SOURCES.length)).toEqual(X_SECURITY_SOURCES);
  });
  it("does not read in full an account another source already reads in full", () => {
    const full = new Set<string>();
    for (const s of [...AFRICA_SOURCES.slice(0, -X_SECURITY_SOURCES.length), ...GLOBAL_SOURCES]) if (s.url.startsWith("https://x.com/search") && q(s).startsWith("from:")) followedHandles(q(s)).forEach((h) => full.add(h.toLowerCase()));
    expect(X_SECURITY_ACCOUNTS.filter((x) => full.has(x.handle.toLowerCase())).map((x) => x.handle)).toEqual([]);
  });
  it("splits a long list over several searches and takes accounts out of one", () => {
    const many = Array.from({ length: 60 }, (_, i) => `account_${i}`);
    expect(accountSearches(many, "(a OR b)").flatMap(followedHandles)).toEqual(many);
    expect(withHandles("from:a OR from:b OR from:c", ["a", "C"])).toBe("from:a OR from:c");
    expect(withHandles("(from:a OR from:b) (killed OR attack) (Mali OR Chad)", ["b"])).toBe("(from:b) (killed OR attack) (Mali OR Chad)");
  });
});

describe("reading followed accounts", () => {
  let env: Env;
  let calls: URL[];
  const x = (f: (u: URL) => Response) => vi.stubGlobal("fetch", vi.fn(async (u: string) => (calls.push(new URL(u)), f(new URL(u)))));
  beforeEach(async () => {
    env = { DB: fakeD1().DB } as unknown as Env;
    calls = [];
    await setXToken(env, "token");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("fetches every page of new posts, but not a new source's backlog", async () => {
    x((u) => (u.searchParams.get("next_token") ? page([post("1", "aa")]) : page([post("2", "aa")], "n")));
    expect(await readFollowed(env, "from:aa OR from:bb", "0")).toMatchObject({ complete: true, posts: [{}, {}] });
    expect(calls).toHaveLength(2);
    calls = [];
    expect((await readFollowed(env, "from:aa OR from:bb", null))!.posts).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });
  it("says so when a later page failed or the daily limit cut the reading short", async () => {
    x((u) => (u.searchParams.get("next_token") ? refuse(503, "down") : page([post("2", "aa")], "n")));
    expect(await readFollowed(env, "from:aa", "0")).toMatchObject({ complete: false, posts: [{}] });
    await setXDailyLimit(env, 203);
    x(() => page([post("3", "aa")], "n"));
    calls = [];
    expect(await readFollowed(env, "from:aa", "0")).toMatchObject({ complete: false });
    expect(calls).toHaveLength(1);
    expect((await getXSettings(env)).usedToday).toBe(4);
  });
  it("finds the account X refuses, reads the others, and leaves it out next time", async () => {
    x((u) => (u.searchParams.get("query")!.includes("from:gone") ? refuse(400, "Invalid user") : page([post("9", followedHandles(u.searchParams.get("query")!)[0])])));
    const query = "(from:aa OR from:bb OR from:gone OR from:cc) (killed OR attack)";
    const r = await readFollowed(env, query, "0");
    expect(r!.posts.map((p) => p.author.username).sort()).toEqual(["aa", "cc"]);
    calls = [];
    await readFollowed(env, query, "0");
    expect(calls.map((u) => u.searchParams.get("query"))).toEqual(["((from:aa OR from:bb OR from:cc) (killed OR attack)) -is:retweet"]);
    const h = await xAccountHealth(env, [{ url: `https://x.com/search?q=${encodeURIComponent(query)}` }]);
    expect(h).toMatchObject({ followed: 4, active: 2, quiet: [] });
    expect(h.problems.map((p) => p.handle)).toEqual(["gone"]);
  });
  it("blames no account when X refuses them all, is out of credits, or limits requests", async () => {
    for (const status of [400, 402, 429]) {
      x(() => refuse(status, "no"));
      await expect(readFollowed(env, "from:aa OR from:bb", "0")).rejects.toThrow();
    }
    expect((await xAccountHealth(env, [{ url: "https://x.com/search?q=from%3Aaa" }])).problems).toEqual([]);
  });
  it("sets aside an unconfirmed handle whose name is someone else's", async () => {
    x(() => page([post("5", "UK_MTO", "Crypto Deals"), post("2", "BashaReport", "Basha")]));
    const r = (await readFollowed(env, "from:BashaReport OR from:UK_MTO", "0"))!;
    expect(r.posts.map((p) => p.author.username)).toEqual(["BashaReport"]);
    expect(r.newestId).toBe("5");
    expect((await xAccountHealth(env, X_SECURITY_SOURCES)).problems[0]).toMatchObject({ handle: "UK_MTO" });
    x(() => page([post("3", "UK_MTO", "UKMTO Operations Centre")]));
    expect((await readFollowed(env, "from:BashaReport OR from:UK_MTO", "2"))!.posts).toHaveLength(1);
    expect((await xAccountHealth(env, X_SECURITY_SOURCES)).problems).toEqual([]);
  });
});
