/**
 * A small schematic of each architecture style's topology, as plain data on a 320 × 180 grid. StyleTopology.svelte
 * draws it as inline SVG coloured with Obsidian's theme variables. `accent` marks the style's defining element.
 */

export const TOPOLOGY_WIDTH = 320;
export const TOPOLOGY_HEIGHT = 180;

export interface TopologyShape {
  /** box: a component; db: a database cylinder; group: a dashed boundary with its label at the top left. */
  kind: "box" | "db" | "group";
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  accent?: boolean;
  /** Put the label at the top, leaving room for shapes drawn inside (a processing unit's grid). */
  labelTop?: boolean;
}

export interface TopologyEdge {
  from: [number, number];
  to: [number, number];
  /** Asynchronous or replicated flow. */
  dashed?: boolean;
  /** An arrowhead at both ends (publish and subscribe). */
  both?: boolean;
}

export interface Topology {
  /** What the picture shows, for screen readers. */
  description: string;
  shapes: TopologyShape[];
  edges: TopologyEdge[];
}

const box = (x: number, y: number, w: number, h: number, label: string, accent = false): TopologyShape => ({ kind: "box", x, y, w, h, label, accent });
const db = (x: number, y: number, w: number, h: number, label: string, accent = false): TopologyShape => ({ kind: "db", x, y, w, h, label, accent });
const edge = (from: [number, number], to: [number, number], dashed = false): TopologyEdge => ({ from, to, dashed });

/** Centre of the top or bottom edge of a shape. */
const top = (s: TopologyShape): [number, number] => [s.x + s.w / 2, s.y];
const bottom = (s: TopologyShape): [number, number] => [s.x + s.w / 2, s.y + s.h];

function layered(): Topology {
  const bands = ["Presentation", "Business", "Persistence"].map((label, i) => box(60, 8 + i * 40, 200, 30, label, label === "Business"));
  const store = db(100, 130, 120, 44, "Database");
  return {
    description: "horizontal layers stacked on top of each other, each calling only the layer below, down to the database",
    shapes: [...bands, store],
    edges: [edge(bottom(bands[0]), top(bands[1])), edge(bottom(bands[1]), top(bands[2])), edge(bottom(bands[2]), top(store))],
  };
}

function modularMonolith(): Topology {
  const unit: TopologyShape = { kind: "group", x: 16, y: 6, w: 288, h: 112, label: "Single deployment unit" };
  const modules = ["Orders", "Billing", "Catalog", "Users"].map((label, i) => box(30 + i * 68, 40, 56, 56, label, true));
  const store = db(110, 132, 100, 42, "Database");
  return {
    description: "one deployment unit divided into domain modules, sharing one database",
    shapes: [unit, ...modules, store],
    edges: [edge(bottom(unit), top(store))],
  };
}

function microkernel(): Topology {
  const core = box(120, 70, 80, 40, "Core system", true);
  const plugins = [box(16, 18, 84, 36, "Plug-in"), box(220, 18, 84, 36, "Plug-in"), box(16, 126, 84, 36, "Plug-in"), box(220, 126, 84, 36, "Plug-in")];
  return {
    description: "a core system with plug-in components attached around it",
    shapes: [core, ...plugins],
    edges: [
      edge([100, 36], [120, 78]),
      edge([220, 36], [200, 78]),
      edge([100, 144], [120, 102]),
      edge([220, 144], [200, 102]),
    ],
  };
}

function microservices(): Topology {
  const gateway = box(90, 6, 140, 28, "API gateway", true);
  const services = [0, 1, 2, 3].map((i) => box(16 + i * 76, 62, 60, 34, "Service"));
  const stores = services.map((s) => db(s.x + 8, 122, 44, 34, "DB"));
  return {
    description: "an API gateway in front of many small services, each with its own database",
    shapes: [gateway, ...services, ...stores],
    edges: [...services.map((s) => edge(bottom(gateway), top(s))), ...services.map((s, i) => edge(bottom(s), top(stores[i])))],
  };
}

/** Four services, each with its own database drawn inside it, in a row at `y`. */
function servicesWithOwnData(y: number): TopologyShape[] {
  return [0, 1, 2, 3].flatMap((i) => {
    const service = { ...box(12 + i * 76, y, 68, 56, "Service"), labelTop: true };
    return [service, db(service.x + 12, y + 24, 44, 28, "DB")];
  });
}

