// Shared runtime for the console concept pages: tooltip, panels, live loop, and the chart
// builders both pages use. Loaded with defer after d3, so the DOM and d3 are both ready.
// innerHTML is only ever fed this page's own synthetic data. If real data is wired in, switch
// those paths to textContent / d3 .text() first.

const pct = d3.format(".1f");
const int = d3.format(",");
const hms = d3.timeFormat("%H:%M:%S");
const hm = d3.timeFormat("%H:%M");

/* ---------- Seeded randomness so every load tells the same story ---------- */
const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

/* ---------- Tooltip ---------- */
const tip = document.getElementById("tip");
const showTip = (e, html) => {
  tip.innerHTML = html; tip.style.opacity = 1;
  const r = tip.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
  tip.style.left = x + "px"; tip.style.top = y + "px";
};
const hideTip = () => (tip.style.opacity = 0);

/* ---------- Panels ----------
   A panel is <section class="panel" id=…><header>…<button class="tbtn">Table</button></header><div class="body"></div></section>.
   draw(root, w, h) paints the chart into the body; tableFn() returns [head, rows] for the table twin. */
const panels = [];

const tableHTML = (head, rows) =>
  `<table><thead><tr>${head.map((h, i) => `<th class="${i ? "num" : ""}">${h}</th>`).join("")}</tr></thead><tbody>` +
  rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? "num" : ""}">${c}</td>`).join("")}</tr>`).join("") +
  `</tbody></table>`;

function render(p, force) {
  if (!p.w || !p.h) return;
  // Don't repaint under the pointer: the tooltip would lose its mark. It catches up on pointerleave.
  if (!force && p.body.matches(":hover")) return;
  if (p.el.classList.contains("as-table")) { p.body.innerHTML = tableHTML(...p.tableFn()); return; }
  p.body.innerHTML = "";
  p.draw(d3.select(p.body), p.w, p.h);
}

function panel(id, draw, tableFn) {
  const el = document.getElementById(id), body = el.querySelector(".body");
  const p = { el, body, draw, tableFn, w: 0, h: 0 };
  const btn = el.querySelector(".tbtn");
  if (btn) btn.addEventListener("click", () => {
    const on = el.classList.toggle("as-table");
    btn.textContent = on ? "Chart" : "Table";
    btn.setAttribute("aria-pressed", on);
    render(p, true);
  });
  new ResizeObserver(([e]) => {
    p.w = Math.floor(e.contentRect.width); p.h = Math.floor(e.contentRect.height);
    render(p, true);
  }).observe(body);
  body.addEventListener("pointerleave", () => { hideTip(); render(p, true); });
  panels.push(p);
}

/* ---------- Live loop (pausable: WCAG 2.2.2 requires it for auto-updating content) ---------- */
let paused = false;
const pauseBtn = document.getElementById("pause");
pauseBtn.addEventListener("click", () => {
  paused = !paused;
  document.body.classList.toggle("paused", paused);
  pauseBtn.setAttribute("aria-pressed", paused);
  pauseBtn.textContent = paused ? "Resume" : "Pause";
  document.getElementById("live-label").textContent = paused ? "Paused" : "Live";
});

function live(ms, tick) {
  setInterval(() => {
    if (paused || document.hidden) return;
    tick();
    panels.forEach(p => render(p));
  }, ms);
}

const setText = (id, v) => { const el = document.getElementById(id); if (el.textContent !== String(v)) el.textContent = v; };
const setHTML = (id, v) => { const el = document.getElementById(id); if (el.innerHTML !== v) el.innerHTML = v; };

/* ---------- Status vocabulary: icon + word, never colour alone ---------- */
const LEVEL = {
  crit: ["✕", "CRIT", "ic-crit"], warn: ["▲", "WARN", "ic-warn"],
  ok: ["✓", "OK", "ic-ok"], info: ["●", "INFO", "ic-info"],
};
const chip = (level, label, value) =>
  `<span class="${LEVEL[level][2]}" aria-hidden="true">${LEVEL[level][0]}</span>${label}<b>${value}</b>`;

/* ---------- Event log ---------- */
function logList(root, events, h) {
  const shown = events.slice(0, Math.max(1, Math.ceil(h / 20)));
  const ol = root.append("ol").attr("class", "log").attr("aria-label", "Event log, newest first");
  const li = ol.selectAll("li").data(shown).join("li").classed("fresh", d => d.fresh);
  li.append("time").text(d => hms(d.t));
  li.append("span").attr("class", "lvl")
    .html(d => `<span class="${LEVEL[d.level][2]}" aria-hidden="true">${LEVEL[d.level][0]}</span> ${LEVEL[d.level][1]}`);
  li.append("span").attr("class", "msg").attr("title", d => d.msg).text(d => d.msg);
  // Wrapped messages vary in height: drop rows that would be cut off at the panel's bottom edge.
  li.each(function () { if (this.offsetTop + this.offsetHeight > h) this.remove(); });
  events.forEach(e => (e.fresh = false));
}

