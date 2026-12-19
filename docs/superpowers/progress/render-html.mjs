// Renders the progress view as one self-contained HTML page (no scripts, no network), from the same model
// that build.mjs hands to the IDE view. Light and dark follow the browser.

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Text from parts.json is plain words with the odd `code` span.
const words = (value) => esc(value).replace(/`([^`]+)`/g, "<code>$1</code>");
const fmt = (n) => Number(n).toLocaleString("en-US");

const W = 640;
const PAD = { left: 44, right: 14, top: 12, bottom: 30 };

function niceMax(max) {
  if (max <= 0) return 4;
  const raw = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw);
  return step * 4;
}

function chart({ labels, series, height = 220, area = false }) {
  const n = labels.length;
  const max = niceMax(Math.max(...series.flatMap((s) => s.values)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const x = (i) => PAD.left + (n === 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const y = (v) => PAD.top + innerH * (1 - v / max);

  const grid = [0, 1, 2, 3, 4].map((t) => {
    const value = (max / 4) * t;
    return `<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(value)}" y2="${y(value)}" class="grid"/><text x="${PAD.left - 6}" y="${y(value) + 4}" class="axis" text-anchor="end">${fmt(Math.round(value * 100) / 100)}</text>`;
  }).join("");

  const count = Math.min(n, 7);
  const at = [...new Set(Array.from({ length: count }, (_, k) => (count === 1 ? 0 : Math.round((k * (n - 1)) / (count - 1)))))];
  const ticks = at.map((i) => `<text x="${x(i)}" y="${height - 8}" class="axis" text-anchor="${i === n - 1 && n > 1 ? "end" : i === 0 ? "start" : "middle"}">${esc(labels[i])}</text>`).join("");

  const lines = series.map((s, k) => {
    const stepped = s.values.map((v, i) => (i === 0 ? `M${x(i)} ${y(v)}` : `H${x(i)} V${y(v)}`)).join(" ");
    const fill = area ? `<path d="${stepped} V${y(0)} H${x(0)} Z" fill="var(--c${k + 1})" opacity="0.14"/>` : "";
    const dots = s.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="5" fill="transparent"><title>${esc(labels[i])}: ${fmt(v)} ${esc(s.name.toLowerCase())}</title></circle>`).join("");
    return `${fill}<path d="${stepped}" fill="none" stroke="var(--c${k + 1})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }).join("");

  const legend = series.length > 1
    ? `<p class="legend">${series.map((s, k) => `<span><i style="background:var(--c${k + 1})"></i>${esc(s.name)}</span>`).join("")}</p>`
    : "";
  return `${legend}<svg viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(series.map((s) => s.name).join(", "))} by version">${grid}${ticks}${lines}</svg>`;
}

function bars(items) {
  const max = Math.max(...items.map((item) => item.value), 1);
  return `<ul class="bars">${items.map((item) => `<li><span>${esc(item.name)}</span><b style="width:${(item.value / max) * 100}%"></b><em>${item.value}</em></li>`).join("")}</ul>`;
}

const metric = (label, value, detail) => `<div class="metric"><span>${esc(label)}</span><strong>${esc(value)}</strong>${detail ? `<small>${esc(detail)}</small>` : ""}</div>`;

export function renderHtml(model, { built = new Date() } = {}) {
  const m = model.metrics;
  const c = model.charts;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Architecture Migration Progress</title>
<style>
:root { color-scheme: light dark; --bg: #fff; --fg: #1d1d1f; --muted: #6e6e73; --rule: #e5e5ea; --fill: #f5f5f7; --accent: #0a6cff; --good: #1a7f37; --c1: #0a6cff; --c2: #e8590c; --c3: #2f9e44; }
@media (prefers-color-scheme: dark) { :root { --bg: #1c1c1e; --fg: #f5f5f7; --muted: #a1a1a6; --rule: #38383a; --fill: #2c2c2e; --accent: #4c9aff; --good: #56d364; --c1: #4c9aff; --c2: #ff8f4d; --c3: #5ad06f; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
main { max-width: 960px; margin: 0 auto; padding: 24px 20px 64px; }
h1 { font-size: 26px; margin: 0 0 4px; }
h2 { font-size: 19px; margin: 40px 0 4px; padding-top: 16px; border-top: 1px solid var(--rule); }
h3 { font-size: 15px; margin: 0; }
p { margin: 4px 0 12px; }
code { font: 0.9em ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--fill); padding: 1px 4px; border-radius: 4px; }
a { color: var(--accent); }
.muted, .sub { color: var(--muted); }
nav { display: flex; gap: 16px; margin: 12px 0 0; }
.headline { font-size: 17px; margin: 16px 0 2px; }
.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin: 20px 0; }
.metric { background: var(--fill); border-radius: 10px; padding: 12px 14px; display: grid; gap: 2px; }
.metric span, .metric small { color: var(--muted); font-size: 12px; }
.metric strong { font-size: 24px; font-variant-numeric: tabular-nums; }
.metric small.good { color: var(--good); }
progress { width: 100%; height: 10px; accent-color: var(--accent); }
ol.phases { list-style: none; padding: 0; margin: 12px 0; display: grid; gap: 10px; }
ol.phases li { display: grid; grid-template-columns: 22px 1fr; gap: 8px; }
ol.phases .dot { width: 14px; height: 14px; border-radius: 50%; margin-top: 4px; border: 2px solid var(--muted); }
ol.phases .done .dot { background: var(--good); border-color: var(--good); }
ol.phases .current .dot { background: var(--accent); border-color: var(--accent); }
table { width: 100%; border-collapse: collapse; margin: 8px 0; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--rule); vertical-align: top; }
th { color: var(--muted); font-weight: 600; font-size: 12px; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 99px; font-size: 12px; background: var(--fill); color: var(--muted); white-space: nowrap; }
.badge.moved { background: color-mix(in srgb, var(--good) 18%, transparent); color: var(--good); }
.badge.in-progress { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent); }
figure { margin: 12px 0 24px; }
svg { width: 100%; max-width: 640px; height: auto; display: block; }
svg .grid { stroke: var(--rule); stroke-width: 1; }
svg .axis { fill: var(--muted); font-size: 11px; }
.legend { display: flex; gap: 16px; margin: 0 0 4px; font-size: 12px; color: var(--muted); }
.legend i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; }
.bars { list-style: none; padding: 0; margin: 8px 0; display: grid; gap: 6px; max-width: 640px; }
.bars li { display: grid; grid-template-columns: 150px 1fr 36px; align-items: center; gap: 10px; }
.bars b { display: block; height: 10px; border-radius: 3px; background: var(--c1); }
.bars em { font-style: normal; font-variant-numeric: tabular-nums; text-align: right; color: var(--muted); }
article { padding: 14px 0; border-bottom: 1px solid var(--rule); }
article .meta { color: var(--muted); font-size: 12px; margin: 0 0 6px; }
@media (max-width: 560px) { .bars li { grid-template-columns: 100px 1fr 30px; } }
</style>
</head>
<body>
<main>
<h1>Architecture Migration Progress</h1>
<p class="sub">Ports-and-adapters migration of Architect Companion. Last merge on master: ${esc(model.updated)}. Page built ${esc(built.toLocaleString("en-US"))}.</p>
<nav><a href="#progress">Progress</a><a href="#architecture">Architecture</a><a href="#changes">Changes</a></nav>
<p class="headline"><strong>${esc(model.headline)}</strong></p>
<p>${esc(model.headlineDetail)}</p>

