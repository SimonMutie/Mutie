import { useEffect, useMemo, useState } from "react";
import { CircleMarker, SVGOverlay, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import { fmtKm } from "./PoiCharts";

/**
 * The point's rings drawn on the map as a radar scope: a glowing scope face, range rings (the outermost solid),
 * bearing spokes every 30°, a compass bezel with degree ticks, a slowly turning sweep and a pulse at the point.
 * The whole face is one SVG fixed to the ground, so it stays true to distance as the map is zoomed; strokes keep
 * their width. Range labels stay the same size at every zoom.
 */

const V = 1000; // the SVG's own units
const PAD = 1.16; // room outside the outer ring for the bezel and its numbers

export default function RadarRings({ lat, lng, rings, dark }: { lat: number; lng: number; rings: number[]; dark: boolean }) {
  const reach = rings[rings.length - 1] ?? 5;
  const bounds = useMemo(() => L.latLng(lat, lng).toBounds(reach * 2000 * PAD), [lat, lng, reach]);
  const C = V / 2;
  const R = C / PAD;
  const rr = (km: number) => (R * km) / reach;
  // Phosphor green-teal on dark maps; deep navy and teal on light ones.
  const ink = dark ? "#6ff3d0" : "#0b3a5b";
  const glow = dark ? "#2dd4bf" : "#1b6f8a";
  const label = dark ? "#c9fff1" : "#0b2545";
  const id = useMemo(() => `rdr${Math.random().toString(36).slice(2, 8)}`, []);
  const ticks = Array.from({ length: 72 }, (_, k) => k * 5);
  const pt = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return [C + r * Math.sin(a), C - r * Math.cos(a)] as const;
  };
  const sweepEnd = pt(55, R);
  // How many pixels a kilometre covers now, so labels of rings too small to read at this zoom are left off.
  const map = useMap();
  const [pxPerKm, setPxPerKm] = useState(0);
  useEffect(() => {
    const measure = () => {
      const a = map.latLngToContainerPoint([lat, lng]);
      const b = map.latLngToContainerPoint([lat + 1 / 111.32, lng]);
      setPxPerKm(Math.abs(a.y - b.y));
    };
    measure();
    map.on("zoomend", measure);
    return () => {
      map.off("zoomend", measure);
    };
  }, [map, lat, lng]);
  return (
    <>
      <SVGOverlay bounds={bounds} interactive={false} attributes={{ viewBox: `0 0 ${V} ${V}`, class: "poi-radar" }}>
        <defs>
          <radialGradient id={`${id}-face`}>
            <stop offset="0%" stopColor={glow} stopOpacity={dark ? 0.2 : 0.1} />
            <stop offset="70%" stopColor={glow} stopOpacity={dark ? 0.08 : 0.04} />
            <stop offset="100%" stopColor={glow} stopOpacity={dark ? 0.16 : 0.08} />
          </radialGradient>
          <linearGradient id={`${id}-sweep`} gradientUnits="userSpaceOnUse" x1={sweepEnd[0]} y1={sweepEnd[1]} x2={C} y2={C - R}>
            <stop offset="0%" stopColor={glow} stopOpacity={dark ? 0.55 : 0.32} />
            <stop offset="100%" stopColor={glow} stopOpacity={0} />
          </linearGradient>
          <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        {/* The scope's face. */}
        <circle cx={C} cy={C} r={R} fill={`url(#${id}-face)`} />

        {/* Bearing spokes, every 30°; the cardinal ones stronger. */}
        {[0, 30, 60, 90, 120, 150].map((deg) => {
          const [x0, y0] = pt(deg, R), [x1, y1] = pt(deg + 180, R);
          return <line key={deg} x1={x0} y1={y0} x2={x1} y2={y1} stroke={ink} strokeOpacity={deg % 90 === 0 ? 0.45 : 0.2} strokeWidth={deg % 90 === 0 ? 1.2 : 0.8} vectorEffect="non-scaling-stroke" />;
        })}

        {/* Range rings: inner ones dashed, the outermost solid and glowing. */}
        {rings.map((km, r) => {
          const outer = r === rings.length - 1;
          return (
            <circle key={km} cx={C} cy={C} r={rr(km)} fill="none" stroke={ink} strokeOpacity={outer ? 0.95 : 0.55 + 0.3 * (r / Math.max(1, rings.length - 1))}
              strokeWidth={outer ? 2.4 : 1.4} strokeDasharray={outer ? undefined : "6 5"} vectorEffect="non-scaling-stroke" filter={outer ? `url(#${id}-glow)` : undefined} />
          );
        })}

        {/* The bezel: a tick every 5°, longer every 10°, bearings every 30°. */}
        <circle cx={C} cy={C} r={R + 4} fill="none" stroke={ink} strokeOpacity={0.35} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
        {ticks.map((deg) => {
          const len = deg % 30 === 0 ? 18 : deg % 10 === 0 ? 11 : 6;
          const [x0, y0] = pt(deg, R + 4), [x1, y1] = pt(deg, R + 4 + len);
          return <line key={deg} x1={x0} y1={y0} x2={x1} y2={y1} stroke={ink} strokeOpacity={deg % 30 === 0 ? 0.9 : 0.5} strokeWidth={deg % 30 === 0 ? 1.4 : 0.8} vectorEffect="non-scaling-stroke" />;
        })}
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
          const [x, y] = pt(deg, R + 42);
          const card = { 0: "N", 90: "E", 180: "S", 270: "W" }[deg];
          return (
            <text key={deg} x={x} y={y + 8} textAnchor="middle" fontSize={card ? 30 : 19} fontWeight={card ? 800 : 600} fill={card ? label : ink} fillOpacity={card ? 1 : 0.8}
              fontFamily="Inter, Helvetica, Arial, sans-serif" paintOrder="stroke" stroke={dark ? "#04131a" : "#ffffff"} strokeWidth={card ? 5 : 4} strokeOpacity={0.85}>
              {card ?? String(deg).padStart(3, "0")}
            </text>
          );
        })}

        {/* The sweep: a fading wedge and its bright leading edge, turning once every eight seconds. */}
        <g className="poi-radar-sweep" style={{ transformOrigin: `${C}px ${C}px` }}>
          <path d={`M${C},${C} L${C},${C - R} A${R},${R} 0 0 1 ${sweepEnd[0]},${sweepEnd[1]} Z`} fill={`url(#${id}-sweep)`} transform={`rotate(-55 ${C} ${C})`} />
          <line x1={C} y1={C} x2={C} y2={C - R} stroke={glow} strokeOpacity={0.9} strokeWidth={2} vectorEffect="non-scaling-stroke" filter={`url(#${id}-glow)`} />
        </g>

        {/* A pulse at the point. */}
        <circle cx={C} cy={C} r={14} fill="none" stroke={glow} strokeWidth={2} vectorEffect="non-scaling-stroke" className="poi-radar-pulse" style={{ transformOrigin: `${C}px ${C}px` }} />
      </SVGOverlay>

      {/* Range labels on the 30° bearing, the same size at every zoom. */}
      {rings.map((km, r) => {
        // Outer ring's label on the 30° bearing; each ring further in turns 40° more, so small rings' labels do not pile up.
        if (pxPerKm && km * pxPerKm < 26) return null;
        const a = ((30 + (rings.length - 1 - r) * 40) * Math.PI) / 180;
        const dLat = (km / 111.32) * Math.cos(a);
        const dLng = ((km / 111.32) * Math.sin(a)) / Math.cos((lat * Math.PI) / 180);
        return (
          <CircleMarker key={`lbl${km}`} center={[lat + dLat, lng + dLng]} radius={0} pathOptions={{ opacity: 0 }}>
            <Tooltip permanent direction="center" className={dark ? "poi-range poi-range-dark" : "poi-range"}>{fmtKm(km)}</Tooltip>
          </CircleMarker>
        );
      })}

      <style>{`
        .poi-radar{pointer-events:none}
        .poi-radar-sweep{animation:poiRadarSweep 8s linear infinite}
        .poi-radar-pulse{animation:poiRadarPulse 2.4s ease-out infinite}
        @keyframes poiRadarSweep{to{transform:rotate(360deg)}}
        @keyframes poiRadarPulse{0%{transform:scale(1);opacity:.9}100%{transform:scale(4.5);opacity:0}}
        @media (prefers-reduced-motion: reduce){.poi-radar-sweep,.poi-radar-pulse{animation:none}}
        @media print{.poi-radar-sweep,.poi-radar-pulse{display:none}}
        .poi-range{background:rgba(255,255,255,.92);color:#0b2545;border:1px solid rgba(11,58,91,.35);box-shadow:0 1px 4px rgba(16,24,40,.18);padding:1px 7px;border-radius:999px;font:800 10.5px/1.5 Inter,Helvetica,Arial,sans-serif;letter-spacing:.02em}
        .poi-range-dark{background:rgba(4,19,26,.85);color:#c9fff1;border-color:rgba(111,243,208,.55);box-shadow:0 0 8px rgba(45,212,191,.35)}
        .poi-range:before{display:none}
      `}</style>
    </>
  );
}
