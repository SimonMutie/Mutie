import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { lastFix, onFix, type Fix } from './location';
import { store, hhmm } from '../api';

/**
 * The full-screen pop-up for a message from HQ: an alert, a roll call, or HQ's reply to an SOS. It shows who it's
 * from, when and how it reached this phone, the message, and, when HQ marked an area, a map of that area and of
 * where this phone is, with the distance and direction between them. With internet the map uses the Lens's
 * MapTiler basemap; without it (a shutdown, or an alert passed phone to phone) a drawn map shows the same thing,
 * worked out on the phone from its own GPS. It stays until the person answers it.
 */

export interface AlertPlace { lat: number; lon: number; radiusKm: number; label: string }
export interface HqMessage { id: number; kind: 'alert' | 'rollcall' | 'ack' | 'info'; body: string; created_at: number; place?: AlertPlace | null; via?: string }

/** An alert passed phone to phone carries its area at the end of the text: "\n@lat,lon,km[,label]". */
export function splitPlace(text: string): { body: string; place: AlertPlace | null } {
  const m = /\n@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+),(\d+(?:\.\d+)?)(?:,(.*))?$/.exec(text);
  if (!m) return { body: text, place: null };
  return { body: text.slice(0, m.index), place: { lat: +m[1], lon: +m[2], radiusKm: +m[3], label: m[4] || '' } };
}

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const compass = (deg: number) => POINTS[Math.round(deg / 45) % 8];
const km = (d: number) => (d < 1 ? `${Math.round(d * 1000)} m` : `${d < 10 ? d.toFixed(1) : Math.round(d)} km`);

const KIND = {
  alert: { tag: 'Alert from HQ', title: 'Warning', cls: 'k-alert', icon: '⚠' },
  rollcall: { tag: 'Roll call', title: 'Confirm your status now', cls: 'k-rollcall', icon: '☎' },
  ack: { tag: 'Message from HQ', title: 'HQ has your message', cls: 'k-ack', icon: '✓' },
  info: { tag: 'From HQ', title: 'Information', cls: 'k-ack', icon: 'i' },
} as const;

