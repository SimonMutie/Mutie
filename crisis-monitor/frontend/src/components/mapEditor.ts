/**
 * Editing an AfrIntel map before it is downloaded: the map is an SVG, edited in place.
 *  - any text can be rewritten (double-click), resized and recoloured;
 *  - labels, callouts, the north arrow and scale, and anything added can be dragged; a callout's leader line
 *    follows its box (taskMap.ts tags callouts with data-callout, data-box and data-leader);
 *  - anything but the base map can be deleted;
 *  - notes, arrows, areas and pins can be added (tagged data-user).
 * Incident markers keep their place: they are where the incidents happened.
 */

const NS = "http://www.w3.org/2000/svg";

export type EditTool = "select" | "text" | "arrow" | "area" | "pin";

/** The point of the map under the pointer, in the map's own coordinates. */
export function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const m = svg.getScreenCTM();
  if (!m) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

const layerOf = (el: Element) => el.closest("[data-layer]")?.getAttribute("data-layer") ?? null;

/**
 * A town or start/end marker as one item: its dot and the label(s) drawn after it. Maps draw them as loose siblings,
 * so they are grouped the first time one is picked.
 */
function placeOf(target: Element): SVGGElement | null {
  const done = target.closest("[data-place]");
  if (done) return done as SVGGElement;
  let dot: Element | null = target.tagName.toLowerCase() === "circle" ? target : target;
  while (dot && dot.tagName.toLowerCase() !== "circle") dot = dot.previousElementSibling;
  if (!dot || !dot.parentNode) return null;
  const members = [dot];
  for (let n = dot.nextElementSibling; n && n.tagName.toLowerCase() === "text"; n = n.nextElementSibling) members.push(n);
  const g = document.createElementNS(NS, "g");
  g.setAttribute("data-place", "1");
  dot.parentNode.insertBefore(g, dot);
  for (const m of members) g.appendChild(m);
  return g;
}

/** What a click picks: a whole callout, an added item, a place (dot and name), an incident, the north arrow and
 *  scale, or the single element hit. */
export function pick(target: Element, svg: SVGSVGElement): SVGGraphicsElement | null {
  if (target === svg || !svg.contains(target)) return null;
  const user = target.closest("[data-user]");
  if (user) return user as SVGGraphicsElement;
  const callout = target.closest("[data-callout]");
  if (callout) return callout as SVGGraphicsElement;
  const layer = layerOf(target);
  if (layer === "towns" || layer === "endpoints") {
    const place = placeOf(target);
    if (place) return place;
  }
  if (target.tagName.toLowerCase() === "tspan") return target.closest("text") as SVGGraphicsElement;
  if (layerOf(target) === "furniture") return target.closest("[data-layer]") as SVGGraphicsElement;
  return target as SVGGraphicsElement;
}

export const isText = (el: Element | null): el is SVGTextElement => !!el && el.tagName.toLowerCase() === "text";

/** Whether an element can be moved: not the base map, the route, the grid or an incident marker. */
export function movable(el: Element): boolean {
  if (el.hasAttribute("data-user") || el.hasAttribute("data-callout") || el.hasAttribute("data-place") || el.getAttribute("data-layer") === "furniture") return true;
  if (layerOf(el) === "incidents") return true;
  if (!isText(el)) return false;
  return !["grid"].includes(layerOf(el) ?? "");
}

/** Whether an element can be deleted: anything but the map's background and frame. */
export function deletable(el: Element, svg: SVGSVGElement): boolean {
  return el !== svg && !((el.parentNode as Node | null) === svg && /^(rect|defs|clipPath)$/i.test(el.tagName));
}

/** The element's movement so far, kept on it. */
function offset(el: Element): { dx: number; dy: number } {
  return { dx: Number(el.getAttribute("data-dx") ?? 0), dy: Number(el.getAttribute("data-dy") ?? 0) };
}
function setOffset(el: Element, dx: number, dy: number) {
  if (!el.hasAttribute("data-t0")) el.setAttribute("data-t0", el.getAttribute("transform") ?? "");
  el.setAttribute("data-dx", String(Math.round(dx * 10) / 10));
  el.setAttribute("data-dy", String(Math.round(dy * 10) / 10));
  el.setAttribute("transform", `translate(${dx.toFixed(1)} ${dy.toFixed(1)}) ${el.getAttribute("data-t0")}`.trim());
}

/** The nearest point of a box's edge to a point. */
function nearestOnBox(px: number, py: number, x: number, y: number, w: number, h: number): [number, number] {
  const cx = Math.min(Math.max(px, x), x + w);
  const cy = Math.min(Math.max(py, y), y + h);
  if (cx !== px || cy !== py) return [cx, cy];
  const d = [px - x, x + w - px, py - y, y + h - py];
  const i = d.indexOf(Math.min(...d));
  return i === 0 ? [x, py] : i === 1 ? [x + w, py] : i === 2 ? [px, y] : [px, y + h];
}

