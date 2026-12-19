import {
  TOPOLOGIES, characteristicById, costLabel, diagramTypeLabel, effectiveRatings, integrationPatternByValue, styleById,
} from "./catalog";
import type { DiagramDoc } from "./diagrams";
import { base64Bytes, base64Utf8 } from "../kernel/encoding";
import { projectHealth } from "./health";
import { domainLabel, gapCounts, gapsByDomain, inBaseline, inTarget, stateLabel } from "./gaps";
import { linkTitles, linkedIds } from "./links";
import { ratingLabel, roadmapColumns, statusLabel } from "./roadmap";
import { PRINCIPLE_CATEGORIES, PRINCIPLE_STATUSES } from "../principles/model/principles";
import { CHANGE_STATUSES, changeAssessmentLabel } from "./change-requests";
import { reviewOutcomeLabel, reviewStatusLabel } from "./reviews";
import { LEVELS, sortedStakeholders } from "./stakeholders";
import { VISION_STATUSES, hasVisionContent } from "./vision";
import { escapeHeadings, fence } from "../kernel/markdown";
import { ADM_PHASES } from "./adm";
import { today } from "./adr";
import {
  CATEGORIES, RISK_STATUSES, classificationMeta, impactMeta, initialImpact, isOpen, labelOf,
  residualClass, residualImpact, sortedRisks,
} from "./risks";
import { REQUIREMENT_PRIORITIES, REQUIREMENT_TYPES } from "./requirements";
import { referencesTo } from "./traceability";
import type { Adr, ProjectData, ProjectSummary } from "./types";

export type ReportFormat = "md" | "html";

/** Shown when a report cannot be made small enough to print. */
export const PDF_TOO_LARGE = "This report is too large to export as PDF. Export the Markdown note instead.";

export interface ReportDiagram {
  diagram: DiagramDoc;
  /** Rendered SVG as a data URL, when Kroki rendering succeeded. */
  imageUrl: string | null;
  /** Vault path of a rendered SVG for a Markdown embed (![[…]]), when one was written. */
  embed: string | null;
}

export type ReportBlock =
  | { kind: "h1" | "h2" | "h3" | "h4"; text: string }
  | { kind: "p"; text: string; muted?: boolean }
  | { kind: "labeled"; label: string; text: string }
  | { kind: "list"; items: string[]; ordered?: boolean }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "image"; alt: string; url: string | null; embed: string | null; lang: string; source: string }
  /** `width`/`height`: display size in CSS pixels, when known (a rasterized sketch); otherwise the image's own. */
  | { kind: "picture"; alt: string; url: string | null; placeholder: string; width?: number; height?: number }
  | { kind: "embed"; link: string };

export interface ReportNote {
  title: string;
  missing: boolean;
  /** Link text for the Markdown report's ![[…]] embed. */
  embed: string | null;
  /** Converted note content for the HTML/PDF report. */
  blocks: ReportBlock[];
}

/** A sketch from the project's sketches/ folder. */
export interface ReportSketch {
  title: string;
  /** Rendered picture (SVG or PNG) as a data URL, for the HTML/PDF report. */
  url: string | null;
  /** Display size in CSS pixels, when known (see pngPicture). */
  width?: number;
  height?: number;
  /** Vault path for the Markdown report's ![[…]] embed. */
  embed: string | null;
}

export function sketchPlaceholder(title: string): string {
  return `Sketch could not be rendered: ${title}`;
}

// Built from the lists the screens use, so a type or priority added there is labelled here too.
const REQUIREMENT_TYPE_LABELS: Record<string, string> = Object.fromEntries(REQUIREMENT_TYPES.map((entry) => [entry.value, entry.label]));
const PRIORITY_LABELS: Record<string, string> = Object.fromEntries(REQUIREMENT_PRIORITIES.map((entry) => [entry.value, entry.label]));

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function adrLabel(id: string, adrs: Adr[]): string {
  const adr = adrs.find((item) => item.id === id);
  return adr ? `ADR ${adr.id}` : `ADR ${id} (missing)`;
}

