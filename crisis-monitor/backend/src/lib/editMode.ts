/**
 * Editing on the report itself (14 Dec 2026): when a report page is drawn for editing, every written part carries
 * data-edit="<path>" (click and type), every level, confidence or trend chip data-cycle="<path>" (click to change), and
 * every section, article and region that can be moved data-move="<kind>:<key>" (▲▼ handles). This script, added only
 * to the editing copy, turns those on and, on Save, posts the changes to the Lens page that holds the report, which
 * saves them. The published page, the shared link and the PDF never carry it.
 */

/**
 * A section opener's kicker, title and lead, as the analyst left them (headings.<id>.<part>) or as written, each
 * editable; a part they emptied is dropped (an emptied title falls back to the written one). data-orig lets the
 * editor skip a part left as written, so a live figure in it (days to go) keeps updating.
 */
export type Headings = Record<string, { kicker?: string; title?: string; lead?: string }>;
export function headingParts(on: boolean, h: Headings | undefined, id: string, kicker: string, title: string, lead: string) {
  const o = h?.[id] ?? {};
  const strip = (x: string) => x.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const e = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const part = (k: "kicker" | "title" | "lead", dflt: string) => {
    const over = o[k];
    const html = over != null && !(k === "title" && !over.trim()) ? e(over) : dflt;
    const at = on ? ` data-edit="headings.${e(id)}.${k}"${over == null ? ` data-orig="${e(strip(dflt))}"` : ""}` : "";
    return { html, at, show: on || !!(over != null ? over.trim() || (k === "title" ? dflt : "") : dflt) };
  };
  return { kicker: part("kicker", kicker), title: part("title", title), lead: part("lead", lead) };
}

/**
 * A section the analyst hid, as readers get it: its heading, with a button to open it; closed to begin with,
 * in the published page and in the PDF (where only the heading prints).
 */