/** Redraws a callout's leader: from its incident to the nearest point of its box, wherever either now is. */
function relead(callout: Element) {
  const box = callout.querySelector(":scope > [data-box]");
  if (!box) return;
  const { dx, dy } = offset(box);
  const ax = Number(callout.getAttribute("data-ax")), ay = Number(callout.getAttribute("data-ay"));
  const [ex, ey] = nearestOnBox(ax, ay, Number(box.getAttribute("data-bx")) + dx, Number(box.getAttribute("data-by")) + dy, Number(box.getAttribute("data-bw")), Number(box.getAttribute("data-bh")));
  callout.querySelectorAll(":scope > [data-leader]").forEach((l) => {
    l.setAttribute("x1", ax.toFixed(1));
    l.setAttribute("y1", ay.toFixed(1));
    l.setAttribute("x2", ex.toFixed(1));
    l.setAttribute("y2", ey.toFixed(1));
  });
  callout.querySelectorAll(":scope > [data-leader-end]").forEach((c) => {
    c.setAttribute("cx", ex.toFixed(1));
    c.setAttribute("cy", ey.toFixed(1));
  });
  // The ring around the incident.
  const ring = callout.querySelector(":scope > circle:not([data-leader-end])");
  ring?.setAttribute("cx", ax.toFixed(1));
  ring?.setAttribute("cy", ay.toFixed(1));
}