function labelOfValue(options: { value: string; label: string }[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

function linksCell(ids: string[], adrs: Adr[]): string {
  return ids.length ? ids.map((id) => adrLabel(id, adrs)).join(", ") : "None";
}

function buildBlocks(
  summary: ProjectSummary,
  data: ProjectData,
  diagrams: ReportDiagram[],
  generatedAt: Date,
  notes: ReportNote[] = [],
  sketches: ReportSketch[] = [],
): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  const { vision, stakeholders, principles, roadmap, reviews, changeRequests, architecture, adrs, quality, requirements, risks } = data;

  blocks.push({ kind: "h1", text: summary.name });
  if (summary.description) blocks.push({ kind: "p", text: summary.description });
  blocks.push({
    kind: "p",
    muted: true,
    text: `Architecture report generated ${today(generatedAt)} by Architect Companion.`,
  });

  // Attention
  const issues = projectHealth(data, generatedAt);
  blocks.push({ kind: "h2", text: "Needs attention" });
  blocks.push(
    issues.length
      ? { kind: "list", items: issues.map((issue) => `${issue.title}. ${issue.detail}`) }
      : { kind: "p", text: "Nothing needs attention." },
  );

  // Vision and scope
  if (hasVisionContent(vision)) {
    blocks.push({ kind: "h2", text: "Vision and scope" });
    const meta = [`Status: ${labelOfValue(VISION_STATUSES, vision.status)}`];
    if (vision.status === "approved") {
      if (vision.approvedBy) meta.push(`Approved by ${vision.approvedBy}`);
      if (vision.approvedOn) meta.push(`on ${vision.approvedOn}`);
    }
    blocks.push({ kind: "p", muted: true, text: meta.join(" · ") });
    if (vision.vision.trim()) blocks.push({ kind: "labeled", label: "Vision", text: vision.vision });
    const lists: [string, string[]][] = [
      ["Drivers", vision.drivers],
      ["Goals", vision.goals],
      ["In scope", vision.inScope],
      ["Out of scope", vision.outOfScope],
    ];
    for (const [label, items] of lists) {
      if (!items.length) continue;
      blocks.push({ kind: "labeled", label, text: "" });
      blocks.push({ kind: "list", items });
    }
  }

  // Stakeholders
  if (stakeholders.items.length) {
    blocks.push({ kind: "h2", text: "Stakeholders" });
    blocks.push({
      kind: "table",
      head: ["ID", "Stakeholder", "Role", "Influence", "Interest", "Concerns", "Linked"],
      rows: sortedStakeholders(stakeholders.items).map((item) => [
        item.id,
        item.name,
        item.role,
        labelOfValue(LEVELS, item.influence),
        labelOfValue(LEVELS, item.interest),
        item.concerns,
        linkTitles(item.links, data).join("; "),
      ]),
    });
  }

  // Principles
  if (principles.items.length) {
    blocks.push({ kind: "h2", text: "Principles" });
    for (const item of principles.items) {
      blocks.push({ kind: "h3", text: `${item.id} ${item.name}` });
      const meta = [`Category: ${labelOfValue(PRINCIPLE_CATEGORIES, item.category)}`, `Status: ${labelOfValue(PRINCIPLE_STATUSES, item.status)}`];
      if (item.owner) meta.push(`Owner: ${item.owner}`);
      const decisions = linkedIds(item.links, "decision");
      if (decisions.length) meta.push(`Decisions: ${linksCell(decisions, adrs)}`);
      blocks.push({ kind: "p", muted: true, text: meta.join(" · ") });
      const sections: [string, string][] = [
        ["Statement", item.statement],
        ["Rationale", item.rationale],
        ["Implications", item.implications],
        ["Notes", item.notes],
      ];
      for (const [label, text] of sections) {
        if (text.trim()) blocks.push({ kind: "labeled", label, text });
      }
    }
  }

  // Architecture
  blocks.push({ kind: "h2", text: "Architecture" });
  const style = styleById(architecture.primaryStyleId);
  if (style) {
    const pattern =
      style.id === "microservices" ? integrationPatternByValue(architecture.integrationPattern) : undefined;
    blocks.push({
      kind: "table",
      head: ["Property", "Value"],
      rows: [
        ["Primary style", style.name],
        ["Topology", TOPOLOGIES.find((item) => item.id === style.topology)?.label ?? style.topology],
        ["Partitioning", capitalize(style.partitioning)],
        ["Relative cost", costLabel(style.costTier)],
        ...(pattern ? [["Integration pattern", pattern.label]] : []),
      ],
    });
    blocks.push({ kind: "p", text: style.summary });
  } else {
    blocks.push({ kind: "p", text: "No architecture style chosen." });
  }
  if (architecture.blocks.length) {
    blocks.push({ kind: "h3", text: "Building blocks" });
    blocks.push({
      kind: "table",
      head: ["Name", "Kind", "Responsibility", "Technology", "Depends on"],
      rows: architecture.blocks.map((block) => [
        block.name,
        block.kind,
        block.responsibility,
        block.technology,
        block.dependsOn
          .map((id) => architecture.blocks.find((other) => other.id === id)?.name ?? id)
          .join(", "),
      ]),
    });
    const gaps = gapsByDomain(architecture.blocks);
    if (gaps.length) {
      const counts = gapCounts(architecture.blocks);
      blocks.push({ kind: "h3", text: "Gap analysis" });
      const today = styleById(architecture.baselineStyleId);
      blocks.push({ kind: "p", text: `Style today: ${today?.name ?? "not recorded"}. Target style: ${style?.name ?? "not chosen"}.` });
      blocks.push({
        kind: "p",
        text: `${counts.retained} retained, ${counts.changed} changed, ${counts.retired} retired, ${counts.new} new.`,
      });
      blocks.push({
        kind: "table",
        head: ["Block", "Domain", "Baseline", "Target", "Change", "What changes"],
        rows: gaps.flatMap((group) =>
          group.blocks.map((block) => [
            block.name,
            domainLabel(block.domain),
            inBaseline(block) ? "Yes" : "No",
            inTarget(block) ? "Yes" : "No",
            stateLabel(block.state),
            block.change,
          ]),
        ),
      });
    }
  }

  // Roadmap
  if (roadmap.workPackages.length || roadmap.transitions.length) {
    blocks.push({ kind: "h2", text: "Roadmap" });
    const blockName = (id: string) => architecture.blocks.find((block) => block.id === id)?.name ?? "(missing block)";
    for (const column of roadmapColumns(roadmap)) {
      if (!column.transition && column.packages.length === 0) continue;
      blocks.push({ kind: "h3", text: column.transition ? column.transition.name : "Unscheduled" });
      if (column.transition) {
        const meta = [column.transition.timing ? `Timing: ${column.transition.timing}` : "", column.transition.description].filter(Boolean);
        if (meta.length) blocks.push({ kind: "p", text: meta.join(". ") });
      }
      if (column.packages.length === 0) {
        blocks.push({ kind: "p", muted: true, text: "No work packages." });
        continue;
      }
      blocks.push({
        kind: "table",
        head: ["ID", "Work package", "Status", "Building blocks", "Value", "Effort", "Risk"],
        rows: column.packages.map((item) => [
          item.id,
          item.name,
          statusLabel(item.status),
          item.blockIds.length ? item.blockIds.map(blockName).join(", ") : "None",
          ratingLabel(item.value),
          ratingLabel(item.effort),
          ratingLabel(item.risk),
        ]),
      });
    }
  }

  // Compliance reviews
  if (reviews.items.length) {
    blocks.push({ kind: "h2", text: "Compliance reviews" });
    for (const item of reviews.items) {
      blocks.push({ kind: "h3", text: `${item.id} ${item.name}` });
      const meta = [`Status: ${reviewStatusLabel(item.status)}`];
      if (item.status === "done") meta.push(`Outcome: ${reviewOutcomeLabel(item.outcome)}`);
      if (item.date) meta.push(`Date: ${item.date}`);
      if (item.reviewer) meta.push(`Reviewer: ${item.reviewer}`);
      blocks.push({ kind: "p", muted: true, text: meta.join(" · ") });
      const packages = item.workPackageIds.map((id) => roadmap.workPackages.find((entry) => entry.id === id)?.name ?? "(missing work package)");
      const reviewed = item.blockIds.map((id) => architecture.blocks.find((block) => block.id === id)?.name ?? "(missing block)");
      const decisions = linkedIds(item.links, "decision");
      const sections: [string, string][] = [
        ["Work packages", packages.join(", ")],
        ["Building blocks", reviewed.join(", ")],
        ["Findings", item.findings],
        ["Departure", item.departure],
        ["Decisions", decisions.length ? linksCell(decisions, adrs) : ""],
        ["Notes", item.notes],
      ];
      for (const [label, text] of sections) {
        if (text.trim()) blocks.push({ kind: "labeled", label, text });
      }
    }
  }

  // Change requests
  if (changeRequests.items.length) {
    blocks.push({ kind: "h2", text: "Change requests" });
    for (const item of changeRequests.items) {
      blocks.push({ kind: "h3", text: `${item.id} ${item.name}` });
      const meta = [`Status: ${labelOfValue(CHANGE_STATUSES, item.status)}`, `Assessment: ${changeAssessmentLabel(item.assessment)}`];
      if (item.raisedOn) meta.push(`Raised: ${item.raisedOn}`);
      if (item.source) meta.push(`Source: ${item.source}`);
      blocks.push({ kind: "p", muted: true, text: meta.join(" · ") });
      const prompted = item.reviewIds.map((id) => reviews.items.find((entry) => entry.id === id)?.name ?? "(missing review)");
      const packages = item.workPackageIds.map((id) => roadmap.workPackages.find((entry) => entry.id === id)?.name ?? "(missing work package)");
      const affected = item.blockIds.map((id) => architecture.blocks.find((block) => block.id === id)?.name ?? "(missing block)");
      const decisions = linkedIds(item.links, "decision");
      const sections: [string, string][] = [
        ["Description", item.description],
        ["Impact", item.impact],
        ["Prompted by", prompted.join(", ")],
        ["Work packages", packages.join(", ")],
        ["Building blocks", affected.join(", ")],
        ["Decisions", decisions.length ? linksCell(decisions, adrs) : ""],
        ["Notes", item.notes],
      ];
      for (const [label, text] of sections) {
        if (text.trim()) blocks.push({ kind: "labeled", label, text });
      }
    }
  }

  // Quality
  blocks.push({ kind: "h2", text: "Quality attributes" });
  if (quality.items.length) {
    const ratings = style ? effectiveRatings(style, architecture.integrationPattern) : null;
    blocks.push({
      kind: "table",
      head: ["Characteristic", "Category", "Priority", "Driving", ...(ratings ? ["Style rating"] : []), "Decisions"],
      rows: quality.items.map((item) => [
        item.name,
        item.category,
        capitalize(item.priority),
        item.driving ? "Yes" : "No",
        ...(ratings ? [ratings[item.catalogId] != null ? `${ratings[item.catalogId]}/5` : "Not rated"] : []),
        linksCell(item.adrIds, adrs),
      ]),
    });
    for (const item of quality.items.filter((entry) => entry.driving)) {
      const scenario = item.scenario;
      const parts: [string, string][] = [
        ["Source", scenario.source],
        ["Stimulus", scenario.stimulus],
        ["Environment", scenario.environment],
        ["Response", scenario.response],
        ["Measure", scenario.measure],
      ];
      if (!parts.some(([, text]) => text.trim())) continue;
      blocks.push({ kind: "h3", text: `${item.name} scenario` });
      blocks.push({
        kind: "list",
        items: parts.filter(([, text]) => text.trim()).map(([label, text]) => `${label}: ${text}`),
      });
    }
  } else {
    blocks.push({ kind: "p", text: "No quality attributes recorded." });
  }
  const tradeoffs = quality.tradeoffs.filter((note) => note.decision.trim() || note.adrFileName);
  if (tradeoffs.length) {
    blocks.push({ kind: "h3", text: "Trade-offs" });
    blocks.push({
      kind: "table",
      head: ["Between", "Decision", "Record"],
      rows: tradeoffs.map((note) => {
        const adr = adrs.find((item) => item.fileName === note.adrFileName);
        return [
          `${characteristicById(note.leftId)?.name ?? note.leftId} vs ${characteristicById(note.rightId)?.name ?? note.rightId}`,
          note.decision,
          adr ? `ADR ${adr.id}` : "None",
        ];
      }),
    });
  }

  // Requirements
  blocks.push({ kind: "h2", text: "Requirements" });
  if (requirements.items.length) {
    blocks.push({
      kind: "table",
      head: ["ID", "Type", "Priority", "Status", "Statement", "Acceptance criteria", "Decisions"],
      rows: requirements.items.map((item) => [
        item.id,
        REQUIREMENT_TYPE_LABELS[item.type] ?? item.type,
        PRIORITY_LABELS[item.priority] ?? item.priority,
        capitalize(item.status),
        item.statement,
        item.acceptanceCriteria,
        linksCell(item.adrIds, adrs),
      ]),
    });
  } else {
    blocks.push({ kind: "p", text: "No requirements recorded." });
  }

  // Risks
  blocks.push({ kind: "h2", text: "Risk register" });
  if (risks.items.length) {
    const open = risks.items.filter(isOpen);
    const counts = { unacceptable: 0, tolerable: 0, acceptable: 0 };
    for (const risk of open) counts[residualClass(risk)] += 1;
    blocks.push({
      kind: "p",
      text: `${open.length} open of ${risks.items.length}. Residual: ${counts.unacceptable} unacceptable, ${counts.tolerable} tolerable, ${counts.acceptable} acceptable. Ratings follow the TOGAF effect and frequency matrix.`,
    });
    blocks.push({
      kind: "table",
      head: ["ID", "Risk", "Category", "Phase", "Initial", "Mitigation", "Residual", "Owner", "Status", "Decisions"],
      rows: sortedRisks(risks.items).map((risk) => [
        risk.id,
        risk.name,
        labelOf(CATEGORIES, risk.category),
        labelOf(ADM_PHASES, risk.admPhase),
        impactMeta(initialImpact(risk)).label,
        risk.mitigation,
        `${impactMeta(residualImpact(risk)).label} (${classificationMeta(residualClass(risk)).label})`,
        risk.owner,
        labelOf(RISK_STATUSES, risk.status),
        linksCell(risk.adrIds, adrs),
      ]),
    });
    // The cause and consequence the user wrote, and any notes, are what makes a row of the table make sense.
    for (const risk of sortedRisks(risks.items)) {
      const text = [risk.description.trim(), risk.notes.trim() ? `Notes: ${risk.notes.trim()}` : ""].filter(Boolean).join("\n\n");
      if (text) blocks.push({ kind: "labeled", label: `${risk.id} ${risk.name}`.trim(), text });
    }
  } else {
    blocks.push({ kind: "p", text: "No risks recorded." });
  }

  // Decisions
  blocks.push({ kind: "h2", text: "Architecture decisions" });
  if (adrs.length) {
    const ordered = [...adrs].sort((left, right) => left.id.localeCompare(right.id, undefined, { numeric: true }));
    blocks.push({
      kind: "table",
      head: ["ID", "Title", "Status", "Date"],
      rows: ordered.map((adr) => [adr.id, adr.title, capitalize(adr.status), adr.date]),
    });
    for (const adr of ordered) {
      blocks.push({ kind: "h3", text: `ADR ${adr.id}: ${adr.title}` });
      const meta = [`Status: ${capitalize(adr.status)}`, `Date: ${adr.date}`];
      if (adr.supersedes) meta.push(`Supersedes ADR ${adr.supersedes}`);
      if (adr.supersededBy) meta.push(`Superseded by ADR ${adr.supersededBy}`);
      if (adr.tags.length) meta.push(`Tags: ${adr.tags.join(", ")}`);
      blocks.push({ kind: "p", muted: true, text: meta.join(" · ") });
      const sections: [string, string][] = [
        ["Context", adr.context],
        ["Decision", adr.decision],
        ["Consequences", adr.consequences],
        ["Alternatives", adr.alternatives],
        ["Compliance", adr.compliance],
        ["Notes", adr.notes],
      ];
      for (const [label, text] of sections) {
        if (text.trim()) blocks.push({ kind: "labeled", label, text });
      }
      const refs = referencesTo(adr, data);
      if (refs.length) {
        blocks.push({ kind: "labeled", label: "Referenced by", text: "" });
        blocks.push({ kind: "list", items: refs.map((ref) => `${ref.kind}: ${ref.title}`) });
      }
    }
  } else {
    blocks.push({ kind: "p", text: "No decisions recorded." });
  }

  // Diagrams
  if (diagrams.length) {
    blocks.push({ kind: "h2", text: "Diagrams" });
    for (const { diagram, imageUrl, embed } of diagrams) {
      blocks.push({ kind: "h3", text: `${diagram.title} (${diagramTypeLabel(diagram.type)})` });
      blocks.push({
        kind: "image",
        alt: diagram.title,
        url: imageUrl,
        embed,
        lang: diagram.type,
        source: diagram.source.trimEnd(),
      });
    }
  }

  // Sketches
  if (sketches.length) {
    blocks.push({ kind: "h2", text: "Sketches" });
    for (const sketch of sketches) {
      blocks.push({ kind: "h3", text: sketch.title });
      blocks.push(
        sketch.embed !== null
          ? { kind: "embed", link: sketch.embed }
          : { kind: "picture", alt: sketch.title, url: sketch.url, placeholder: sketchPlaceholder(sketch.title), width: sketch.width, height: sketch.height },
      );
    }
  }

  // Notes
  if (notes.length) {
    blocks.push({ kind: "h2", text: "Notes" });
    for (const note of notes) {
      if (note.missing) {
        blocks.push({ kind: "p", muted: true, text: `Missing note: ${note.title}` });
        continue;
      }
      blocks.push({ kind: "h3", text: note.title });
      if (note.embed !== null) blocks.push({ kind: "embed", link: note.embed });
      // A note's own title heading (templates start with "# <title>") would repeat the h3 just above it.
      const [first, ...rest] = note.blocks;
      const repeatsTitle = first?.kind === "h4" && first.text.trim().toLowerCase() === note.title.trim().toLowerCase();
      blocks.push(...(repeatsTitle ? rest : note.blocks));
    }
  }

  return blocks;
}

// Markdown

function mdCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>").trim() || " ";
}

