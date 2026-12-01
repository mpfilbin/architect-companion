export interface StyleProfile {
  id: string;
  name: string;
  summary: string;
  when: string;
  pitfalls: string[];
  blockKinds: string[];
  topology: Topology;
  partitioning: "technical" | "domain";
  /** Relative overall cost from the worksheet, 1 ($) to 5 ($$$$$). */
  costTier: number;
  /** True when the ratings come from the Architecture Styles Worksheet. */
  fromWorksheet: boolean;
  ratings: Record<string, number>;
}

export type Topology = "monolithic" | "distributed";

export const TOPOLOGIES: { id: Topology; label: string; description: string }[] = [
  {
    id: "monolithic",
    label: "Monolithic",
    description: "Deployed as a single unit. Cheaper and simpler, with limited scale and fault isolation.",
  },
  {
    id: "distributed",
    label: "Distributed",
    description: "Deployed as multiple units over a network. More scalable and resilient, at a higher cost.",
  },
];

export interface CharacteristicDef {
  id: string;
  name: string;
  category: "Operational" | "Structural" | "Cross-cutting";
  definition: string;
}

export interface Tension {
  leftId: string;
  rightId: string;
  note: string;
}

export interface DiagramStarter {
  id: string;
  label: string;
  type: string;
  source: string;
}

interface WorksheetRatings {
  maintainability: number;
  testability: number;
  deployability: number;
  simplicity: number;
  scalability: number;
  elasticity: number;
  /** Worksheet "responsiveness", stored under the performance characteristic. */
  responsiveness: number;
  faultTolerance: number;
  evolvability: number;
  abstraction: number;
  interoperability: number;
}

/** Characteristics not on the worksheet, kept as the app's own estimates. */
interface ExtraRatings {
  agility: number;
  security: number;
  availability: number;
}

/** Builds a rating profile. Cost is inverted from the $ tier so 5 means cheapest. */
const fit = (
  costTier: number,
  sheet: WorksheetRatings,
  extra: ExtraRatings,
): Record<string, number> => ({
  agility: extra.agility,
  deployability: sheet.deployability,
  scalability: sheet.scalability,
  elasticity: sheet.elasticity,
  "fault-tolerance": sheet.faultTolerance,
  performance: sheet.responsiveness,
  simplicity: sheet.simplicity,
  cost: 6 - costTier,
  testability: sheet.testability,
  evolvability: sheet.evolvability,
  security: extra.security,
  availability: extra.availability,
  maintainability: sheet.maintainability,
  abstraction: sheet.abstraction,
  interoperability: sheet.interoperability,
});

const sheet = (
  maintainability: number,
  testability: number,
  deployability: number,
  simplicity: number,
  scalability: number,
  elasticity: number,
  responsiveness: number,
  faultTolerance: number,
  evolvability: number,
  abstraction: number,
  interoperability: number,
): WorksheetRatings => ({
  maintainability,
  testability,
  deployability,
  simplicity,
  scalability,
  elasticity,
  responsiveness,
  faultTolerance,
  evolvability,
  abstraction,
  interoperability,
});

