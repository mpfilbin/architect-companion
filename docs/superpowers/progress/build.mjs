#!/usr/bin/env node
// Builds the progress view from parts.json and git history.
//   node docs/superpowers/progress/build.mjs <out-dir>
// Writes view.json (the whole A2UI view: present it the first time) and update.json (only the data, for later
// presents of the same view), and progress.html (the same page for a browser, see serve.mjs). The numbers come from git: the boundary baseline, the size of ProjectStore.ts and
// the count of ports, adapters and repositories at each merged PR. Only the words are written by hand.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderHtml } from "./render-html.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const out = resolve(process.argv[2] ?? join(here, "out"));
const data = JSON.parse(readFileSync(join(here, "parts.json"), "utf8"));

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const show = (sha, path) => {
  try {
    return execFileSync("git", ["show", `${sha}:${path}`], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
};
const files = (sha, prefix) => git("ls-tree", "-r", "--name-only", sha, prefix).split("\n").filter(Boolean);
const shaOf = (pr) => git("log", "--first-parent", "--format=%H", `--grep=(#${pr})`, "master").split("\n")[0];
const fmt = (n) => n.toLocaleString("en-US");
const BASELINE = "tests/build/architecture-baseline.json";

function measure(sha) {
  const baseline = show(sha, BASELINE);
  const store = show(sha, "src/storage/ProjectStore.ts");
  return {
    violations: baseline ? JSON.parse(baseline).length : null,
    storeLines: store ? store.split("\n").length - 1 : null,
    ports: files(sha, "src").filter((f) => /^src\/(kernel|project)\/ports\//.test(f)).length,
    adapters: files(sha, "src/infrastructure").length,
    repositories: files(sha, "src/storage").length,
  };
}

const parts = data.parts.map((part) => ({ ...part, sha: shaOf(part.pr) })).filter((part) => part.sha);
const measured = parts.map((part) => ({ ...part, m: measure(part.sha) }));
const first = measured.find((part) => part.m.violations !== null);
const before = { violations: data.startingViolations, storeLines: measure(first.sha.replace(/$/, "~1")).storeLines };

// How each part moved the numbers, against the part before it.
let previous = { violations: before.violations, storeLines: before.storeLines };
for (const part of measured) {
  const dv = part.m.violations === null ? null : part.m.violations - previous.violations;
  const ds = part.m.storeLines === null || previous.storeLines === null ? null : part.m.storeLines - previous.storeLines;
  part.effect = [
    part.m.violations === null ? null : `Violations ${part.m.violations}${dv ? ` (${dv > 0 ? "+" : "−"}${Math.abs(dv)})` : ""}`,
    part.m.storeLines ? `ProjectStore ${fmt(part.m.storeLines)} lines${ds ? ` (${ds > 0 ? "+" : "−"}${fmt(Math.abs(ds))})` : ""}` : null,
    part.tests ? `${fmt(part.tests)} tests` : null,
  ].filter(Boolean).join(" · ");
  if (part.m.violations !== null) previous.violations = part.m.violations;
  if (part.m.storeLines) previous.storeLines = part.m.storeLines;
}
const latest = measured.at(-1);

// What is left in the baseline right now, by area.
const areaOf = (entry) => {
  const file = /: (\S+)/.exec(entry)?.[1] ?? "";
  const parts = file.split("/");
  return parts[0] === "ui" && parts.length > 2 ? `ui/${parts[1]}` : parts[0];
};
const remaining = {};
for (const entry of JSON.parse(show("master", BASELINE) ?? readFileSync(join(root, BASELINE), "utf8"))) remaining[areaOf(entry)] = (remaining[areaOf(entry)] ?? 0) + 1;
const remainingList = Object.entries(remaining).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

// Phases and Phase 5 service areas.
const doneByPhase = (id) => measured.filter((part) => part.phase === id).length;
const phases = data.phases.map((phase) => {
  const done = doneByPhase(phase.id);
  const status = phase.status === "done" ? "done" : phase.status === "current" ? "current" : "pending";
  return {
    title: `Phase ${phase.id}: ${phase.name}`,
    description: `${phase.goal} ${status === "pending" ? "Not started." : `${done} of ${phase.planned}${phase.estimate ? " (estimated)" : ""} parts merged.`}`,
    status,
  };
});
// A part names the service areas it moved behind ports (`areas`); Phase 4's `module` fields are history.
const areaDone = new Map(measured.flatMap((part) => (part.areas ?? []).map((id) => [id, part])));
const areas = data.areas.map((area) => {
  const part = areaDone.get(area.id);
  const active = data.inProgress?.area === area.id;
  return { name: area.name, what: area.what, status: part ? "moved" : active ? "in progress" : "waiting", version: part ? part.version : active ? data.inProgress.version ?? "" : "" };
});
const migrated = areas.filter((area) => area.status === "moved").length;

const planned = data.phases.reduce((sum, phase) => sum + phase.planned, 0);
const current = data.phases.find((phase) => phase.status === "current");
const phasesDone = data.phases.filter((phase) => phase.status === "done").length;
const dropped = before.violations - latest.m.violations;

// What the current phase still has to do: the listed parts that have not merged.
const mergedHere = new Set(measured.filter((part) => part.phase === current.id).map((part) => part.part));
const pending = (data.pending ?? [])
  .filter((item) => !mergedHere.has(item.part))
  .map((item) => ({ part: String(item.part), title: item.title, what: item.what, status: data.inProgress?.part === item.part ? "in progress" : "waiting" }));

const model = {
  tab: 0,
  headline: `Phase ${current.id} of ${data.phases.length - 1} in progress: ${mergedHere.size} of ${current.planned} parts merged. Boundary violations are down from ${before.violations} to ${latest.m.violations}.`,
  headlineDetail: data.inProgress ? `Now: ${data.inProgress.title}.` : `Latest: ${latest.title} (${latest.version}, PR #${latest.pr}).`,
  metrics: {
    phases: `${phasesDone} of ${data.phases.length}`,
    parts: String(measured.length),
    partsCaption: `about ${planned} planned`,
    violations: latest.m.violations,
    violationsDelta: `−${dropped} since the start`,
    storeLines: fmt(latest.m.storeLines),
    storeDelta: `−${fmt(before.storeLines - latest.m.storeLines)} lines`,
    ports: latest.m.ports,
    adapters: latest.m.adapters,
    tests: latest.tests ? fmt(latest.tests) : "—",
    version: latest.version,
  },
  progress: Math.round((measured.length / planned) * 100),
  phases,
  pendingTitle: `Pending in Phase ${current.id}: ${current.name}`,
  pending,
  areas,
  charts: {
    versions: [`start`, ...measured.filter((p) => p.m.violations !== null).map((p) => p.version)],
    violations: [before.violations, ...measured.filter((p) => p.m.violations !== null).map((p) => p.m.violations)],
    storeVersions: ["start", ...measured.filter((p) => p.m.storeLines).map((p) => p.version)],
    storeLines: [before.storeLines, ...measured.filter((p) => p.m.storeLines).map((p) => p.m.storeLines)],
    blockVersions: measured.map((p) => p.version),
    ports: measured.map((p) => p.m.ports),
    adapters: measured.map((p) => p.m.adapters),
    repositories: measured.map((p) => p.m.repositories),
    remaining: remainingList,
  },
  parts: [...measured].reverse().map((part) => ({
    title: `Phase ${part.phase}, part ${part.part}: ${part.title}`,
    what: part.what,
    impact: part.impact,
    meta: `v${part.version} · PR #${part.pr} · ${part.date}`,
    effect: part.effect,
  })),
  updated: git("log", "-1", "--format=%cd", "--date=format:%Y-%m-%d %H:%M", "master").trim(),
};

const component = (id, type, props, extra = {}) => ({ id, component: type, ...props, ...extra });
const path = (p) => ({ "@path": p });
const components = [
  component("root", "Column", { gap: "md", children: ["headline", "metrics", "tabs"] }),
  component("headline", "Callout", { variant: "info", title: path("/headline"), text: path("/headlineDetail") }),
  component("metrics", "Grid", { minItemWidth: 150, gap: "sm", children: ["m_phases", "m_parts", "m_violations", "m_store", "m_blocks", "m_tests"] }),
  component("m_phases", "Metric", { label: "Phases done", value: path("/metrics/phases"), icon: "check" }),
  component("m_parts", "Metric", { label: "Parts merged", value: path("/metrics/parts"), caption: path("/metrics/partsCaption"), icon: "git-merge" }),
  component("m_violations", "Metric", { label: "Boundary violations", value: path("/metrics/violations"), delta: path("/metrics/violationsDelta"), deltaTone: "positive", tone: "success" }),
  component("m_store", "Metric", { label: "ProjectStore.ts lines", value: path("/metrics/storeLines"), delta: path("/metrics/storeDelta"), deltaTone: "positive" }),
  component("m_blocks", "Metric", { label: "Ports / adapters", value: { "@call": "formatString", args: { value: "${/metrics/ports} / ${/metrics/adapters}" } } }),
  component("m_tests", "Metric", { label: "Tests", value: path("/metrics/tests"), caption: path("/metrics/version") }),
  component("tabs", "Tabs", { value: path("/tab"), tabs: [{ title: "Progress", child: "tab_progress" }, { title: "Architecture", child: "tab_arch" }, { title: "Changes", child: "tab_changes" }] }),

  component("tab_progress", "Column", { gap: "md", children: ["overall", "phase_card", "pending_card", "area_card"] }),
  component("overall", "ProgressCircle", { value: path("/progress"), max: 100, tone: "info", size: "md", title: "Overall", caption: "Merged parts of the planned total (later phases are estimates)" }),
  component("phase_card", "Card", { title: "Phases", child: "phase_steps" }),
  component("phase_steps", "Steps", { items: path("/phases"), orientation: "vertical" }),
  component("pending_card", "Card", { title: path("/pendingTitle"), description: "Parts not yet merged, in the planned order.", child: "pending_table" }),
  component("pending_table", "Table", {
    pageSize: 25,
    columns: [
      { field: "part", label: "Part" },
      { field: "title", label: "Work" },
      { field: "what", label: "What moves" },
      { field: "status", label: "State", badges: { "in progress": "info", waiting: "neutral" } },
    ],
    rows: path("/pending"),
    rowKey: "part",
  }),
  component("area_card", "Card", { title: "Phase 5: services", description: "Each area moves behind a port, with its adapter in infrastructure.", child: "area_table" }),
  component("area_table", "Table", {
    pageSize: 15,
    columns: [
      { field: "name", label: "Area" },
      { field: "what", label: "What moves" },
      { field: "status", label: "State", badges: { moved: "success", "in progress": "info", waiting: "neutral" } },
      { field: "version", label: "Version" },
    ],
    rows: path("/areas"),
    rowKey: "name",
  }),

  component("tab_arch", "Column", { gap: "md", children: ["violations_card", "store_card", "blocks_card", "remaining_card"] }),
  component("violations_card", "Card", { title: "Boundary violations at each merge", description: "Each is a place where code reaches past the architecture's rules. The architecture test lets this number only go down.", child: "violations_chart" }),
  component("violations_chart", "LineChart", { labels: path("/charts/versions"), series: [{ name: "Violations", values: path("/charts/violations") }], curve: "step", height: 220, legend: false }),
  component("store_card", "Card", { title: "ProjectStore.ts size", description: "Lines in the one class that used to hold every read and write. It is now a facade over the repositories.", child: "store_chart" }),
  component("store_chart", "AreaChart", { labels: path("/charts/storeVersions"), series: [{ name: "Lines", values: path("/charts/storeLines") }], curve: "step", height: 200, legend: false }),
  component("blocks_card", "Card", { title: "What the architecture is made of", description: "Ports are interfaces; adapters are the Obsidian-specific code behind them; repositories each own one kind of data.", child: "blocks_chart" }),
  component("blocks_chart", "LineChart", { labels: path("/charts/blockVersions"), series: [{ name: "Ports", values: path("/charts/ports") }, { name: "Adapters", values: path("/charts/adapters") }, { name: "Storage files", values: path("/charts/repositories") }], curve: "step", height: 220, legend: true }),
  component("remaining_card", "Card", { title: "Violations left, by area", description: "Where the remaining work is.", child: "remaining_list" }),
  component("remaining_list", "BarList", { data: path("/charts/remaining"), sortOrder: "descending" }),

  component("tab_changes", "List", { gap: "md", children: { componentId: "part_card", path: "/parts" } }),
  component("part_card", "Card", { title: path("title"), description: path("meta"), child: "part_body" }),
  component("part_body", "Column", { gap: "sm", children: ["part_what", "part_impact", "part_effect"] }),
  component("part_what", "Text", { text: path("what") }),
  component("part_impact", "Text", { text: { "@call": "formatString", args: { value: "**What it improves:** ${impact}" } } }),
  component("part_effect", "Badge", { text: path("effect"), variant: "outline" }),
];

mkdirSync(out, { recursive: true });
const surfaceId = "migration-progress";
const catalogId = "https://jetbrains.com/air/genui/v2";
writeFileSync(join(out, "view.json"), JSON.stringify([{ version: "1.0", createSurface: { surfaceId, catalogId, components, dataModel: model } }], null, 2));
// One message per key, and not the tab: a refresh must not move the tab the reader is on.
const { tab, ...data_ } = model;
writeFileSync(join(out, "update.json"), JSON.stringify(Object.entries(data_).map(([key, value]) => ({ version: "1.0", updateDataModel: { surfaceId, path: `/${key}`, value } })), null, 2));
writeFileSync(join(out, "progress.html"), renderHtml(model));
console.log(`${measured.length} parts, ${latest.m.violations} violations, ProjectStore ${latest.m.storeLines} lines -> ${out}`);