<div class="metrics">
${metric("Phases done", m.phases)}
${metric("Parts merged", m.parts, m.partsCaption)}
${metric("Boundary violations", m.violations, m.violationsDelta).replace("<small>", '<small class="good">')}
${metric("ProjectStore.ts lines", m.storeLines, m.storeDelta).replace("<small>", '<small class="good">')}
${metric("Ports / adapters", `${m.ports} / ${m.adapters}`)}
${metric("Tests", m.tests, m.version)}
</div>

<h2 id="progress">Progress</h2>
<p class="sub">Overall ${model.progress}%: merged parts of the planned total. Later phases are estimates.</p>
<progress max="100" value="${model.progress}"></progress>
<ol class="phases">
${model.phases.map((phase) => `<li class="${esc(phase.status)}"><span class="dot"></span><div><h3>${esc(phase.title)}</h3><p class="muted">${words(phase.description)}</p></div></li>`).join("\n")}
</ol>

<h3>${esc(model.pendingTitle)}</h3>
<p class="muted">Parts not yet merged, in the planned order.</p>
<table>
<thead><tr><th>Part</th><th>Work</th><th>What moves</th><th>State</th></tr></thead>
<tbody>
${model.pending.map((item) => `<tr><td>${esc(item.part)}</td><td>${words(item.title)}</td><td>${words(item.what)}</td><td><span class="badge ${esc(item.status.replace(" ", "-"))}">${esc(item.status)}</span></td></tr>`).join("\n")}
</tbody>
</table>

<h3>Phase 5: services</h3>
<p class="muted">Each area moves behind a port, with its adapter in infrastructure.</p>
<table>
<thead><tr><th>Area</th><th>What moves</th><th>State</th><th>Version</th></tr></thead>
<tbody>
${model.areas.map((area) => `<tr><td>${esc(area.name)}</td><td>${words(area.what)}</td><td><span class="badge ${esc(area.status.replace(" ", "-"))}">${esc(area.status)}</span></td><td>${esc(area.version)}</td></tr>`).join("\n")}
</tbody>
</table>

<h2 id="architecture">Architecture</h2>
<h3>Boundary violations at each merge</h3>
<p class="muted">Each is a place where code reaches past the architecture's rules. The architecture test lets this number only go down.</p>
<figure>${chart({ labels: c.versions, series: [{ name: "Violations", values: c.violations }] })}</figure>
<h3>ProjectStore.ts size</h3>
<p class="muted">Lines in the one class that used to hold every read and write. It is now a facade over the repositories.</p>
<figure>${chart({ labels: c.storeVersions, series: [{ name: "Lines", values: c.storeLines }], height: 200, area: true })}</figure>
<h3>What the architecture is made of</h3>
<p class="muted">Ports are interfaces. Adapters are the Obsidian-specific code behind them. Repositories each own one kind of data.</p>
<figure>${chart({ labels: c.blockVersions, series: [{ name: "Ports", values: c.ports }, { name: "Adapters", values: c.adapters }, { name: "Storage files", values: c.repositories }] })}</figure>
<h3>Violations left, by area</h3>
<p class="muted">Where the remaining work is.</p>
${bars(c.remaining)}

<h2 id="changes">Changes</h2>
<p class="sub">Every merged part, newest first.</p>
${model.parts.map((part) => `<article><h3>${esc(part.title)}</h3><p class="meta">${esc(part.meta)}</p><p>${words(part.what)}</p><p><strong>What it improves:</strong> ${words(part.impact)}</p>${part.effect ? `<span class="badge">${esc(part.effect)}</span>` : ""}</article>`).join("\n")}
</main>
</body>
</html>
`;
}