function microservicesOrchestrated(): Topology {
  const gateway = box(100, 4, 120, 24, "API gateway");
  const orchestrator = box(100, 46, 120, 28, "Orchestrator", true);
  const shapes = servicesWithOwnData(112);
  const services = shapes.filter((s) => s.kind === "box");
  return {
    description: "an API gateway in front of a central orchestrator that directs each service; each service has its own database",
    shapes: [gateway, orchestrator, ...shapes],
    edges: [edge(bottom(gateway), top(orchestrator)), ...services.map((s) => edge(bottom(orchestrator), top(s)))],
  };
}

function microservicesChoreographed(): Topology {
  const gateway = box(12, 4, 120, 24, "API gateway");
  const shapes = servicesWithOwnData(46);
  const services = shapes.filter((s) => s.kind === "box");
  const broker = box(10, 132, 300, 26, "Event broker", true);
  return {
    description: "services that publish and react to each other's events through an event broker, with no central coordinator; each service has its own database",
    shapes: [gateway, ...shapes, broker],
    edges: [edge(bottom(gateway), [services[0].x + services[0].w / 2, services[0].y]), ...services.map((s) => ({ ...edge(bottom(s), [s.x + s.w / 2, broker.y], true), both: true }))],
  };
}

function serviceBased(): Topology {
  const ui = box(60, 6, 200, 28, "User interface");
  const services = ["Orders", "Billing", "Shipping"].map((label, i) => box(20 + i * 100, 60, 80, 40, label, true));
  const store = db(80, 128, 160, 46, "Shared database");
  return {
    description: "a user interface over a few coarse-grained domain services that share one database",
    shapes: [ui, ...services, store],
    edges: [...services.map((s) => edge(bottom(ui), top(s))), ...services.map((s) => edge(bottom(s), top(store)))],
  };
}

function serviceOriented(): Topology {
  const business = [0, 1, 2].map((i) => box(14 + i * 104, 6, 84, 30, "Business svc"));
  const hub = box(10, 70, 300, 30, "Integration hub (ESB)", true);
  const enterprise = [0, 1, 2].map((i) => box(14 + i * 104, 138, 84, 30, "Enterprise svc"));
  return {
    description: "business services and enterprise services connected through a central integration hub",
    shapes: [...business, hub, ...enterprise],
    edges: [...business.map((s) => edge(bottom(s), [s.x + s.w / 2, hub.y])), ...enterprise.map((s) => edge([s.x + s.w / 2, hub.y + hub.h], top(s)))],
  };
}

function eventDriven(): Topology {
  const producers = [0, 1, 2].map((i) => box(8, 20 + i * 57, 76, 26, "Producer"));
  const broker = box(122, 60, 76, 60, "Broker", true);
  const consumers = [0, 1, 2].map((i) => box(236, 20 + i * 57, 76, 26, "Consumer"));
  return {
    description: "producers publish events to a broker, which delivers them asynchronously to consumers",
    shapes: [...producers, broker, ...consumers],
    edges: [
      ...producers.map((p, i) => edge([p.x + p.w, p.y + p.h / 2], [broker.x, broker.y + 15 + i * 15], true)),
      ...consumers.map((c, i) => edge([broker.x + broker.w, broker.y + 15 + i * 15], [c.x, c.y + c.h / 2], true)),
    ],
  };
}

function spaceBased(): Topology {
  const units = [0, 1, 2].map((i) => ({ ...box(10 + i * 104, 6, 92, 58, "Processing unit"), labelTop: true }));
  const grids = units.map((u) => box(u.x + 12, u.y + 32, 68, 20, "Memory grid"));
  const bar = box(10, 86, 300, 26, "Replicated data grid + messaging", true);
  const store = db(110, 134, 100, 40, "Database");
  return {
    description: "processing units with in-memory data grids, replicated through a shared grid and written to the database asynchronously",
    shapes: [...units, ...grids, bar, store],
    edges: [...units.map((u) => edge(bottom(u), [u.x + u.w / 2, bar.y])), edge(bottom(bar), top(store), true)],
  };
}

