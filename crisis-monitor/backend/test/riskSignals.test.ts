import { describe, expect, it } from "vitest";
import { signalsOf } from "../src/lib/electionRiskStore";

describe("the risk quadrant reads signals, not noise", () => {
  const read: [string, string][] = [
    ["Court halts IEBC technology tender for KIEMS kits", "iebc"],
    ["Kalonzo, Gachagua unity talks stall over single flagbearer", "opposition"],
    ["UDA nomination rules spark row among aspirants", "ruling"],
    ["Goons attack Sifuna rally in Kibra, five injured", "violence"],
    ["Police teargas protesters in Kisumu over IEBC tender", "protest"],
    ["NCIC summons MP over hate speech at Nakuru rally", "ethnic"],
    ["Deepfake video of IEBC chair spreads on TikTok", "information"],
    ["Blogger arrested over incitement posts, DCI says", "neutrality"],
  ];
  for (const [t, r] of read) it(t, () => expect(signalsOf(t)).toContain(r));
  const noise = [
    "Ruto launches road project in Kakamega during development tour",
    "Governor hosts harambee for church in Nyeri",
    "Opinion: why the opposition will win in 2027",
    "Senator endorses Ruto bid, says popularity is growing",
    "Harambee Stars beat Uganda in friendly",
    "Kenya shilling steady as interest rates hold",
  ];
  for (const t of noise) it(`noise: ${t}`, () => expect(signalsOf(t)).toEqual([]));
});
