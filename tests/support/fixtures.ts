import type { Adr, ProjectData, ProjectSnapshot } from "../../src/domain/types";
import { blankVision } from "../../src/domain/vision";

export function emptyData(): ProjectData {
  return {
    vision: blankVision(),
    stakeholders: { items: [] },
    roadmap: { transitions: [], workPackages: [] },
    principles: { items: [] },
    reviews: { items: [] },
    changeRequests: { items: [] },
    architecture: { primaryStyleId: "", integrationPattern: "", blocks: [] },
    adrs: [],
    quality: { items: [], tradeoffs: [] },
    requirements: { items: [] },
    risks: { items: [] },
  };
}

export function emptySnapshot(): ProjectSnapshot {
  return {
    ...emptyData(),
    meta: {
      schemaVersion: 1,
      name: "Payments",
      description: "Fake project",
      created: "2026-01-01T00:00:00.000Z",
      updated: "2026-01-01T00:00:00.000Z",
    },
    diagramCount: 0,
    sketchCount: 0,
    noteCount: 0,
  };
}

export function sampleAdr(overrides: Partial<Adr> = {}): Adr {
  return {
    fileName: "0001-use-a-modular-monolith.md",
    id: "0001",
    title: "Use a modular monolith",
    status: "proposed",
    date: "2026-01-05",
    supersedes: "",
    supersededBy: "",
    tags: [],
    context: "",
    decision: "",
    consequences: "",
    alternatives: "",
    compliance: "",
    notes: "",
    preamble: "",
    extraSections: [],
    extraFrontmatter: {},
    ...overrides,
  };
}