/** The centre of an element in the map's coordinates, before any move. */
function centre(el: SVGGraphicsElement): { x: number; y: number } {
  const b = el.getBBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Starts a move; the returned function takes the total movement and applies it. */
export function beginMove(el: SVGGraphicsElement): (dx: number, dy: number) => void {
  const box = el.hasAttribute("data-callout") ? el.querySelector<SVGGElement>(":scope > [data-box]") : null;
  const moving = box ?? el;
  const start = offset(moving);
  // An incident marker carries the callouts drawn for it: their ring and leader follow the marker.
  const anchored: { c: Element; ax: number; ay: number }[] = [];
  if (layerOf(el) === "incidents") {
    const c0 = centre(el);
    const at = { x: c0.x + start.dx, y: c0.y + start.dy };
    el.ownerSVGElement?.querySelectorAll("[data-callout]").forEach((c) => {
      const ax = Number(c.getAttribute("data-ax")), ay = Number(c.getAttribute("data-ay"));
      if (Math.abs(ax - at.x) < 2 && Math.abs(ay - at.y) < 2) anchored.push({ c, ax, ay });
    });
  }
  return (dx, dy) => {
    const nx = start.dx + dx, ny = start.dy + dy;
    setOffset(moving, nx, ny);
    if (box) relead(el);
    for (const a of anchored) {
      a.c.setAttribute("data-ax", (a.ax + dx).toFixed(1));
      a.c.setAttribute("data-ay", (a.ay + dy).toFixed(1));
      relead(a.c);
    }
  };
}

/** Whether an element is a marker that can be made bigger or smaller: a dot, a place, a pin, an incident. */
export function sizable(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "circle" || el.hasAttribute("data-place") || el.getAttribute("data-user") === "pin" || el.getAttribute("data-user") === "area" || (layerOf(el) === "incidents" && tag === "rect");
}

/** Makes a marker bigger or smaller about its centre. */
export function resizeShape(el: Element, factor: number) {
  const shapes = el.tagName.toLowerCase() === "g" ? [...el.querySelectorAll("circle, rect")] : [el];
  for (const sh of shapes) {
    if (sh.tagName.toLowerCase() === "circle") {
      sh.setAttribute("r", Math.max(1, Math.min(200, Number(sh.getAttribute("r")) * factor)).toFixed(2));
    } else {
      const x = Number(sh.getAttribute("x")), y = Number(sh.getAttribute("y")), w = Number(sh.getAttribute("width")), h = Number(sh.getAttribute("height"));
      const nw = Math.max(2, w * factor), nh = Math.max(2, h * factor);
      sh.setAttribute("x", (x + (w - nw) / 2).toFixed(2));
      sh.setAttribute("y", (y + (h - nh) / 2).toFixed(2));
      sh.setAttribute("width", nw.toFixed(2));
      sh.setAttribute("height", nh.toFixed(2));
    }
  }
}

/** The text to edit for a selected item: the text itself, or a place's name. */
export function labelOf(el: Element | null): SVGTextElement | null {
  if (!el) return null;
  if (isText(el)) return el;
  if (el.hasAttribute("data-place")) {
    const texts = el.querySelectorAll("text");
    return (texts[texts.length - 1] as SVGTextElement | undefined) ?? null;
  }
  return null;
}

/** The layer added items go into: on top of the map, below the title band and panel. */
function userLayer(svg: SVGSVGElement): SVGGElement {
  let g = svg.querySelector<SVGGElement>(':scope > g[data-layer="user"]');
  if (!g) {
    g = document.createElementNS(NS, "g");
    g.setAttribute("data-layer", "user");
    svg.appendChild(g);
  }
  return g;
}

function make<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export function addText(svg: SVGSVGElement, x: number, y: number, color: string, text = "New note"): SVGTextElement {
  const t = make("text", { "data-user": "text", x: x.toFixed(1), y: y.toFixed(1), "font-size": 16, "font-weight": 700, fill: color, stroke: "#ffffff", "stroke-width": 3.5, "paint-order": "stroke", "font-family": "Helvetica, Arial, sans-serif" });
  t.textContent = text;
  userLayer(svg).appendChild(t);
  return t;
}

export function addPin(svg: SVGSVGElement, x: number, y: number, color: string): SVGGElement {
  const g = make("g", { "data-user": "pin" });
  g.appendChild(make("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 12, fill: color, "fill-opacity": 0.18 }));
  g.appendChild(make("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 6.5, fill: color, stroke: "#ffffff", "stroke-width": 2 }));
  userLayer(svg).appendChild(g);
  return g;
}

/** An arrow being drawn: update() takes the end point. */
export function addArrow(svg: SVGSVGElement, x: number, y: number, color: string): { el: SVGGElement; update: (x2: number, y2: number) => void } {
  const g = make("g", { "data-user": "arrow" });
  const halo = make("line", { x1: x, y1: y, x2: x, y2: y, stroke: "#ffffff", "stroke-width": 6, "stroke-linecap": "round" });
  const line = make("line", { x1: x, y1: y, x2: x, y2: y, stroke: color, "stroke-width": 3, "stroke-linecap": "round" });
  const head = make("polygon", { points: "", fill: color, stroke: "#ffffff", "stroke-width": 1 });
  g.append(halo, line, head);
  userLayer(svg).appendChild(g);
  const update = (x2: number, y2: number) => {
    const a = Math.atan2(y2 - y, x2 - x), L = 16, W = 8;
    const bx = x2 - L * Math.cos(a), by = y2 - L * Math.sin(a);
    for (const l of [halo, line]) {
      l.setAttribute("x2", bx.toFixed(1));
      l.setAttribute("y2", by.toFixed(1));
    }
    head.setAttribute("points", [[x2, y2], [bx + W * Math.sin(a), by - W * Math.cos(a)], [bx - W * Math.sin(a), by + W * Math.cos(a)]].map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" "));
  };
  return { el: g, update };
}

/** An area being drawn: update() takes a point on its edge. */
export function addArea(svg: SVGSVGElement, x: number, y: number, color: string): { el: SVGCircleElement; update: (x2: number, y2: number) => void } {
  const c = make("circle", { "data-user": "area", cx: x.toFixed(1), cy: y.toFixed(1), r: 1, fill: color, "fill-opacity": 0.14, stroke: color, "stroke-width": 2.5, "stroke-dasharray": "8 5" });
  userLayer(svg).appendChild(c);
  return { el: c, update: (x2, y2) => c.setAttribute("r", Math.max(1, Math.hypot(x2 - x, y2 - y)).toFixed(1)) };
}

/** Whether a drawn item came out too small to keep (a click rather than a drag). */
export function tooSmall(el: Element): boolean {
  if (el.tagName.toLowerCase() === "circle") return Number(el.getAttribute("r")) < 6;
  const l = el.querySelector("line");
  return !!l && Math.hypot(Number(l.getAttribute("x2")) - Number(l.getAttribute("x1")), Number(l.getAttribute("y2")) - Number(l.getAttribute("y1"))) < 8;
}

/** The colour an element shows: a text's or shape's fill, or a line's stroke. */
export function colorOf(el: Element): string {
  const prim = el.hasAttribute("data-user") && el.tagName.toLowerCase() === "g" ? el.querySelector("line[stroke]:not([stroke='#ffffff']), circle[fill]:not([fill='#ffffff'])") ?? el : el;
  const fill = prim.getAttribute("fill");
  const v = fill && fill !== "none" && !prim.tagName.toLowerCase().startsWith("line") ? fill : prim.getAttribute("stroke") ?? "#14213d";
  return /^#[0-9a-f]{6}$/i.test(v) ? v : "#14213d";
}

/** Recolours an element: its fill, and its stroke when the stroke is the colour (not a white halo). */
export function recolor(el: Element, color: string) {
  const parts = el.tagName.toLowerCase() === "g" ? [...el.querySelectorAll("*")] : [el];
  for (const p of parts) {
    const fill = p.getAttribute("fill"), stroke = p.getAttribute("stroke");
    if (fill && fill !== "none" && fill.toLowerCase() !== "#ffffff") p.setAttribute("fill", color);
    if (stroke && stroke !== "none" && stroke.toLowerCase() !== "#ffffff") p.setAttribute("stroke", color);
  }
}

export function resizeText(el: SVGTextElement, by: number) {
  const s = Number(el.getAttribute("font-size") ?? 12);
  el.setAttribute("font-size", String(Math.max(6, Math.min(80, Math.round((s + by) * 10) / 10))));
}

/** The map as it should be saved or downloaded: full size, without the editor's bookkeeping. */
export function serializeMap(svg: SVGSVGElement, width: string | null, height: string | null): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  if (width && height) {
    copy.setAttribute("width", width);
    copy.setAttribute("height", height);
  }
  copy.removeAttribute("style");
  return new XMLSerializer().serializeToString(copy);
}