function toMarkdown(blocks: ReportBlock[]): string {
  const out: string[] = [];
  for (const block of blocks) {
    switch (block.kind) {
      case "h1":
        out.push(`# ${block.text}`);
        break;
      case "h2":
        out.push(`## ${block.text}`);
        break;
      case "h3":
        out.push(`### ${block.text}`);
        break;
      case "h4":
        out.push(`#### ${block.text}`);
        break;
      case "p":
        out.push(block.muted ? `_${block.text}_` : block.text);
        break;
      case "labeled":
        // A heading line in free text would become a heading of the report and flatten its outline.
        out.push(block.text.trim() ? `**${block.label}**\n\n${escapeHeadings(block.text.trim())}` : `**${block.label}**`);
        break;
      case "list":
        out.push(
          block.items
            .map((item, i) => `${block.ordered ? `${i + 1}.` : "-"} ${item.replace(/\r?\n/g, " ")}`)
            .join("\n"),
        );
        break;
      case "table":
        out.push(
          [
            `| ${block.head.map(mdCell).join(" | ")} |`,
            `| ${block.head.map(() => "---").join(" | ")} |`,
            ...block.rows.map((row) => `| ${row.map(mdCell).join(" | ")} |`),
          ].join("\n"),
        );
        break;
      case "code": {
        const marks = fence(block.text);
        out.push(`${marks}${block.lang}\n${block.text}\n${marks}`);
        break;
      }
      case "image": {
        if (block.embed) {
          out.push(`![[${block.embed}]]`);
        } else if (block.url) {
          // A portable report carries the rendered picture itself.
          out.push(`![${mdAlt(block.alt)}](${block.url})`);
        } else {
          const marks = fence(block.source);
          out.push(`${marks}${block.lang}\n${block.source}\n${marks}`);
        }
        break;
      }
      case "picture":
        out.push(block.url ? `![${mdAlt(block.alt)}](${block.url})` : `_${block.placeholder}_`);
        break;
      case "embed":
        out.push(`![[${block.link}]]`);
        break;
    }
  }
  return `${out.join("\n\n")}\n`;
}