export const STYLES: StyleProfile[] = [
  {
    id: "layered",
    name: "Layered / N-tier",
    summary: "Presentation, domain, and data responsibilities stacked in layers, often deployed as a few tiers.",
    when: "The domain is well understood, the team is small or medium, and a single deployable is acceptable.",
    pitfalls: [
      "Layers become a dumping ground and calls skip downward only on paper.",
      "The whole tier ships together, so one change redeploys everything.",
      "Scaling means copying the entire tier, not the hot path.",
    ],
    blockKinds: ["Tier", "Layer"],
    topology: "monolithic",
    partitioning: "technical",
    costTier: 1,
    fromWorksheet: true,
    ratings: fit(1, sheet(1, 2, 1, 5, 1, 1, 3, 1, 1, 1, 1), { agility: 2, security: 3, availability: 3 }),
  },
  {
    id: "modular-monolith",
    name: "Modular monolith",
    summary: "One deployable, split into modules with explicit public interfaces and private internals.",
    when: "You want module boundaries now, without paying distributed-systems costs before you need them.",
    pitfalls: [
      "Boundaries erode if modules share a database schema casually.",
      "A single process still fails and deploys as a unit.",
      "Without enforcement, it collapses back into a layered ball of mud.",
    ],
    blockKinds: ["Module"],
    topology: "monolithic",
    partitioning: "domain",
    costTier: 1,
    fromWorksheet: true,
    ratings: fit(1, sheet(2, 2, 2, 5, 1, 1, 3, 1, 1, 1, 1), { agility: 4, security: 3, availability: 3 }),
  },
  {
    id: "hexagonal",
    name: "Hexagonal / Ports and adapters",
    summary: "A domain core that depends on nothing. Ports define what it needs, and adapters plug in the UI, database, and other systems.",
    when: "Business rules should outlive frameworks and infrastructure, and you want to test them without a database or UI.",
    pitfalls: [
      "Ports and mappings add indirection that a simple CRUD app does not need.",
      "Domain types leak into adapters, or framework types leak into the core.",
      "It shapes the code, not the deployment. Scale and failure stay those of a monolith.",
    ],
    blockKinds: ["Domain core", "Port", "Adapter"],
    topology: "monolithic",
    partitioning: "domain",
    costTier: 1,
    fromWorksheet: false,
    ratings: fit(1, sheet(3, 5, 2, 3, 1, 1, 3, 1, 3, 4, 3), { agility: 4, security: 3, availability: 3 }),
  },
  {
    id: "microkernel",
    name: "Microkernel / plugin",
    summary: "A small core owns the lifecycle. Features arrive as plugins through a stable extension API.",
    when: "Customers or teams need to add behavior without changing the core, as in products and platforms.",
    pitfalls: [
      "The plugin API becomes the product. A breaking change is expensive.",
      "Plugins can starve the core if isolation is weak.",
      "Versioning plugins against the core needs a real compatibility policy.",
    ],
    blockKinds: ["Core", "Plugin"],
    topology: "monolithic",
    partitioning: "domain",
    costTier: 1,
    fromWorksheet: true,
    ratings: fit(1, sheet(3, 3, 3, 4, 1, 1, 3, 1, 3, 3, 3), { agility: 4, security: 3, availability: 3 }),
  },
  {
    id: "microservices",
    name: "Microservices",
    summary: "Independently deployable services, each owning its data and released on its own cadence.",
    when: "Teams, scale, or release independence are already painful, and you can operate a distributed system.",
    pitfalls: [
      "Distributed transactions and chatty calls replace in-process method calls.",
      "Operational cost, observability, and data ownership dominate the design.",
      "A distributed monolith is easy to build and hard to unwind.",
    ],
    blockKinds: ["Service"],
    topology: "distributed",
    partitioning: "domain",
    costTier: 5,
    fromWorksheet: true,
    ratings: fit(5, sheet(5, 5, 5, 1, 5, 4, 2, 5, 5, 1, 3), { agility: 4, security: 3, availability: 4 }),
  },
  {
    id: "service-based",
    name: "Service-based",
    summary: "A handful of coarse services, often sharing a database, sitting between a monolith and microservices.",
    when: "You need some deploy separation, but domain boundaries are not sharp enough for service-per-aggregate.",
    pitfalls: [
      "A shared database recreates coupling through the schema.",
      "Services stay too large to own a single change stream.",
      "It can stall as a permanent halfway house.",
    ],
    blockKinds: ["Service", "Shared data"],
    topology: "distributed",
    partitioning: "domain",
    costTier: 2,
    fromWorksheet: true,
    ratings: fit(2, sheet(4, 4, 4, 3, 3, 2, 3, 4, 4, 1, 2), { agility: 3, security: 3, availability: 3 }),
  },
  {
    id: "service-oriented",
    name: "Service-oriented",
    summary: "Enterprise services exposed through a shared integration layer, often an enterprise service bus, built for reuse.",
    when: "Many heterogeneous systems must interoperate and reuse shared business capabilities across the enterprise.",
    pitfalls: [
      "The integration hub becomes a bottleneck and a single point of coupling.",
      "Reuse ties services together, so one change ripples across many consumers.",
      "Technical partitioning spreads each business change across several layers of services.",
    ],
    blockKinds: ["Business service", "Enterprise service", "Integration hub"],
    topology: "distributed",
    partitioning: "technical",
    costTier: 4,
    fromWorksheet: true,
    ratings: fit(4, sheet(1, 1, 1, 1, 3, 3, 2, 3, 1, 5, 5), { agility: 1, security: 3, availability: 3 }),
  },
  {
    id: "event-driven",
    name: "Event-driven",
    summary: "Components publish facts. Others react. Coupling is in the event contract, not the call stack.",
    when: "Work is asynchronous, many consumers care about the same facts, or you need temporal decoupling.",
    pitfalls: [
      "Event schemas are public APIs and need evolution rules.",
      "Debugging a chain of reactions is harder than a stack trace.",
      "Ordering, duplication, and poison messages are product concerns.",
    ],
    blockKinds: ["Producer", "Consumer", "Broker"],
    topology: "distributed",
    partitioning: "technical",
    costTier: 3,
    fromWorksheet: true,
    ratings: fit(3, sheet(3, 2, 3, 2, 4, 3, 5, 5, 5, 4, 3), { agility: 4, security: 3, availability: 4 }),
  },
  {
    id: "space-based",
    name: "Space-based",
    summary: "Processing units share data and messaging grids so the system scales by adding units, not database connections.",
    when: "Variable, high load would crush a central database, and most work can be done from replicated in-memory data.",
    pitfalls: [
      "Data grids are specialized infrastructure with their own failure modes.",
      "Consistency across units is limited. Design for it explicitly.",
      "The style is rarely justified outside extreme elasticity needs.",
    ],
    blockKinds: ["Processing unit", "Data grid"],
    topology: "distributed",
    partitioning: "technical",
    costTier: 4,
    fromWorksheet: true,
    ratings: fit(4, sheet(3, 1, 3, 1, 5, 5, 5, 3, 3, 1, 2), { agility: 2, security: 2, availability: 5 }),
  },
  {
    id: "serverless",
    name: "Serverless",
    summary: "Short-lived functions run by the platform on demand, with state kept in managed databases, queues, and storage.",
    when: "Load is spiky or unpredictable, work splits into small event-triggered tasks, and you would rather not run servers.",
    pitfalls: [
      "Cold starts and execution time limits rule out some latency-sensitive or long-running work.",
      "Logic spreads across many functions and platform triggers, so the flow is hard to see and test locally.",
      "Pay-per-use is cheap at low volume but can cost more than servers under steady high load, and it ties you to one provider.",
    ],
    blockKinds: ["Function", "Event source", "Managed service"],
    topology: "distributed",
    partitioning: "domain",
    costTier: 2,
    fromWorksheet: false,
    ratings: fit(2, sheet(4, 2, 5, 2, 5, 5, 2, 4, 4, 2, 3), { agility: 4, security: 3, availability: 4 }),
  },
  {
    id: "cell-based",
    name: "Cell-based",
    summary: "Identical, isolated copies of the whole stack, called cells, each serving a slice of customers or data behind a thin router.",
    when: "At large scale, one failure or bad deploy must not reach every customer, and you can afford to run many copies.",
    pitfalls: [
      "Every cell is a full stack, so cost and operational load multiply with the cell count.",
      "Work that spans cells, such as global search or moving a customer, needs its own design.",
      "The router and control plane are shared, so they must stay small and very reliable.",
    ],
    blockKinds: ["Cell", "Cell router", "Control plane"],
    topology: "distributed",
    partitioning: "domain",
    costTier: 5,
    fromWorksheet: false,
    ratings: fit(5, sheet(4, 4, 5, 1, 5, 3, 3, 5, 4, 2, 2), { agility: 3, security: 4, availability: 5 }),
  },
  {
    id: "pipeline",
    name: "Pipeline",
    summary: "A series of stages. Each stage transforms the work item and hands it to the next.",
    when: "The problem is a flow of transformations: ingestion, enrichment, media, or ETL.",
    pitfalls: [
      "A slow stage caps the whole pipe unless stages buffer independently.",
      "Error handling mid-pipe needs a dead-letter and replay story.",
      "It is a poor fit for request/response user interaction.",
    ],
    blockKinds: ["Stage"],
    topology: "monolithic",
    partitioning: "technical",
    costTier: 1,
    fromWorksheet: false,
    ratings: fit(1, sheet(2, 3, 2, 5, 1, 1, 2, 1, 3, 2, 3), { agility: 3, security: 3, availability: 3 }),
  },
];

