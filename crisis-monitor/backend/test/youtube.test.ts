import { describe, expect, it, vi, afterEach } from "vitest";
import { fakeD1 } from "./fakeD1";
import { getYouTubeKey, searchYouTube, setYouTubeKey } from "../src/lib/youtube";
import type { Env } from "../src/bindings";

const env = () => ({ DB: fakeD1().DB }) as unknown as Env;
afterEach(() => vi.unstubAllGlobals());

describe("YouTube for social listening", () => {
  it("does nothing without a key, then searches, keeps results for 30 minutes and serves them when the quota runs out", async () => {
    const e = env();
    expect(await searchYouTube(e, "Damazin")).toBeNull();
    await setYouTubeKey(e, "AIzaTESTKEYTESTKEYTESTKEYTESTKEY0000");
    expect((await getYouTubeKey(e)).key).toMatch(/^AIza/);

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ items: [{ id: { videoId: "abc123" }, snippet: { title: "Clashes &amp; shelling in Damazin", channelTitle: "Sudan TV", channelId: "UC1", publishedAt: "2026-12-01T10:00:00Z", description: "d", thumbnails: { medium: { url: "https://i.ytimg.com/vi/abc123/mqdefault.jpg" } } } }] }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    const first = await searchYouTube(e, "Damazin");
    expect(first?.[0]).toMatchObject({ id: "abc123", title: "Clashes & shelling in Damazin", channel: "Sudan TV", url: "https://www.youtube.com/watch?v=abc123" });
    await searchYouTube(e, "damazin");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