// HTML

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function paragraphs(text: string): string {
  return text
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((part) => `<p>${escapeHtml(part).replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
}

const STYLES = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font: 11pt/1.45 -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif; color: #1d1d1f; margin: 0; padding: 0; background: #fff; }
  main { max-width: 760px; margin: 0 auto; padding: 8px 4px; }
  h1 { font-size: 22pt; margin: 0 0 6px; }
  h2 { font-size: 15pt; margin: 28px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #d2d2d7; }
  h3 { font-size: 12pt; margin: 18px 0 6px; }
  h4 { font-size: 11pt; margin: 12px 0 4px; }
  p { margin: 0 0 8px; }
  .muted { color: #6e6e73; font-size: 9.5pt; }
  .label { font-weight: 600; margin: 10px 0 2px; }
  ul { margin: 0 0 8px; padding-left: 20px; }
  ol { margin: 0 0 8px; padding-left: 20px; }
  li { margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; font-size: 9pt; }
  th, td { border: 1px solid #d2d2d7; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #f5f5f7; font-weight: 600; }
  tr { break-inside: avoid; }
  pre { background: #f5f5f7; border: 1px solid #e5e5ea; border-radius: 6px; padding: 8px; font: 8.5pt/1.4 ui-monospace, Menlo, monospace; white-space: pre-wrap; word-break: break-word; }
  figure { margin: 8px 0 16px; text-align: center; }
  figure img { max-width: 100%; max-height: 900px; height: auto; object-fit: contain; }
`;

function toHtml(blocks: ReportBlock[], title: string): string {
  const body = blocks
    .map((block) => {
      switch (block.kind) {
        case "h1":
        case "h2":
        case "h3":
        case "h4":
          return `<${block.kind}>${escapeHtml(block.text)}</${block.kind}>`;
        case "p":
          return block.muted ? `<p class="muted">${escapeHtml(block.text).replace(/\r?\n/g, "<br>")}</p>` : paragraphs(block.text);
        case "labeled":
          return `<div class="label">${escapeHtml(block.label)}</div>${block.text.trim() ? paragraphs(block.text) : ""}`;
        case "list": {
          const tag = block.ordered ? "ol" : "ul";
          return `<${tag}>${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</${tag}>`;
        }
        case "table":
          return `<table><thead><tr>${block.head.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}</tr></thead><tbody>${block.rows
            .map(
              (row) =>
                `<tr>${row.map((cell) => `<td>${escapeHtml(cell).replace(/\r?\n/g, "<br>")}</td>`).join("")}</tr>`,
            )
            .join("")}</tbody></table>`;
        case "code":
          return `<pre>${escapeHtml(block.text)}</pre>`;
        case "image":
          return block.url
            ? `<figure><img src="${escapeHtml(block.url)}" alt="${escapeHtml(block.alt)}"></figure>`
            : `<p class="muted">Diagram could not be rendered. Source:</p><pre>${escapeHtml(block.source)}</pre>`;
        case "picture":
          return block.url
            ? `<figure><img src="${escapeHtml(block.url)}" alt="${escapeHtml(block.alt)}"${sizeAttribute("width", block.width)}${sizeAttribute("height", block.height)}></figure>`
            : `<p class="muted">${escapeHtml(block.placeholder)}</p>`;
        case "embed":
          return "";
      }
      return "";
    })
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>${STYLES}</style>
</head>
<body><main>
${body}
</main></body>
</html>
`;
}

/** Alt text for a Markdown image: no brackets or line breaks to end it early. */
function mdAlt(text: string): string {
  return text.replace(/[[\]]/g, "").replace(/\r?\n/g, " ");
}

export function buildReport(
  format: ReportFormat,
  summary: ProjectSummary,
  data: ProjectData,
  diagrams: ReportDiagram[],
  generatedAt = new Date(),
  notes: ReportNote[] = [],
  sketches: ReportSketch[] = [],
): string {
  const blocks = buildBlocks(summary, data, diagrams, generatedAt, notes, sketches);
  return format === "md" ? toMarkdown(blocks) : toHtml(blocks, `${summary.name} architecture report`);
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${base64Utf8(svg)}`;
}

function pngToDataUrl(png: ArrayBuffer): string {
  return `data:image/png;base64,${base64Bytes(png)}`;
}

/** Pixel ratio of the PDF's tldraw rasters: renderSketchPng exports at it, and pngPicture divides by it. */
export const SKETCH_PNG_PIXEL_RATIO = 2;

/** A PNG's pixel size from its IHDR chunk, or null when the bytes don't start like a PNG. */
export function pngDimensions(png: ArrayBuffer): { width: number; height: number } | null {
  if (png.byteLength < 24) return null;
  const bytes = new Uint8Array(png, 0, 24);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]; // + IHDR length and type
  if (signature.some((byte, index) => bytes[index] !== byte)) return null;
  const view = new DataView(png, 16, 8);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * A PNG as a data URL with its display size: its pixel size divided by `pixelRatio`, so a raster made at 2x
 * prints at the drawing's size. Chromium lays an <img> out at its pixel size (it ignores pHYs), so without this
 * the picture would print enlarged. Unreadable dimensions leave the size to the image.
 */
export function pngPicture(png: ArrayBuffer, pixelRatio: number): { url: string; width?: number; height?: number } {
  const url = pngToDataUrl(png);
  const size = pngDimensions(png);
  if (!size) return { url };
  return { url, width: Math.max(1, Math.round(size.width / pixelRatio)), height: Math.max(1, Math.round(size.height / pixelRatio)) };
}

/** ` name="n"` for a positive integer, else nothing. */
function sizeAttribute(name: "width" | "height", value: number | undefined): string {
  return value !== undefined && Number.isSafeInteger(value) && value > 0 ? ` ${name}="${value}"` : "";
}

/** The report as an Obsidian note: front matter, then the Markdown body. */
export function reportNote(markdown: string, generatedAt: Date): string {
  return `---\ngenerated: ${generatedAt.toISOString()}\ncssclasses: [architect-report]\n---\n\n${markdown}`;
}
