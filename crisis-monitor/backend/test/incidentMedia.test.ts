import { describe, it, expect } from "vitest";
import { mediaKind, incidentOwners, MEDIA_LIMITS } from "../src/lib/incidentMedia";

describe("incident media", () => {
  it("accepts photos, videos and voice notes only", () => {
    expect(mediaKind("image/jpeg")).toBe("photo");
    expect(mediaKind("video/mp4")).toBe("video");
    expect(mediaKind("audio/webm;codecs=opus")).toBe("audio");
    expect(mediaKind("audio/mp4")).toBe("audio");
    expect(mediaKind("application/pdf")).toBeNull();
    expect(mediaKind("text/html")).toBeNull();
  });
  it("an incident shows its own files and those of the review row it came from", () => {
    expect(incidentOwners("i1", JSON.stringify({ source: "daily-review", staging_id: "s9" }))).toEqual(["inc:i1", "stg:s9"]);
    expect(incidentOwners("i2", "{}")).toEqual(["inc:i2"]);
    expect(incidentOwners("i3", "not json")).toEqual(["inc:i3"]);
  });
  it("video allows the largest files", () => {
    expect(MEDIA_LIMITS.video).toBeGreaterThan(MEDIA_LIMITS.photo);
  });
});