export const CHARACTERISTICS: CharacteristicDef[] = [
  { id: "agility", name: "Agility", category: "Structural", definition: "How quickly the team can change behavior and ship it safely." },
  { id: "deployability", name: "Deployability", category: "Structural", definition: "How independently and frequently parts of the system can be released." },
  { id: "scalability", name: "Scalability", category: "Operational", definition: "How well the system handles growth in users, data, or work." },
  { id: "elasticity", name: "Elasticity", category: "Operational", definition: "How quickly capacity can grow and shrink with load." },
  { id: "fault-tolerance", name: "Fault tolerance", category: "Operational", definition: "How the system continues useful work when parts fail." },
  { id: "performance", name: "Performance", category: "Operational", definition: "Latency, throughput, and responsiveness under the expected load." },
  { id: "simplicity", name: "Simplicity", category: "Structural", definition: "How little machinery a new engineer must hold in their head." },
  { id: "cost", name: "Cost", category: "Cross-cutting", definition: "Build cost and run cost, including people and platforms." },
  { id: "testability", name: "Testability", category: "Structural", definition: "How cheaply behavior can be proven before production." },
  { id: "evolvability", name: "Evolvability", category: "Structural", definition: "How safely the structure can change as the domain changes." },
  { id: "security", name: "Security", category: "Cross-cutting", definition: "How well the system resists misuse and protects data." },
  { id: "availability", name: "Availability", category: "Operational", definition: "How often the system can accept and complete work." },
  { id: "observability", name: "Observability", category: "Cross-cutting", definition: "How quickly you can explain what the system is doing from its outputs." },
  { id: "privacy", name: "Privacy", category: "Cross-cutting", definition: "How personal data is minimized, isolated, and deleted." },
  { id: "usability", name: "Usability", category: "Cross-cutting", definition: "How readily the intended person can complete the job." },
  { id: "compliance", name: "Compliance", category: "Cross-cutting", definition: "How the system meets regulatory and contractual duties." },
  { id: "interoperability", name: "Interoperability", category: "Cross-cutting", definition: "How cleanly the system exchanges work with other systems." },
  { id: "maintainability", name: "Maintainability", category: "Structural", definition: "How cheaply defects can be found and fixed." },
  { id: "abstraction", name: "Abstraction", category: "Structural", definition: "How well consumers are shielded from the implementation details behind an interface." },
  { id: "modularity", name: "Modularity", category: "Structural", definition: "How well change in one part stays in that part." },
  { id: "reliability", name: "Reliability", category: "Operational", definition: "How consistently the system does the right thing over time without failing." },
  { id: "resilience", name: "Resilience", category: "Operational", definition: "How well the system absorbs disruption and returns to normal service." },
  { id: "recoverability", name: "Recoverability", category: "Operational", definition: "How quickly and completely service and data come back after a failure." },
  { id: "durability", name: "Durability", category: "Operational", definition: "How surely stored data survives failures, upgrades, and the passage of time." },
  { id: "robustness", name: "Robustness", category: "Operational", definition: "How well the system copes with invalid input, unexpected conditions, and misuse without breaking." },
  { id: "efficiency", name: "Efficiency", category: "Operational", definition: "How little compute, memory, storage, and energy the system spends for the work it does." },
  { id: "stability", name: "Stability", category: "Operational", definition: "How steadily the system behaves under sustained load, without drift or surprise." },
  { id: "safety", name: "Safety", category: "Operational", definition: "How well the system avoids harm to people, property, and the environment." },
  { id: "operability", name: "Operability", category: "Operational", definition: "How easily the people running the system can keep it healthy day to day." },
  { id: "extensibility", name: "Extensibility", category: "Structural", definition: "How easily new behavior can be added without changing what already works." },
  { id: "portability", name: "Portability", category: "Structural", definition: "How readily the system moves between platforms, clouds, and environments." },
  { id: "reusability", name: "Reusability", category: "Structural", definition: "How readily its parts can be used again in other systems and contexts." },
  { id: "configurability", name: "Configurability", category: "Structural", definition: "How much behavior can be changed through settings instead of code changes." },
  { id: "debuggability", name: "Debuggability", category: "Structural", definition: "How quickly a defect can be located and understood in a running or failed system." },
  { id: "installability", name: "Installability", category: "Structural", definition: "How easily the system can be set up, and removed again, in a target environment." },
  { id: "upgradability", name: "Upgradability", category: "Structural", definition: "How safely an installed system can move to a newer version." },
  { id: "supportability", name: "Supportability", category: "Structural", definition: "How easily problems in the field can be diagnosed, repaired, and supported (also called serviceability)." },
  { id: "localizability", name: "Localizability", category: "Structural", definition: "How readily the system can be adapted to other languages, regions, and cultures." },
  { id: "composability", name: "Composability", category: "Structural", definition: "How freely its parts can be combined in new ways to build larger behavior." },
  { id: "auditability", name: "Auditability", category: "Cross-cutting", definition: "How completely actions and changes can be reconstructed and examined after the fact." },
  { id: "accessibility", name: "Accessibility", category: "Cross-cutting", definition: "How well people with disabilities and different needs can use the system." },
  { id: "confidentiality", name: "Confidentiality", category: "Cross-cutting", definition: "How well information is kept from people and systems that must not see it." },
  { id: "integrity", name: "Integrity", category: "Cross-cutting", definition: "How well data and behavior are protected from unauthorized or accidental change." },
  { id: "traceability", name: "Traceability", category: "Cross-cutting", definition: "How clearly each requirement, decision, and change can be followed to what it affects." },
  { id: "transparency", name: "Transparency", category: "Cross-cutting", definition: "How visible the system's behavior, state, and decisions are to those affected by it." },
  { id: "sustainability", name: "Sustainability", category: "Cross-cutting", definition: "How well the system limits its long-term environmental, social, and economic footprint." },
  { id: "correctness", name: "Correctness", category: "Cross-cutting", definition: "How exactly the system's results match what its specification requires." },
  { id: "learnability", name: "Learnability", category: "Cross-cutting", definition: "How quickly a new user can become productive without help." },
];

