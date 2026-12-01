import { lazy, Suspense, useEffect, useState } from "react";
import { api, type Poi } from "../../api";

const PoiDashboard = lazy(() => import("./PoiDashboard"));

/** A point-of-interest dashboard opened from its shared link (/shared-poi/<token>), read-only and without signing in. */
export default function SharedPoiView({ token }: { token: string }) {
  const [poi, setPoi] = useState<Poi | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.publicPoi(token).then((r) => {
      setPoi({ ...r.poi, share: r.share ?? null, analysis: r.analysis ?? null, branding: r.branding ?? null, layout: (r.layout as Poi["layout"]) ?? null });
      document.title = `${r.poi.name} · security dashboard`;
    }).catch((e) => setError(e instanceof Error ? e.message : "The dashboard could not be loaded."));
  }, [token]);
  if (error) return <div style={{ padding: 40, fontFamily: "Inter, Helvetica, Arial, sans-serif", color: "#14213d" }}><h2 style={{ marginTop: 0 }}>Dashboard unavailable</h2><p>{error}</p></div>;
  if (!poi) return <div style={{ padding: 40, fontFamily: "Inter, Helvetica, Arial, sans-serif", color: "#6b7280" }}>Loading…</div>;
  return (
    <Suspense fallback={null}>
      <PoiDashboard poi={poi} sharedToken={token} />
    </Suspense>
  );
}
