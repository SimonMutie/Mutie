import { describe, expect, it, vi, afterEach } from "vitest";
import { fakeD1 } from "./fakeD1";
import { getXSettings, searchX, setXDailyLimit, setXToken } from "../src/lib/xSearch";
import type { Env } from "../src/bindings";

const env = () => ({ DB: fakeD1().DB }) as unknown as Env;
afterEach(() => vi.unstubAllGlobals());

const reply = () =>
  new Response(
    JSON.stringify({
      data: [{ id: "111", text: "Heavy shelling reported in Damazin &amp; Roseires", created_at: "2026-12-02T08:00:00Z", lang: "en", author_id: "u1", public_metrics: { retweet_count: 12, reply_count: 3, like_count: 40, quote_count: 1, impression_count: 5000 }, attachments: { media_keys: ["m1"] } }],
      includes: { users: [{ id: "u1", name: "Sudan Monitor", username: "sudanmon", verified: true, profile_image_url: "https://pbs.twimg.com/a.jpg" }], media: [{ media_key: "m1", type: "video", preview_image_url: "https://pbs.twimg.com/v.jpg" }] },
    }),
    { status: 200 }
  );

describe("X for social listening", () => {
  it("searches without reposts, keeps results 15 minutes, counts reads and stops at the daily limit", async () => {
    const e = env();
    expect(await searchX(e, "Damazin")).toBeNull();
    await setXToken(e, "AAAAAAAAAAAAAAAAAAAAAtesttokentesttokentesttokentesttoken%3D");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => reply());
    vi.stubGlobal("fetch", fetchMock);

    const posts = await searchX(e, "Damazin OR Roseires");
    expect(posts?.[0]).toMatchObject({ id: "111", text: "Heavy shelling reported in Damazin & Roseires", author: { username: "sudanmon", verified: true }, url: "https://x.com/sudanmon/status/111" });
    expect(posts?.[0].media[0]).toEqual({ type: "video", preview: "https://pbs.twimg.com/v.jpg" });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get("query")).toBe("(Damazin OR Roseires) -is:retweet");
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toMatch(/^Bearer AAAA/);

    await searchX(e, "damazin or roseires");
    await searchX(e, "Damazin OR Roseires");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await getXSettings(e)).usedToday).toBe(2);

    await setXDailyLimit(e, 30);
    await expect(searchX(e, "Kurmuk")).rejects.toThrow(/read limit/);
  });
});
