import { describe, expect, it } from "vitest";
import { spreadOverlaps } from "../../frontend/src/spreadPins";

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 110.6, (a.lng - b.lng) * 111.3 * Math.cos((a.lat * Math.PI) / 180));

describe("no pin on top of another", () => {
  const p = (id: string, lat = 4.3612, lng = 18.5550) => ({ id, lat, lng });
  const get = (x: { id: string; lat: number; lng: number }) => x;
  const set = (x: { id: string; lat: number; lng: number }, lat: number, lng: number) => ({ ...x, lat, lng });

  it("sets pins at one spot a little apart, about a kilometre, the first left in place", () => {
    const out = spreadOverlaps([p("a"), p("b"), p("c"), p("d")], get, set);
    expect(out[0]).toEqual(p("a"));
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) expect(km(out[i], out[j])).toBeGreaterThan(0.8);
    for (const x of out) expect(km(x, p("a"))).toBeLessThan(3);
  });

  it("leaves a pin alone when it has its spot to itself, and gives the same offsets every time", () => {
    expect(spreadOverlaps([p("a"), p("b", 5, 20)], get, set)).toEqual([p("a"), p("b", 5, 20)]);
    expect(spreadOverlaps([p("b"), p("a")], get, set)).toEqual(spreadOverlaps([p("b"), p("a")], get, set));
  });

  it("goes round a pin another layer already draws there", () => {
    const [x] = spreadOverlaps([p("a")], get, set, [{ lat: 4.3612, lng: 18.555 }]);
    expect(km(x, p("a"))).toBeGreaterThan(0.8);
  });
});