export const TENSIONS: Tension[] = [
  { leftId: "performance", rightId: "security", note: "Checks, encryption, and audit trails add latency on the hot path." },
  { leftId: "scalability", rightId: "simplicity", note: "Horizontal scale adds distribution, retries, and operational machinery." },
  { leftId: "agility", rightId: "availability", note: "Faster change leaves less time to prove failure behavior." },
  { leftId: "cost", rightId: "availability", note: "Redundancy and extra regions buy uptime with money." },
  { leftId: "elasticity", rightId: "cost", note: "Scale-to-zero saves idle cost and can add cold-start and platform cost." },
  { leftId: "fault-tolerance", rightId: "simplicity", note: "Isolation, replication, and fallbacks are more moving parts." },
  { leftId: "deployability", rightId: "simplicity", note: "Independent releases need contracts, pipelines, and ownership." },
  { leftId: "performance", rightId: "evolvability", note: "Specialized shortcuts often harden the structure around today's load." },
  { leftId: "security", rightId: "usability", note: "Stronger proof of identity usually adds steps for the person." },
  { leftId: "privacy", rightId: "interoperability", note: "Sharing less data makes integration and analytics harder." },
  { leftId: "extensibility", rightId: "simplicity", note: "Hooks, plug-in points, and configuration add concepts that most users never need." },
  { leftId: "portability", rightId: "performance", note: "Abstracting away the platform gives up platform-specific optimizations." },
  { leftId: "auditability", rightId: "performance", note: "Recording every action costs time and storage on the hot path." },
  { leftId: "reliability", rightId: "cost", note: "More reliability means redundancy, testing, and operations staff, and all of it costs money." },
  { leftId: "accessibility", rightId: "cost", note: "Supporting more assistive needs adds design, build, and test effort." },
];