export function HqAlert({ a, more, onRead, onReply }: { a: HqMessage; more: number; onRead: () => void; onReply: (t: 'ok' | 'help') => void }) {
  const k = KIND[a.kind];
  const [fix, setFix] = useState<Fix | null>(lastFix());
  useEffect(() => { const off = onFix(setFix); return () => { off(); }; }, []);
  const place = a.place ?? null;
  const d = place && fix ? distanceKm(fix, place) : null;
  const inside = d != null && place ? d <= place.radiusKm : false;
  const edge = d != null && place ? d - place.radiusKm : null;

  return (
    <div className={`f-hq ${k.cls}${inside ? ' inside' : ''}`} role="alertdialog" aria-modal="true" aria-labelledby="hq-title" aria-describedby="hq-body">
      <div className="f-hq-band" aria-hidden="true" />
      <div className="f-hq-scroll">
        <header className="f-hq-head">
          <span className="f-hq-icon" aria-hidden="true">{k.icon}</span>
          <div>
            <p className="f-hq-tag">{k.tag}{more > 0 ? ` · ${more} more` : ''}</p>
            <p className="f-hq-meta">{hhmm(a.created_at)}{a.via ? ` · reached you by ${a.via}` : ''}</p>
          </div>
        </header>
        <h2 id="hq-title">{k.title}</h2>
        <p id="hq-body" className="f-hq-body">{a.body}</p>

        {place && (
          <section className="f-hq-area" aria-label="Area of the alert">
            {inside ? (
              <p className="f-hq-where danger">You are inside the alert area{place.label ? ` (${place.label})` : ''}. Move away if it is safe to.</p>
            ) : d != null && edge != null ? (
              <p className="f-hq-where">The area{place.label ? ` (${place.label})` : ''} is <b>{km(edge)}</b> from you, to the <b>{compass(bearing(fix!, place))}</b>.</p>
            ) : (
              <p className="f-hq-where">{place.label || 'Marked area'} · {place.radiusKm} km around. Waiting for your GPS to show how far it is.</p>
            )}
            <AreaMap place={place} fix={fix} />
            <p className="f-hq-foot">{place.lat.toFixed(4)}, {place.lon.toFixed(4)} · {place.radiusKm} km around{fix ? ` · you: ±${Math.round(fix.acc)} m` : ''}</p>
          </section>
        )}

        <div className="f-hq-actions">
          {a.kind === 'rollcall' ? (
            <>
              <button className="f-btn f-ok" onClick={() => { onRead(); onReply('ok'); }}>I’m safe — reply</button>
              <button className="f-btn f-help" onClick={() => { onRead(); onReply('help'); }}>I need help</button>
              <button className="f-btn f-ghost" onClick={onRead}>Close without replying</button>
            </>
          ) : (
            <button className="f-btn f-primary f-hq-ok" onClick={onRead}>I’ve read this</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** A real map when the phone has internet and the Lens's map key; a drawn one otherwise. */
function AreaMap({ place, fix }: { place: AlertPlace; fix: Fix | null }) {
  const key = store.get<string | null>('mapKey', null);
  const [tiles, setTiles] = useState(navigator.onLine && !!key);
  useEffect(() => {
    const on = () => setTiles(!!key), off = () => setTiles(false);
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  }, [key]);
  return tiles && key ? <TileMap place={place} fix={fix} mapKey={key} onFail={() => setTiles(false)} /> : <DrawnMap place={place} fix={fix} />;
}

function TileMap({ place, fix, mapKey, onFail }: { place: AlertPlace; fix: Fix | null; mapKey: string; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const me = useRef<L.CircleMarker | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: true, attributionControl: true });
    let errors = 0, loaded = 0;
    L.tileLayer(`https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${mapKey}`, {
      tileSize: 512, zoomOffset: -1, maxZoom: 19, crossOrigin: true,
      attribution: '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">&copy; MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">&copy; OpenStreetMap</a>',
    }).on('tileload', () => { loaded++; }).on('tileerror', () => { if (++errors >= 4 && !loaded) onFail(); }).addTo(m);
    L.circle([place.lat, place.lon], { radius: place.radiusKm * 1000, color: '#e8251a', weight: 2, fillOpacity: 0.18 }).addTo(m);
    L.circleMarker([place.lat, place.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#e8251a', fillOpacity: 1 }).addTo(m);
    m.setView([place.lat, place.lon], 13);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; me.current = null; fitted.current = false; };
  }, [place.lat, place.lon, place.radiusKm, mapKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Your position follows the GPS; the view takes in both you and the area once.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const area = L.latLng(place.lat, place.lon).toBounds(place.radiusKm * 2000);
    if (!fix) { if (!fitted.current) m.fitBounds(area.pad(0.2)); return; }
    if (!me.current) me.current = L.circleMarker([fix.lat, fix.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#2f66f0', fillOpacity: 1 }).bindTooltip('You', { permanent: true, direction: 'top', offset: [0, -8] }).addTo(m);
    else me.current.setLatLng([fix.lat, fix.lon]);
    if (!fitted.current) { m.fitBounds(area.extend([fix.lat, fix.lon]).pad(0.15), { maxZoom: 15 }); fitted.current = true; }
  }, [fix, place]);

  return <div ref={box} className="f-hq-map" role="img" aria-label="Map of the alert area and your position" />;
}

/** Works with no internet: the area and you, to scale, north up, with a scale bar. */
function DrawnMap({ place, fix }: { place: AlertPlace; fix: Fix | null }) {
  const W = 320, H = 220, pad = 26;
  // Local flat projection around the area, in km.
  const kx = 111.32 * Math.cos(rad(place.lat)), ky = 110.57;
  const you = fix ? { x: (fix.lon - place.lon) * kx, y: (fix.lat - place.lat) * ky } : null;
  const span = Math.max(place.radiusKm * 1.4, you ? Math.max(Math.abs(you.x), Math.abs(you.y)) * 1.15 : 0, 0.3);
  const s = Math.min((W / 2 - pad) / span, (H / 2 - pad) / span);
  const cx = W / 2, cy = H / 2;
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].find((v) => v * s >= 50) ?? 200;
  return (
    <svg className="f-hq-map drawn" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Drawn map of the alert area and your position">
      <defs><pattern id="hqgrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="currentColor" strokeOpacity=".08" /></pattern></defs>
      <rect width={W} height={H} fill="url(#hqgrid)" />
      <circle cx={cx} cy={cy} r={place.radiusKm * s} fill="#e8251a" fillOpacity=".2" stroke="#e8251a" strokeWidth="2" />
      <circle cx={cx} cy={cy} r="5" fill="#e8251a" stroke="#fff" strokeWidth="2" />
      {place.label && <text x={cx} y={cy - place.radiusKm * s - 6} textAnchor="middle" className="f-hq-svgtext">{place.label}</text>}
      {you && (
        <g>
          <line x1={cx} y1={cy} x2={cx + you.x * s} y2={cy - you.y * s} stroke="currentColor" strokeOpacity=".5" strokeDasharray="4 4" />
          <circle cx={cx + you.x * s} cy={cy - you.y * s} r="8" fill="#2f66f0" stroke="#fff" strokeWidth="3" />
          <text x={cx + you.x * s} y={cy - you.y * s - 13} textAnchor="middle" className="f-hq-svgtext">You</text>
        </g>
      )}
      <g transform={`translate(${W - 22},24)`}><path d="M0-12L6 6L0 2L-6 6Z" fill="currentColor" /><text y="18" textAnchor="middle" className="f-hq-svgtext">N</text></g>
      <g transform={`translate(12,${H - 14})`}><path d={`M0 0H${step * s}`} stroke="currentColor" strokeWidth="3" /><text x="0" y="-6" className="f-hq-svgtext">{km(step)}</text></g>
      <text x={W - 8} y={H - 8} textAnchor="end" className="f-hq-svgtext dim">Offline map from your GPS</text>
    </svg>
  );
}