function pipeline(): Topology {
  const stages = [box(6, 70, 64, 40, "Source"), box(88, 70, 64, 40, "Filter", true), box(170, 70, 64, 40, "Filter", true), box(252, 70, 62, 40, "Sink")];
  return {
    description: "data flowing one way from a source through a chain of filters to a sink",
    shapes: stages,
    edges: stages.slice(1).map((s, i) => edge([stages[i].x + stages[i].w, 90], [s.x, 90])),
  };
}

function hexagonal(): Topology {
  const ports: TopologyShape = { kind: "group", x: 84, y: 28, w: 152, h: 124, label: "Ports" };
  const core = box(110, 66, 100, 48, "Domain core", true);
  const api = box(6, 40, 66, 30, "REST API");
  const tests = box(6, 110, 66, 30, "Test driver");
  const store = db(250, 34, 64, 44, "Database");
  const email = box(250, 110, 64, 30, "Email");
  return {
    description:
      "a domain core inside a boundary of ports, driven by adapters such as an API and a test driver, and driving adapters such as a database and email",
    shapes: [ports, core, api, tests, store, email],
    edges: [
      edge([api.x + api.w, 55], [core.x, 80]),
      edge([tests.x + tests.w, 125], [core.x, 100]),
      edge([core.x + core.w, 80], [store.x, 56]),
      edge([core.x + core.w, 100], [email.x, 125]),
    ],
  };
}

function serverless(): Topology {
  const gateway = box(16, 6, 120, 28, "API gateway");
  const source = box(184, 6, 120, 28, "Event source");
  const functions = [0, 1, 2, 3].map((i) => box(16 + i * 76, 66, 60, 34, "Function", true));
  const store = db(40, 132, 100, 42, "Managed DB");
  const queue = box(180, 136, 100, 34, "Managed queue");
  return {
    description:
      "an API gateway and event sources triggering short-lived functions on demand, which keep their state in managed databases and queues",
    shapes: [gateway, source, ...functions, store, queue],
    edges: [
      edge(bottom(gateway), top(functions[0])),
      edge(bottom(gateway), top(functions[1])),
      edge(bottom(source), top(functions[2]), true),
      edge(bottom(source), top(functions[3]), true),
      edge(bottom(functions[0]), top(store)),
      edge(bottom(functions[1]), top(store)),
      edge(bottom(functions[2]), top(queue), true),
      edge(bottom(functions[3]), top(queue), true),
    ],
  };
}

function cellBased(): Topology {
  // The router and control plane span all cells so every link is a vertical edge long enough to show its line.
  const router = box(10, 2, 300, 22, "Cell router", true);
  const cells: TopologyShape[] = [0, 1, 2].map((i) => ({ kind: "group", x: 10 + i * 104, y: 50, w: 92, h: 84, label: "Cell" }));
  const inner = cells.flatMap((c) => [box(c.x + 12, c.y + 20, 68, 24, "Services"), db(c.x + 16, c.y + 52, 60, 28, "DB")]);
  const control = box(10, 156, 300, 22, "Control plane");
  return {
    description:
      "a thin cell router sending each customer to one of several identical, isolated cells, each a full copy of the services and data, managed by a shared control plane",
    shapes: [router, ...cells, ...inner, control],
    edges: [
      ...cells.map((c) => edge([c.x + c.w / 2, router.y + router.h], top(c))),
      ...cells.map((c) => edge([c.x + c.w / 2, control.y], bottom(c), true)),
    ],
  };
}

export const TOPOLOGIES: Record<string, Topology> = {
  layered: layered(),
  "modular-monolith": modularMonolith(),
  hexagonal: hexagonal(),
  serverless: serverless(),
  "cell-based": cellBased(),
  microkernel: microkernel(),
  microservices: microservices(),
  "service-based": serviceBased(),
  "service-oriented": serviceOriented(),
  "event-driven": eventDriven(),
  "space-based": spaceBased(),
  pipeline: pipeline(),
};

const MICROSERVICES_BY_PATTERN: Record<string, Topology> = {
  orchestration: microservicesOrchestrated(),
  choreography: microservicesChoreographed(),
};

/** The schematic for a style; Microservices is drawn by its integration pattern when one is chosen. */
export function topologyFor(styleId: string, integrationPattern: string): Topology | undefined {
  if (styleId === "microservices" && MICROSERVICES_BY_PATTERN[integrationPattern]) return MICROSERVICES_BY_PATTERN[integrationPattern];
  return TOPOLOGIES[styleId];
}