/* ---------- Line chart: one primary series (accent), optional context series, target, event marker ---------- */
function lineChart(root, w, h, o) {
  const m = { t: 14, r: 56, b: 20, l: 40, ...o.m };
  const primary = o.series[o.series.length - 1];
  const x = d3.scaleTime(o.xDomain, [m.l, w - m.r]);
  const y = d3.scaleLinear(o.yDomain, [h - m.b, m.t]);
  const svg = root.append("svg").attr("width", w).attr("height", h).attr("role", "img").attr("aria-label", o.label);

  const yt = o.yTicks || y.ticks(Math.max(2, Math.min(5, Math.floor(h / 45))));
  svg.append("g").selectAll("line").data(yt).join("line").attr("class", "gridline")
    .attr("x1", m.l).attr("x2", w - m.r).attr("y1", y).attr("y2", y);
  svg.append("g").selectAll("text").data(yt).join("text")
    .attr("x", m.l - 6).attr("y", d => y(d) + 4).attr("text-anchor", "end").text(o.yFmt);
  svg.append("g").selectAll("text").data(o.xTicks || x.ticks(Math.max(2, Math.floor((w - m.l - m.r) / 90)))).join("text")
    .attr("x", x).attr("y", h - m.b + 15).attr("text-anchor", "middle").text(o.xFmt);

  if (o.mark) {
    svg.append("line").attr("class", "baseline").attr("x1", x(o.mark.x)).attr("x2", x(o.mark.x)).attr("y1", m.t - 4).attr("y2", h - m.b);
    svg.append("text").attr("class", "ink").attr("x", x(o.mark.x) + (o.mark.anchor === "end" ? -5 : 5)).attr("y", m.t + 6)
      .attr("text-anchor", o.mark.anchor || "start").text(o.mark.label);
  }
  if (o.target) {
    svg.append("line").attr("class", "target").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(o.target.v)).attr("y2", y(o.target.v));
    svg.append("text").attr("x", w - m.r + 6).attr("y", y(o.target.v) + 4).text(o.target.label);
  }

  const line = d3.line(d => x(d.t), d => y(d.v)).defined(d => d.v != null);
  o.series.forEach(s => svg.append("path").attr("class", s.cls).attr("d", line(s.values)));

  if (o.extra) o.extra(svg, x, y);   // page-specific annotations
  const last = primary.values.at(-1);
  svg.append("circle").attr("class", "dot").attr("r", 4.5).attr("cx", x(last.t)).attr("cy", y(last.v));
  if (o.endFmt) {
    const lx = x(last.t) + 8, room = w - lx;
    svg.append("text").attr("class", "strong").attr("x", room > 40 ? lx : x(last.t) - 8).attr("y", y(last.v) - 8)
      .attr("text-anchor", room > 40 ? "start" : "end").text(o.endFmt(last.v));
  }

  const cross = svg.append("line").attr("class", "crosshair").attr("y1", m.t).attr("y2", h - m.b).style("opacity", 0);
  const hover = svg.append("circle").attr("class", "dot").attr("r", 4.5).style("opacity", 0);
  const bisect = d3.bisector(d => d.t).center;
  svg.append("rect").attr("class", "hit").attr("x", m.l).attr("y", m.t).attr("width", Math.max(0, w - m.l - m.r)).attr("height", Math.max(0, h - m.t - m.b))
    .on("pointermove", e => {
      const i = bisect(primary.values, x.invert(d3.pointer(e)[0])), d = primary.values[i];
      if (!d) return;
      cross.attr("x1", x(d.t)).attr("x2", x(d.t)).style("opacity", 1);
      hover.attr("cx", x(d.t)).attr("cy", y(d.v)).style("opacity", 1);
      showTip(e, o.tip(d, i));
    })
    .on("pointerleave", () => { cross.style("opacity", 0); hover.style("opacity", 0); hideTip(); });
}

/* ---------- Bar list: label | bar | value on one line, rows shrink to fit the panel ---------- */
function barList(root, w, h, rows, o = {}) {
  // Roomy panels stack label-over-bar (full-width bars, nothing truncated); tight ones go single-line.
  const row = Math.min(46, h / rows.length), stacked = row >= 38;
  const labelW = stacked ? 0 : o.labelW ?? Math.min(150, Math.round(w * .4)), valW = stacked ? 0 : o.valW ?? 96;
  const bh = stacked ? 8 : Math.min(10, row * .42);
  const x = d3.scaleLinear([0, o.max ?? d3.max(rows, r => r.value)], [0, Math.max(10, w - labelW - valW - 10)]);
  const textY = stacked ? 14 : row / 2 + 4, barY = stacked ? 21 : row / 2 - bh / 2;
  const svg = root.append("svg").attr("width", w).attr("height", rows.length * row).attr("role", "img").attr("aria-label", o.label);
  const g = svg.selectAll("g").data(rows).join("g").attr("transform", (d, i) => `translate(0,${i * row})`)
    .on("pointermove", (e, d) => o.tip && showTip(e, o.tip(d)))
    .on("pointerleave", hideTip);
  g.append("rect").attr("class", "row-hit").attr("width", w).attr("height", row);
  g.append("text").attr("class", d => d.labelCls || "ink").attr("y", textY).text(d => d.label);
  g.append("rect").attr("class", d => d.cls).attr("x", labelW).attr("y", barY).attr("height", bh).attr("rx", 2)
    .attr("width", d => Math.max(2, x(d.value)));
  g.append("text").attr("x", w).attr("y", textY).attr("text-anchor", "end").attr("class", d => d.valueCls || "").text(d => d.text);
}