export function collapsedSection(html: string): string {
  const open = html.indexOf(">") + 1;
  const end = html.indexOf("</header>");
  if (!html.startsWith("<section") || end < 0) return html;
  const tag = html.slice(0, open).replace(/class="/, 'class="sechid ');
  const header = html.slice(open, end + 9);
  const rest = html.slice(end + 9).replace(/<\/section>\s*$/, "");
  return `${tag}<details class="secfold"><summary>${header}<span class="secshow"><span class="fs">Show this section ▼</span><span class="fh">Hide ▲</span></span></summary>${rest}</details></section>`;
}

export const SECFOLD_CSS = `.secfold>summary{list-style:none;cursor:pointer;position:relative}.secfold>summary::-webkit-details-marker{display:none}
.secshow{display:inline-flex;margin:4px 0 0;font:700 12px/1 var(--sans,Inter,sans-serif);color:var(--navy,#0f2342);border:1px solid var(--rule,#dfe3ea);border-radius:999px;padding:7px 14px;background:#fff}
.secfold>summary:hover .secshow{background:var(--navy,#0f2342);color:#fff}.secfold[open] .fs,.secfold:not([open]) .fh{display:none}
.sechid .secfold:not([open])>summary .op{opacity:.75;margin-bottom:0}
@media print{.secshow{display:none}.sechid .secfold:not([open])>summary:after{content:"Collapsed in this edition; open it in the online version.";display:block;font:italic 12px/1.4 var(--sans,Inter,sans-serif);color:#64748b;margin-top:4px}}`;

/** Applies the heading parts and the deleted sections of a page save to a report's content (both kinds of report). */
export function applySectionEdits<T extends { headings?: Headings; hiddenSections?: string[] }>(c: T, e: { paths?: Record<string, string>; hidden?: string[] }, known: (id: string) => boolean): T {
  const out = { ...c };
  for (const [path, raw] of Object.entries(e.paths ?? {})) {
    const k = path.split(".");
    if (k[0] !== "headings" || k.length !== 3 || !["kicker", "title", "lead"].includes(k[2]) || !known(k[1])) continue;
    const h = { ...(out.headings ?? {}) };
    h[k[1]] = { ...(h[k[1]] ?? {}), [k[2]]: String(raw).replace(/\u00a0/g, " ").trim().slice(0, 600) };
    out.headings = h;
  }
  if (e.hidden) out.hiddenSections = e.hidden.filter(known).slice(0, 40);
  return out;
}

export const attr = (on: boolean) => ({
  edit: (path: string) => (on ? ` data-edit="${path}"` : ""),
  cycle: (path: string, value: string, opts: string[], show?: string[], colors?: string[], suffix = "") =>
    on ? ` data-cycle="${path}" data-value="${value}" data-opts="${opts.join("|")}"${show ? ` data-show="${show.join("|")}"` : ""}${colors ? ` data-colors="${colors.join("|")}"` : ""}${suffix ? ` data-suffix="${suffix}"` : ""}` : "",
  move: (key: string) => (on ? ` data-move="${key}"` : ""),
});

export const EDIT_CSS = `
body.editing{padding-top:58px}
.edbar{position:fixed;top:0;left:0;right:0;z-index:99;display:flex;gap:12px;align-items:center;padding:10px 18px;background:#0d1b2a;color:#e6edf6;font:13px Inter,system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35);border-bottom:2px solid #c9a227}
.edbar b{color:#c9a227;letter-spacing:.14em;text-transform:uppercase;font-size:11px}.edbar span{flex:1;color:#9fb2c8;font-size:12px}
.edbar button{font:inherit;font-weight:700;border-radius:6px;padding:7px 14px;cursor:pointer;border:1px solid rgba(255,255,255,.25);background:transparent;color:#fff}.edbar button.pri{background:#c9a227;border-color:#c9a227;color:#0d1b2a}
.editing [data-edit]{outline:1px dashed rgba(29,78,216,.45);outline-offset:3px;border-radius:2px;cursor:text;min-height:1em}
.editing [data-edit]:hover{outline-color:#1d4ed8;background:rgba(29,78,216,.04)}
.editing [data-edit]:focus{outline:2px solid #c9a227;background:#fffdf3;color:#17202b}
.editing [data-edit]:empty:before{content:"Type here…";color:#9aa4b1;font-style:italic}
.editing [data-edit]:empty{display:inline-block;min-width:14em}
.editing [data-cycle]{cursor:pointer;outline:1px dashed rgba(201,162,39,.8);outline-offset:3px}.editing [data-cycle]:hover{outline-style:solid}
.editing article.edgone>:not(.edmv),.editing section.edgone>:not(.edmv){opacity:.35;filter:grayscale(1)}.editing section.edgone h2{text-decoration:line-through}.editing article.edgone h3{text-decoration:line-through}.edmv .eddel{color:#b42318!important;width:auto!important;padding:0 8px!important}
.editing [data-move]{position:relative;outline:1px dashed transparent;transition:outline-color .15s}.editing [data-move]:hover{outline-color:rgba(201,162,39,.6)}
.edmv{position:absolute;top:8px;right:8px;z-index:20;display:flex;gap:4px}.edmv button{width:30px;height:28px;border-radius:6px;border:1px solid #c9a227;background:#0d1b2a;color:#f3d77a;font-size:13px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25)}.edmv button:hover{background:#c9a227;color:#0d1b2a}
.edmv i{font:700 10px Inter,system-ui,sans-serif;letter-spacing:.12em;color:#8a6d00;background:#fff8e6;border:1px solid #e9d48a;border-radius:6px;padding:6px 8px;font-style:normal;text-transform:uppercase}
.editing .rv,.editing .pop,.editing .barx,.editing .grow{animation:none!important}
.edmoved{animation:edflash 1s ease-out}
.editing [data-ev]{cursor:pointer}.editing [data-ev].edgone{opacity:.12}.editing tr.edgone td{opacity:.4;text-decoration:line-through}.editing tr.edgone td:last-child{opacity:1;text-decoration:none}
.edrm{width:28px;height:26px;border-radius:6px;border:1px solid #d9a3a3;background:#fff5f5;color:#b42318;font-weight:800;cursor:pointer}.edrm:hover{background:#b42318;color:#fff}tr.edgone .edrm{background:#3f8f5f;border-color:#3f8f5f;color:#fff}
.edcount{color:#f3d77a!important;flex:none!important;font-weight:700}@keyframes edflash{from{box-shadow:0 0 0 4px #c9a227}}
`;

export const EDIT_SCRIPT = `
(function(){
  var bar=document.createElement('div');bar.className='edbar';
  bar.innerHTML='<b>Editing</b><span>Click any outlined text and type · click a level, confidence or trend chip to change it · ▲▼ move sections, articles and regions · empty a paragraph to remove it</span><button data-a="cancel">Cancel</button><button data-a="save" class="pri">Save &amp; republish</button>';
  document.body.appendChild(bar);document.body.classList.add('editing');
  document.querySelectorAll('[data-edit]').forEach(function(el){
    el.setAttribute('contenteditable','plaintext-only');
    if(el.contentEditable!=='plaintext-only')el.setAttribute('contenteditable','true');
    el.spellcheck=true;
    el.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();});
    el.addEventListener('keydown',function(e){if(e.key==='Enter'&&el.tagName!=='P'&&el.tagName!=='LI'){e.preventDefault();}});
    el.addEventListener('paste',function(e){e.preventDefault();var t=(e.clipboardData||window.clipboardData).getData('text');document.execCommand('insertText',false,t);});
  });
  document.querySelectorAll('[data-cycle]').forEach(function(el){
    el.addEventListener('click',function(e){
      e.preventDefault();e.stopPropagation();
      var o=el.dataset.opts.split('|'),show=(el.dataset.show||el.dataset.opts).split('|'),cols=el.dataset.colors?el.dataset.colors.split('|'):null;
      var i=(o.indexOf(el.dataset.value)+1)%o.length;el.dataset.value=o[i];
      el.textContent=show[i]+(el.dataset.suffix||'');
      if(cols){el.style.setProperty('--l',cols[i]);el.style.setProperty('--c',cols[i]);el.style.setProperty('--d',cols[i]);var box=el.closest('[style*="--d"]');if(box&&box!==el)box.style.setProperty('--d',cols[i]);}
    });
  });
  var label={sec:'section',art:'article',reg:'region',sto:'storyline'};
  document.querySelectorAll('[data-move]').forEach(function(el){
    var kind=el.dataset.move.split(':')[0];
    var h=document.createElement('div');h.className='edmv';
    h.innerHTML='<i>Move '+(label[kind]||'')+'</i><button title="Move up">▲</button><button title="Move down">▼</button>'+(kind==='art'||kind==='sec'?'<button class="eddel" title="Delete this '+label[kind]+'">'+(el.classList.contains('edgone')?'↺ Restore':'✕ Delete')+'</button>':'');
    var b=h.querySelectorAll('button');
    // Articles can be deleted: struck through until saved, restored with a second click.
    // Articles and sections can be deleted: greyed until saved, restored with a second click. A section deleted
    // earlier comes back greyed, so it can be restored.
    if(b[2])b[2].onclick=function(e){e.preventDefault();var on=!el.classList.contains('edgone');el.classList.toggle('edgone',on);b[2].textContent=on?'↺ Restore':'✕ Delete';b[2].title=on?'Keep this '+label[kind]:'Delete this '+label[kind];var a=document.querySelectorAll('[data-move^="art:"].edgone').length,sct=document.querySelectorAll('[data-move^="sec:"].edgone').length;renum();artCount.textContent=[a?a+' article'+(a===1?'':'s'):'',sct?sct+' section'+(sct===1?'':'s'):''].filter(Boolean).join(' and ')+(a||sct?' deleted':'');};
    function sib(dir){var s=dir<0?el.previousElementSibling:el.nextElementSibling;while(s&&!(s.dataset&&s.dataset.move&&s.dataset.move.split(':')[0]===kind))s=dir<0?s.previousElementSibling:s.nextElementSibling;return s;}
    b[0].onclick=function(e){e.preventDefault();var s=sib(-1);if(s){s.parentNode.insertBefore(el,s);flash();renum();}};
    b[1].onclick=function(e){e.preventDefault();var s=sib(1);if(s){s.parentNode.insertBefore(el,s.nextSibling);flash();renum();}};
    function flash(){el.classList.remove('edmoved');void el.offsetWidth;el.classList.add('edmoved');el.scrollIntoView({block:'nearest',behavior:'smooth'});}
    el.insertBefore(h,el.firstChild);
  });
  var artCount=document.createElement('span');artCount.className='edcount';bar.insertBefore(artCount,bar.querySelector('button'));
  // Points dragged on a chart (the risk quadrant): the new place is written into the point x and y fields, or kept
  // for the save when the page has none. The svg data-frame gives the plot edges (left, right, top, bottom).
  // Figures set into text: place them left, right or full width; drag the corner to resize. Sent with the save.
  document.querySelectorAll('[data-fig]').forEach(function(f){
    var t=document.createElement('div');t.className='edfig';
    t.innerHTML='<button data-p="left" title="Text wraps on the right">◧</button><button data-p="full" title="Full width">▭</button><button data-p="right" title="Text wraps on the left">◨</button><i>drag the corner to resize</i>';
    f.insertBefore(t,f.firstChild);
    function mark(){t.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.dataset.p===f.dataset.place);});}
    t.querySelectorAll('button').forEach(function(b){b.onclick=function(e){e.preventDefault();f.dataset.place=b.dataset.p;if(b.dataset.p==='full')f.style.width='';mark();};});
    mark();
  });
  // Section numbers follow the order on the page as it is edited; a deleted section loses its number.
  function renum(){var n=0;document.querySelectorAll('.op .no').forEach(function(no){if(!/^\\d+$/.test(no.dataset.n||no.textContent.trim()))return;no.dataset.n=no.dataset.n||no.textContent.trim();var gone=no.closest('.edgone');no.textContent=gone?'—':String(++n).padStart(2,'0');});}
  var drags={};
  document.querySelectorAll('svg [data-drag]').forEach(function(g){
    var svg=g.ownerSVGElement;var fr=(svg&&svg.dataset.frame||'').split(',').map(Number);if(fr.length<4)return;
    g.addEventListener('pointerdown',function(e){
      e.preventDefault();e.stopPropagation();
      var pt=svg.createSVGPoint();
      function loc(ev){pt.x=ev.clientX;pt.y=ev.clientY;return pt.matrixTransform(svg.getScreenCTM().inverse());}
      var s0=loc(e),bx=Number(g.dataset.x),by=Number(g.dataset.y),nx=bx,ny=by,moved=false;
      try{g.setPointerCapture(e.pointerId);}catch(err){}
      function mv(ev){var p=loc(ev);nx=Math.max(fr[0],Math.min(fr[1],bx+p.x-s0.x));ny=Math.max(fr[2],Math.min(fr[3],by+p.y-s0.y));moved=true;g.setAttribute('transform','translate('+(nx-bx)+' '+(ny-by)+')');}
      function up(){
        g.removeEventListener('pointermove',mv);g.removeEventListener('pointerup',up);if(!moved)return;
        var vx=((nx-fr[0])/(fr[1]-fr[0])*10).toFixed(1),vy=((fr[3]-ny)/(fr[3]-fr[2])*10).toFixed(1),k=g.dataset.drag;
        [['x',vx],['y',vy]].forEach(function(a){var el=document.querySelector('[data-edit="'+k+'.'+a[0]+'"]');if(el)el.textContent=a[1];else drags[k+'.'+a[0]]=a[1];});
        g.classList.add('edmoved');
      }
      g.addEventListener('pointermove',mv);g.addEventListener('pointerup',up);
    });
  });
  // Incidents the analyst removes: the dot fades, the log row is struck through; saved with the rest.
  var removed={};
  var count=document.createElement('span');count.className='edcount';
  function toggle(id){
    removed[id]=!removed[id];
    document.querySelectorAll('[data-ev="'+id+'"],[data-evrow="'+id+'"]').forEach(function(n){n.classList.toggle('edgone',!!removed[id]);});
    document.querySelectorAll('[data-remove="'+id+'"]').forEach(function(b){b.textContent=removed[id]?'↺':'✕';b.title=removed[id]?'Keep it':'Remove it';});
    var n=Object.keys(removed).filter(function(k){return removed[k];}).length;
    count.textContent=n?n+' to remove':'';
  }
  document.querySelectorAll('[data-ev]').forEach(function(el){el.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();toggle(el.dataset.ev);});});
  document.querySelectorAll('[data-remove]').forEach(function(el){el.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();toggle(el.dataset.remove);});});
  if(document.querySelector('[data-ev],[data-remove]')){bar.querySelector('span').textContent+=' · click a dot or ✕ in the incident log to remove an incident';bar.insertBefore(count,bar.querySelector('button'));}
  bar.addEventListener('click',function(e){
    var a=e.target&&e.target.dataset&&e.target.dataset.a;if(!a)return;
    if(a==='cancel'){parent.postMessage({type:'lens-edit-cancel'},'*');return;}
    var edits={},cycles={},order={};
    document.querySelectorAll('[data-edit]').forEach(function(el){var v=(el.innerText||'').replace(/\\u00a0/g,' ').trim();if(el.dataset.orig!=null&&v===el.dataset.orig.replace(/\\s+/g,' ').trim())return;edits[el.dataset.edit]=v;});
    Object.keys(drags).forEach(function(k){edits[k]=drags[k];});
    document.querySelectorAll('[data-cycle]').forEach(function(el){cycles[el.dataset.cycle]=el.dataset.value;});
    var dropped=[],hidden=[],figs={};
    document.querySelectorAll('[data-fig]').forEach(function(f){var p=f.parentElement&&f.parentElement.clientWidth||1;figs[f.dataset.fig]={place:f.dataset.place||'right',width:f.dataset.place==='full'?100:Math.round(f.offsetWidth/p*100)};});
    document.querySelectorAll('[data-move]').forEach(function(el){var m=el.dataset.move,k=m.split(':')[0],v=m.slice(k.length+1);if(k==='art'&&el.classList.contains('edgone')){dropped.push(v);return;}if(k==='sec'&&el.classList.contains('edgone'))hidden.push(v);(order[k]=order[k]||[]).push(v);});
    e.target.textContent='Saving…';e.target.disabled=true;
    parent.postMessage({type:'lens-edit-save',edits:edits,cycles:cycles,order:order,dropped:dropped,hidden:hidden,figs:figs,removed:Object.keys(removed).filter(function(k){return removed[k];})},'*');
  });
  window.addEventListener('message',function(e){
    if(!e.data||e.data.type!=='lens-edit-failed')return;
    var b=bar.querySelector('[data-a="save"]');b.disabled=false;b.textContent='Save & republish';
    bar.querySelector('span').textContent='Not saved: '+(e.data.why||'try again')+'. Your changes are still here.';
  });
})();
`;

/** Adds the editing bar and script to a page drawn for editing. */
export const withEditing = (html: string) => html.replace("</head>", `<style>${EDIT_CSS}</style></head>`).replace("</body>", `<script>${EDIT_SCRIPT}</script></body>`);