export const DIAGRAM_TYPES: { id: string; label: string }[] = [
  { id: "plantuml", label: "PlantUML" },
  { id: "c4plantuml", label: "C4 PlantUML" },
  { id: "mermaid", label: "Mermaid" },
  { id: "graphviz", label: "Graphviz" },
  { id: "d2", label: "D2" },
  { id: "structurizr", label: "Structurizr" },
  { id: "bpmn", label: "BPMN" },
  { id: "ditaa", label: "ditaa" },
  { id: "blockdiag", label: "blockdiag" },
  { id: "erd", label: "ERD" },
  { id: "excalidraw", label: "Excalidraw" },
];

export const DIAGRAM_STARTERS: DiagramStarter[] = [
  {
    id: "logical",
    label: "Logical / component",
    type: "plantuml",
    source: `@startuml
title Logical view
package "System" {
  [API] --> [Domain]
  [Domain] --> [Data]
}
@enduml
`,
  },
  {
    id: "deployment",
    label: "Physical / deployment",
    type: "plantuml",
    source: `@startuml
title Physical view
node "Region" {
  node "App host" {
    artifact "Service"
  }
  database "Database"
}
@enduml
`,
  },
  {
    id: "plantuml-class",
    label: "Class",
    type: "plantuml",
    source: `@startuml
title Class diagram
class Customer {
  +id: UUID
  +name: String
}
class Order {
  +id: UUID
  +placedAt: DateTime
  +total(): Money
}
class OrderLine {
  +quantity: Int
  +price: Money
}
Customer "1" -- "*" Order : places
Order "1" *-- "1..*" OrderLine : contains
@enduml
`,
  },
  {
    id: "plantuml-object",
    label: "Object",
    type: "plantuml",
    source: `@startuml
title Object diagram
object "alice : Customer" as alice {
  name = "Alice"
}
object "order42 : Order" as order42 {
  placedAt = 2026-01-15
}
object "line1 : OrderLine" as line1 {
  quantity = 2
}
alice -- order42 : places
order42 *-- line1
@enduml
`,
  },
  {
    id: "plantuml-er",
    label: "Entity-relationship",
    type: "plantuml",
    source: `@startuml
title Entity-relationship
hide circle
skinparam linetype ortho
entity Customer {
  *id : number <<PK>>
  --
  name : text
}
entity "Order" as orders {
  *id : number <<PK>>
  --
  *customer_id : number <<FK>>
  placed_at : timestamp
}
entity OrderLine {
  *order_id : number <<FK>>
  *line_no : number
  --
  quantity : number
}
Customer ||--o{ orders : places
orders ||--|{ OrderLine : contains
@enduml
`,
  },
  {
    id: "plantuml-usecase",
    label: "Use case",
    type: "plantuml",
    source: `@startuml
title Use case
left to right direction
actor Customer
actor "Payment provider" as payments
rectangle "Shop" {
  usecase "Browse catalog" as browse
  usecase "Place order" as place
  usecase "Pay" as pay
}
Customer --> browse
Customer --> place
place ..> pay : <<include>>
pay --> payments
@enduml
`,
  },
  {
    id: "plantuml-activity",
    label: "Activity",
    type: "plantuml",
    source: `@startuml
title Activity
start
:Receive order;
if (In stock?) then (yes)
  :Reserve items;
  fork
    :Take payment;
  fork again
    :Prepare shipment;
  end fork
  :Ship order;
else (no)
  :Notify customer;
endif
stop
@enduml
`,
  },
  {
    id: "plantuml-state",
    label: "State",
    type: "plantuml",
    source: `@startuml
title Order state
[*] --> Placed
Placed --> Paid : payment received
Placed --> Cancelled : customer cancels
Paid --> Shipped : dispatched
Shipped --> Delivered : signed for
Cancelled --> [*]
Delivered --> [*]
@enduml
`,
  },
  {
    id: "plantuml-sequence",
    label: "Sequence",
    type: "plantuml",
    source: `@startuml
title Sequence
actor User
participant API
participant Domain
database Database
User -> API : Request
API -> Domain : Command
Domain -> Database : Save
Database --> Domain : Saved
Domain --> API : Result
API --> User : Response
@enduml
`,
  },
  {
    id: "plantuml-timing",
    label: "Timing",
    type: "plantuml",
    source: `@startuml
title Timing
concise "User" as user
robust "Web server" as web
@0
user is Idle
web is Idle
@100
user is Waiting
web is Processing
@300
web is Idle
user is Idle
@enduml
`,
  },
  {
    id: "sequence",
    label: "Sequence",
    type: "mermaid",
    source: `sequenceDiagram
  actor User
  participant API
  participant Domain
  User->>API: Request
  API->>Domain: Command
  Domain-->>API: Result
  API-->>User: Response
`,
  },
  {
    id: "c4",
    label: "System context",
    type: "c4plantuml",
    source: `@startuml
!include <C4/C4_Context>
Person(user, "User", "A person using the system")
System(sys, "System", "The system under design")
Rel(user, sys, "Uses")
@enduml
`,
  },
  {
    id: "c4-container",
    label: "Container",
    type: "c4plantuml",
    source: `@startuml
!include <C4/C4_Container>
Person(user, "User", "A person using the system")
System_Boundary(sys, "System") {
  Container(web, "Web app", "Browser", "The user interface")
  Container(api, "API", "Service", "Handles requests and business rules")
  ContainerDb(db, "Database", "Relational database", "Stores the system's data")
}
Rel(user, web, "Uses", "HTTPS")
Rel(web, api, "Calls", "JSON/HTTPS")
Rel(api, db, "Reads and writes", "SQL")
@enduml
`,
  },
  {
    id: "c4-component",
    label: "Component",
    type: "c4plantuml",
    source: `@startuml
!include <C4/C4_Component>
Container(web, "Web app", "Browser", "The user interface")
ContainerDb(db, "Database", "Relational database", "Stores the system's data")
Container_Boundary(api, "API") {
  Component(controller, "Controller", "HTTP handler", "Accepts requests")
  Component(service, "Domain service", "Module", "Applies the business rules")
  Component(repository, "Repository", "Data access", "Loads and saves data")
}
Rel(web, controller, "Calls", "JSON/HTTPS")
Rel(controller, service, "Uses")
Rel(service, repository, "Uses")
Rel(repository, db, "Reads and writes", "SQL")
@enduml
`,
  },
  {
    id: "c4-dynamic",
    label: "Dynamic",
    type: "c4plantuml",
    source: `@startuml
!include <C4/C4_Dynamic>
Person(user, "User", "A person using the system")
Container(web, "Web app", "Browser", "The user interface")
Container(api, "API", "Service", "Handles requests and business rules")
ContainerDb(db, "Database", "Relational database", "Stores the system's data")
Rel(user, web, "Submits an order")
Rel(web, api, "Sends the order", "JSON/HTTPS")
Rel(api, db, "Saves the order", "SQL")
@enduml
`,
  },
  {
    id: "c4-deployment",
    label: "Deployment",
    type: "c4plantuml",
    source: `@startuml
!include <C4/C4_Deployment>
Deployment_Node(region, "Cloud region", "Cloud provider") {
  Deployment_Node(host, "App host", "Container runtime") {
    Container(api, "API", "Service", "Handles requests and business rules")
  }
  Deployment_Node(dbhost, "Managed database", "Database service") {
    ContainerDb(db, "Database", "Relational database", "Stores the system's data")
  }
}
Rel(api, db, "Reads and writes", "SQL")
@enduml
`,
  },
  {
    id: "mermaid",
    label: "Flowchart",
    type: "mermaid",
    source: `flowchart LR
  User --> API --> Domain --> Data
`,
  },
  {
    id: "mermaid-class",
    label: "Class",
    type: "mermaid",
    source: `classDiagram
  class Customer {
    +UUID id
    +String name
  }
  class Order {
    +UUID id
    +DateTime placedAt
    +total() Money
  }
  class OrderLine {
    +int quantity
    +Money price
  }
  Customer "1" --> "*" Order : places
  Order "1" *-- "1..*" OrderLine : contains
`,
  },
  {
    id: "mermaid-er",
    label: "Entity-relationship",
    type: "mermaid",
    source: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_LINE : contains
  CUSTOMER {
    int id PK
    string name
  }
  ORDER {
    int id PK
    int customer_id FK
    datetime placed_at
  }
  ORDER_LINE {
    int order_id FK
    int line_no
    int quantity
  }
`,
  },
  {
    id: "mermaid-state",
    label: "State",
    type: "mermaid",
    source: `stateDiagram-v2
  [*] --> Placed
  Placed --> Paid : payment received
  Placed --> Cancelled : customer cancels
  Paid --> Shipped : dispatched
  Shipped --> Delivered : signed for
  Cancelled --> [*]
  Delivered --> [*]
`,
  },
  {
    id: "graphviz",
    label: "Graphviz",
    type: "graphviz",
    source: `digraph G {
  rankdir=LR;
  User -> API -> Domain -> Data;
}
`,
  },
  {
    id: "d2",
    label: "D2",
    type: "d2",
    source: `User -> API -> Domain -> Data
`,
  },
  {
    id: "structurizr",
    label: "Structurizr",
    type: "structurizr",
    source: `workspace {
  model {
    user = person "User"
    system = softwareSystem "System"
    user -> system "Uses"
  }
  views {
    systemContext system "Context" {
      include *
      autolayout lr
    }
  }
}
`,
  },
  {
    id: "bpmn",
    label: "BPMN",
    type: "bpmn",
    source: `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" targetNamespace="http://architect.local/bpmn">
  <process id="Process_1" isExecutable="false">
    <startEvent id="start" name="Start"/>
    <task id="task" name="Do the work"/>
    <endEvent id="end" name="End"/>
    <sequenceFlow id="f1" sourceRef="start" targetRef="task"/>
    <sequenceFlow id="f2" sourceRef="task" targetRef="end"/>
  </process>
  <bpmndi:BPMNDiagram id="Diagram_1">
    <bpmndi:BPMNPlane id="Plane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="start_di" bpmnElement="start">
        <dc:Bounds x="100" y="100" width="36" height="36"/>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="task_di" bpmnElement="task">
        <dc:Bounds x="190" y="78" width="100" height="80"/>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="end_di" bpmnElement="end">
        <dc:Bounds x="344" y="100" width="36" height="36"/>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="f1_di" bpmnElement="f1">
        <di:waypoint x="136" y="118"/>
        <di:waypoint x="190" y="118"/>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="f2_di" bpmnElement="f2">
        <di:waypoint x="290" y="118"/>
        <di:waypoint x="344" y="118"/>
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</definitions>
`,
  },
  {
    id: "ditaa",
    label: "ditaa",
    type: "ditaa",
    source: `+--------+     +--------+
| Client |---->| Server |
+--------+     +--------+
`,
  },
  {
    id: "blockdiag",
    label: "blockdiag",
    type: "blockdiag",
    source: `blockdiag {
  Client -> API -> Database;
}
`,
  },
  {
    id: "erd",
    label: "ERD",
    type: "erd",
    source: `[User]
*id
name
email
`,
  },
];

/** The id the New diagram dialog uses for an empty diagram in the chosen syntax. */
export const BLANK_STARTER_ID = "blank";

/** The syntaxes the New diagram dialog offers. Excalidraw drawings are made from the Sketches panel. */
export const DIAGRAM_SYNTAXES = DIAGRAM_TYPES.filter((type) => type.id !== "excalidraw");

/** The smallest source each syntax renders through Kroki, which rejects an empty diagram. */
const BLANK_SOURCES: Record<string, string> = {
  plantuml: "@startuml\ntitle Diagram\n@enduml\n",
  c4plantuml: "@startuml\n!include <C4/C4_Context>\n\n@enduml\n",
  mermaid: "flowchart LR\n",
  graphviz: "digraph G {\n}\n",
  d2: "Start here\n",
  structurizr: `workspace {
  model {
    system = softwareSystem "System"
  }
  views {
    systemContext system "Context" {
      include *
      autolayout lr
    }
  }
}
`,
  bpmn: `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" targetNamespace="http://architect.local/bpmn">
  <process id="Process_1" isExecutable="false">
    <startEvent id="start" name="Start"/>
  </process>
  <bpmndi:BPMNDiagram id="Diagram_1">
    <bpmndi:BPMNPlane id="Plane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="start_di" bpmnElement="start">
        <dc:Bounds x="100" y="100" width="36" height="36"/>
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</definitions>
`,
  ditaa: "+------------+\n| Start here |\n+------------+\n",
  blockdiag: "blockdiag {\n}\n",
  erd: "# Start here\n",
};

/** The starters for one syntax: its own examples, then Blank. Empty for a syntax the dialog does not offer. */
export function startersFor(type: string): DiagramStarter[] {
  if (!DIAGRAM_SYNTAXES.some((syntax) => syntax.id === type)) return [];
  const blank: DiagramStarter = { id: BLANK_STARTER_ID, label: "Blank", type, source: BLANK_SOURCES[type] ?? "" };
  return [...DIAGRAM_STARTERS.filter((starter) => starter.type === type), blank];
}

export const ELICITATION: { category: string; type: RequirementType; questions: string[] }[] = [
  {
    category: "Functional",
    type: "functional",
    questions: [
      "Who is the primary person, and what job are they trying to finish?",
      "What must the system do in the first release?",
      "What inputs and outputs cross the system boundary?",
      "Which workflows are explicitly out of scope?",
    ],
  },
  {
    category: "Quality",
    type: "non-functional",
    questions: [
      "What response time is acceptable for the primary interaction, and how will you measure it?",
      "How many concurrent users or events must it handle, and at what growth rate?",
      "How much downtime is acceptable, over what period?",
      "What data must be protected, and from whom?",
    ],
  },
  {
    category: "Constraints",
    type: "technical-constraint",
    questions: [
      "Which existing systems must this integrate with?",
      "Which technology, vendor, or regulatory choices are already fixed?",
      "What budget or date cannot move?",
      "What skills does the team already have?",
    ],
  },
  {
    category: "Assumptions",
    type: "assumption",
    questions: [
      "What are we treating as true without evidence?",
      "What will we do if that assumption is wrong?",
    ],
  },
];

export function stylesByTopology(topology: Topology): StyleProfile[] {
  return STYLES.filter((style) => style.topology === topology);
}

export function costLabel(tier: number): string {
  return "$".repeat(Math.min(5, Math.max(1, tier)));
}

export function styleById(id: string): StyleProfile | undefined {
  return STYLES.find((style) => style.id === id);
}

export function characteristicById(id: string): CharacteristicDef | undefined {
  return CHARACTERISTICS.find((item) => item.id === id);
}

export function diagramTypeLabel(id: string): string {
  return DIAGRAM_TYPES.find((item) => item.id === id)?.label ?? id;
}

export type RequirementType =
  | "functional"
  | "non-functional"
  | "business-constraint"
  | "technical-constraint"
  | "assumption";

export interface IntegrationPattern {
  value: string;
  label: string;
  description: string;
  /** Rating adjustments per characteristic id, applied on top of the style's base profile. */
  adjust: Record<string, number>;
  /** One-line explanation of how the pattern shifts the profile. */
  effect: string;
}

/** Integration patterns that refine a style. Currently only Microservices uses one. */
export const INTEGRATION_PATTERNS: IntegrationPattern[] = [
  {
    value: "orchestration",
    label: "Orchestration",
    description: "A central orchestrator calls each service in turn and owns the workflow state.",
    adjust: { simplicity: 1, testability: 1, "fault-tolerance": -1, agility: -1, evolvability: -1 },
    effect:
      "Easier to follow and test the workflow. The orchestrator is a coupling point and a failure point.",
  },
  {
    value: "choreography",
    label: "Choreography",
    description: "Services react to each other's events. No central coordinator owns the flow.",
    adjust: { elasticity: 1, "fault-tolerance": 1, performance: 1, evolvability: 1, simplicity: -1, testability: -1 },
    effect:
      "Looser coupling and better resilience and scale. The overall flow is harder to see and test.",
  },
];

export function integrationPatternByValue(value: string): IntegrationPattern | undefined {
  return INTEGRATION_PATTERNS.find((pattern) => pattern.value === value);
}

/** Style ratings with the chosen integration pattern applied (Microservices only). */
export function effectiveRatings(
  style: StyleProfile,
  integrationPattern: string,
): Record<string, number> {
  if (style.id !== "microservices") return style.ratings;
  const pattern = integrationPatternByValue(integrationPattern);
  if (!pattern) return style.ratings;
  const next: Record<string, number> = { ...style.ratings };
  for (const [id, delta] of Object.entries(pattern.adjust)) {
    if (next[id] != null) next[id] = Math.min(5, Math.max(1, next[id] + delta));
  }
  return next;
}
