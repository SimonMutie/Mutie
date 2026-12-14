/**
 * A live copy of an on-screen visual: a standalone HTML page that shows the
 * same layout, colours and CSS motion (pulses, transitions, keyframe
 * animations) in the viewer's browser. Scripts are not copied, so a map or
 * globe appears as a still frame, and a canvas is copied as its current picture.
 *
 * Each element's computed style is written out as its own inline style, but
 * only the properties that differ from a fresh element in the same place, so
 * the copy stays small. Keyframes and ::before / ::after styles are copied too.
 */

const DROP = new Set(["SCRIPT", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED", "LINK", "STYLE", "META", "TITLE"]);

/** The computed style a fresh element of this tag would have in the same parent. */
function baselineFor(orig: Element): CSSStyleDeclaration | null {
  const parent = orig.parentElement;
  if (!parent) return null;
  const probe = document.createElement(orig.tagName);
  probe.setAttribute("aria-hidden", "true");
  probe.style.setProperty("display", "none");
  parent.appendChild(probe);
  try {
    return getComputedStyle(probe);
  } finally {
    probe.remove();
  }
}

/** Motion is left to the page's own CSS, so the copy plays it live. Copying
 *  these values would freeze a card mid-reveal (hidden or scaled to nothing). */
const MOTION = /^(transition|animation|transform|opacity|visibility|translate|scale|rotate|will-change)/;

/** Declarations for every property where `cs` differs from `base`, without motion. */
function diffDecls(cs: CSSStyleDeclaration, base: CSSStyleDeclaration | null): string[] {
  const out: string[] = [];
  for (let k = 0; k < cs.length; k++) {
    const prop = cs[k];
    if (MOTION.test(prop)) continue;
    const v = cs.getPropertyValue(prop);
    if (!base || base.getPropertyValue(prop) !== v) out.push(`${prop}:${v}`);
  }
  return out;
}

function keyframesCss(): string {
  let out = "";
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // a sheet from another origin cannot be read
    }
    for (const rule of Array.from(rules)) {
      if (rule.type === CSSRule.KEYFRAMES_RULE) out += rule.cssText + "\n";
    }
  }
  return out;
}

function stylesheetLinks(): string {
  return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .map((l) => `<link rel="stylesheet" href="${l.href}">`)
    .join("");
}

export interface LiveCopy {
  html: string;
  width: number;
  height: number;
}

/** Each timeline event's panel text, read by hovering its dot on the live page. */
async function eventDetails(el: HTMLElement): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const panel = el.querySelector<HTMLElement>(".vz-tl__detail");
  if (!panel) return out;
  for (const dot of Array.from(el.querySelectorAll<HTMLElement>(".vzt__dot"))) {
    const key = dot.getAttribute("aria-label") ?? "";
    if (!key) continue;
    dot.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
    out[key] = panel.innerHTML;
    dot.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
  }
  await new Promise((r) => setTimeout(r, 30));
  return out;
}

export async function buildLiveCopy(el: HTMLElement, paper: string): Promise<LiveCopy> {
  const details = await eventDetails(el);
  const dotKeys = Object.keys(details);
  const rect = el.getBoundingClientRect();
  const origs: HTMLElement[] = [el, ...Array.from(el.querySelectorAll<HTMLElement>("*"))];
  const clone = el.cloneNode(true) as HTMLElement;
  const copies: HTMLElement[] = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("*"))];
  let pseudo = "";

  origs.forEach((orig, i) => {
    const copy = copies[i];
    // A dashboard drawn in its own frame (the Kenya Election violence map) goes along as a static frame of the
    // same page: no scripts, links open in a new tab. Other frames are dropped below.
    if (orig.tagName === "IFRAME") {
      const doc = orig.getAttribute("srcdoc");
      if (doc) {
        const f = document.createElement("iframe");
        f.setAttribute("srcdoc", doc);
        f.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
        f.setAttribute("title", orig.getAttribute("title") ?? "");
        f.setAttribute("data-keep-frame", "");
        f.setAttribute("style", `display:block;width:100%;height:${orig.clientHeight}px;border:0`);
        copy.replaceWith(f);
        copies[i] = f;
      }
      return;
    }
    if (orig.tagName === "CANVAS") {
      try {
        const img = document.createElement("img");
        img.src = (orig as HTMLCanvasElement).toDataURL("image/png");
        img.width = orig.clientWidth;
        img.height = orig.clientHeight;
        copy.replaceWith(img);
        copies[i] = img;
      } catch {
        // A canvas the browser will not read (such as a map) stays empty.
      }
      return;
    }
    const base = baselineFor(orig);
    // The copy keeps its classes and its own inline styles; the linked page
    // CSS then gives the same state, and the same motion, as on screen.
    const decls = diffDecls(getComputedStyle(orig), base);
    const own = copy.getAttribute("style") ?? "";
    copy.setAttribute("style", [own, ...decls].filter(Boolean).join(";"));
    // A reveal ("is-in") is set after the page loads. The copy starts before it,
    // and a short script adds it, so the entrance plays in the viewer's browser.
    // Each dot and card names its event, so the copy's script can show its text.
    if (orig.classList.contains("vzt__dot")) {
      copy.setAttribute("data-ev", orig.getAttribute("aria-label") ?? "");
    } else if (orig.classList.contains("vzt__card")) {
      const title = orig.querySelector("b")?.textContent ?? "";
      const key = dotKeys.find((k) => k.endsWith(`: ${title}`));
      if (key) copy.setAttribute("data-ev", key);
    }
    if (copy.classList.contains("is-in")) {
      copy.classList.remove("is-in");
      copy.setAttribute("data-was-in", "");
    }
    const id = `lv${i}`;
    for (const ps of ["::before", "::after"] as const) {
      const cs = getComputedStyle(orig, ps);
      const content = cs.getPropertyValue("content");
      if (!content || content === "none" || content === "normal") continue;
      const pdecls = diffDecls(cs, null); // a pseudo-element has no fresh twin, so copy all of it
      pseudo += `[data-lv="${id}"]${ps}{${pdecls.join(";")}}\n`;
      copy.setAttribute("data-lv", id);
    }
  });

  // Drop anything that cannot run or does not belong in a standalone page.
  clone.querySelectorAll("*").forEach((n) => {
    if (n.hasAttribute("data-publish-skip") || (DROP.has(n.tagName) && !n.hasAttribute("data-keep-frame"))) n.remove();
  });

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${stylesheetLinks()}
<style>
html,body{margin:0;background:${paper};}
${keyframesCss()}
${pseudo}
</style></head>
<body><div style="width:${Math.round(rect.width)}px">${clone.outerHTML}</div>
<script>
(function () {
  var details = ${JSON.stringify(details).replace(/</g, "\\u003c")};
  requestAnimationFrame(function () { requestAnimationFrame(function () {
    document.querySelectorAll("[data-was-in]").forEach(function (e) { e.classList.add("is-in"); });
  }); });
  var panel = document.querySelector(".vz-tl__detail");
  function show(key) {
    if (!panel || !(key in details)) return;
    panel.innerHTML = details[key];
    document.querySelectorAll("[data-ev]").forEach(function (e) {
      e.classList.toggle("is-on", e.getAttribute("data-ev") === key);
    });
  }
  document.querySelectorAll("[data-ev]").forEach(function (e) {
    var key = e.getAttribute("data-ev");
    e.addEventListener("mouseenter", function () { show(key); });
    e.addEventListener("focus", function () { show(key); });
    e.addEventListener("click", function () { show(key); });
  });
})();
</script></body></html>`;

  return { html, width: Math.round(rect.width), height: Math.round(rect.height) };
}
