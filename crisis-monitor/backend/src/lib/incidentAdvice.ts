/**
 * Practical advice for an alert, for organisations with people or operations near it. The analyst model writes
 * advice specific to the incident (lib/escalationCoder.ts); until it has (an incident known only from headlines,
 * or while the model is unavailable) this rule-based advice is shown, built from the level, what happened and how
 * precisely the place is known.
 */
export interface AdviceInput {
  level: "watch" | "elevated" | "critical";
  locationLabel: string | null;
  countryName: string;
  geoPrecision: "place" | "approximate" | "region" | "country";
  indicatorIds: string[];
  preliminary?: boolean;
}

export function defaultAdvice(i: AdviceInput): string[] {
  const where = i.locationLabel ? `${i.locationLabel}` : `the affected area of ${i.countryName}`;
  const has = (...ids: string[]) => ids.some((id) => i.indicatorIds.includes(id));
  const out: string[] = [];
  if (i.level === "critical") out.push(`Suspend non-essential movement in and around ${where}; staff already there should shelter in place and check in with their security focal point.`);
  else out.push(`Review movement plans for ${where} and the roads into it before travelling; avoid it unless the trip is essential.`);
  if (has("air_or_drone_strike", "heavy_weapons")) out.push("Strikes and shelling can recur at short notice: keep away from military sites, markets and gatherings, and know the nearest hard shelter.");
  if (has("armed_clash", "offensive_or_advance", "major_territorial_change")) out.push("Front lines may shift: confirm road status and checkpoint control with local contacts before any movement, and keep vehicles fuelled.");
  if (has("ied_or_bombing", "major_terror_attack")) out.push("Vary routes and timings, avoid crowded public places and security-force convoys, and report suspicious vehicles or packages.");
  if (has("coup_or_mutiny")) out.push("Expect curfews, roadblocks and communications cuts: stock essentials, keep phones charged and agree an alternative way to reach staff.");
  if (has("intercommunal_violence", "attack_on_civilians", "mass_atrocity")) out.push("Reprisals are possible: avoid affected villages and markets and the routes between them until local leaders report calm.");
  if (has("armed_opposition")) out.push("Check road access with local partners: armed-group checkpoints and ambushes on secondary roads are likely near the affected area.");
  if (i.geoPrecision === "region" || i.geoPrecision === "country") out.push("The exact location is not yet confirmed: apply these precautions across the wider area until it is.");
  if (i.preliminary) out.push("This is early reporting from headlines: confirm with local contacts before major operational decisions.");
  return out.slice(0, 4);
}
