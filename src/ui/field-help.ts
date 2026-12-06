/**
 * Help text shown by the (?) icon next to each form field. Kept in one place so the wording can be reviewed
 * and edited without touching the forms. Each entry says what the field collects and how to fill it in.
 */
export const FIELD_HELP = {
  // Risks (TOGAF risk management: rate before and after mitigation)
  "risk.name": "A short name for what could go wrong, such as \"Payment provider outage\". It identifies the risk in the register and on the heat map.",
  "risk.category": "The kind of risk: strategic, financial, organizational, technical, compliance, operational, schedule or external. Used to group the register.",
  "risk.admPhase": "The TOGAF ADM phase where this risk was found or must be handled. Preliminary covers the framework; A to H follow the ADM cycle.",
  "risk.description": "Where the risk comes from and what it threatens: the cause, the event, and the impact on the system or the business.",
  "risk.owner": "The person or team accountable for watching this risk and carrying out its mitigation.",
  "risk.status": "Where the risk is in its life cycle: identified, assessed, being mitigated, being monitored, or closed.",
  "risk.initialEffect": "How bad the impact would be if the risk happened today, before any mitigation. Catastrophic is the worst, negligible the least.",
  "risk.initialFrequency": "How often the risk is expected to happen before any mitigation, from frequent down to unlikely.",
  "risk.mitigation": "The action that reduces the effect, the frequency, or both, such as adding a fallback provider or a retry policy.",
  "risk.residualEffect": "How bad the impact would still be after the mitigation is in place.",
  "risk.residualFrequency": "How often the risk is still expected to happen after the mitigation is in place.",
  "risk.adrIds": "Architecture decisions that mitigate this risk or explicitly accept it.",
  "risk.notes": "Anything else worth keeping: assumptions, evidence, review dates or open questions.",

  // Requirements
  "requirement.statement": "What is required, in one testable sentence, such as \"Customers can export invoices as CSV within 2 seconds\".",
  "requirement.type": "Functional (what the system does), non-functional (a quality it must show), business or technical constraint (a limit it cannot break), or assumption (something taken as true).",
  "requirement.priority": "MoSCoW priority: must, should, could, or won't (this time).",
  "requirement.status": "Where the requirement stands: captured, qualified (clear and testable), accepted, or rejected.",
  "requirement.source": "Who or what the requirement comes from: a stakeholder, a regulation, or another system.",
  "requirement.acceptanceCriteria": "How you will know the requirement is met: conditions or examples a tester could check, such as Given / When / Then.",
  "requirement.linkedCharacteristic": "The quality characteristic this requirement supports, such as performance or security. It links the requirement into the quality view.",
  "requirement.adrIds": "Architecture decisions that satisfy or constrain this requirement.",
  "requirement.notes": "Anything else worth keeping: background, open questions or links.",

  // Decisions (architecture decision records)
  "decision.title": "The decision as a short, active phrase, such as \"Use a modular monolith\". It becomes the record's title and file name.",
  "decision.status": "Proposed while under discussion, accepted once agreed, deprecated when no longer followed, superseded when a newer decision replaces it.",
  "decision.date": "When the decision was made or last changed status.",
  "decision.supersedes": "An earlier decision this one replaces. The earlier record should then be marked superseded.",
  "decision.tags": "Comma-separated keywords for finding related decisions, such as data, security, integration.",
  "decision.context": "The forces at work: the problem, constraints and drivers that make a decision necessary now.",
  "decision.decision": "The choice made, in a sentence a new engineer can repeat, and briefly why.",
  "decision.consequences": "What becomes easier, harder or newly risky as a result, including costs you accept.",
  "decision.alternatives": "The other options considered and why each was not chosen.",
  "decision.compliance": "The requirements, constraints or quality characteristics this decision satisfies, and how you will check it is followed.",
  "decision.notes": "Follow-ups, links and open questions.",

  // Quality characteristics (ISO 25010) and quality-attribute scenarios
  "quality.priority": "How much this characteristic matters to the system's success. High means it shapes the architecture.",
  "quality.driving": "Driving characteristics are the few that decide the architecture style. Mark only the ones that would change your choice of style.",
  "quality.source": "Who or what generates the stimulus, such as a customer, an operator, or a scheduled job.",
  "quality.stimulus": "The event or condition that triggers the response, such as a spike in orders.",
  "quality.environment": "The conditions when the stimulus happens, such as normal operation, peak load, or a deployment.",
  "quality.response": "What the system should do in reaction to the stimulus.",
  "quality.measure": "How you will know the response is good enough, as a number you can test, such as p95 under 200 ms.",
  "quality.adrIds": "Architecture decisions that address this characteristic.",
  "quality.notes": "Context, trade-offs, or open questions about this characteristic.",
  "quality.tradeoff": "How you will resolve the tension between these two characteristics: which one you will favour, and what you accept giving up on the other.",
  "quality.tradeoffAdr": "An architecture decision that records this trade-off. Record as decision creates one from your note.",
  "quality.characteristic": "The quality characteristic to add, from the ISO 25010 model, such as performance efficiency or security.",

  // Vision and scope
  "vision.vision": "What the architecture is meant to achieve, in a few sentences that a sponsor and an engineer would both recognise.",
  "vision.drivers": "One pressure behind the work per entry, such as a market change, a regulation, an ageing platform or a business strategy.",
  "vision.goals": "One outcome per entry that would show the work succeeded. Measurable ones are best.",
  "vision.inScope": "One thing per entry that this architecture work covers: a business area, a system or a capability.",
  "vision.outOfScope": "One thing per entry that it deliberately leaves out, so nobody assumes it is covered.",
  "vision.status": "Draft while the vision is being shaped, Approved once the people who must agree have done so.",
  "vision.approvedBy": "The person or group who approved the vision.",
  "vision.approvedOn": "The date the vision was approved. Saving an approval without one records today's date.",

  // Stakeholders
  "stakeholder.name": "A person or a group with a stake in the architecture, such as \"Head of Finance\" or \"Operations team\".",
  "stakeholder.role": "Their role or relationship to the project, such as sponsor, user, regulator or supplier.",
  "stakeholder.concerns": "What they care about, in their terms: risks they fear, outcomes they need, constraints they impose.",
  "stakeholder.influence": "How much they can affect the project's direction or its success. High means they can stop or redirect it.",
  "stakeholder.interest": "How much the project affects them, and so how much attention they pay to it.",
  "stakeholder.links": "Requirements and quality characteristics that answer this stakeholder's concerns.",
  "stakeholder.notes": "How to engage them, how they prefer to be kept informed, or anything else worth remembering.",

  // Principles
  "principle.name": "A short title for the principle, such as \"Buy before build\" or \"Data has one owner\".",
  "principle.category": "The part of the architecture the principle governs. General covers those that apply across all of it.",
  "principle.statement": "The rule itself, in a sentence or two that someone could disagree with.",
  "principle.rationale": "Why the principle holds: the benefit it protects, or the harm it avoids.",
  "principle.implications": "What following the principle costs or requires, such as skills, spending or work you must stop doing.",
  "principle.status": "Proposed while it is being discussed, Accepted once it applies, Retired when it no longer does.",
  "principle.owner": "The person or group who answers questions about the principle and keeps it current.",
  "principle.links": "Architecture decisions that apply this principle.",
  "principle.notes": "Exceptions, history, or open questions about this principle.",

  // Architecture
  "style.integrationPattern": "How the services coordinate a business workflow: one service directs the others (orchestration), or each reacts to events (choreography). It changes the fit profile scores below.",
  "block.name": "The name of this building block, such as \"Billing service\" or \"Orders module\".",
  "block.kind": "What sort of block this is. The selected style's own kinds come first, such as layer or service, then common kinds any architecture has, such as database, cache or external system. A business block offers business kinds instead.",
  "block.responsibility": "What this block is responsible for, in a sentence or two. A clear responsibility keeps blocks from overlapping.",
  "block.technology": "The main technology it is built with, such as Postgres, Spring Boot or a message queue. Business blocks are not asked for one.",
  "block.domain": "Whether the block is part of the business, application, data or technology architecture. Business means a capability, process, service, organization unit or role. It groups the gap analysis; leave it empty if you do not need that.",
  "block.state": "What happens to the block between today and the target: retained, changed, retired (removed) or new. Retained blocks are not gaps.",
  "block.change": "What happens to the block and why, such as \"Move from the old queue to Kafka to meet the throughput target\".",
  "gap.styleToday": "The architecture style the system has today, if it is moving to another. The style you chose as primary is the target.",
  "block.dependsOn": "The other blocks this one calls or needs in order to work. Switch on each dependency.",

  // Roadmap: work packages and transition architectures
  "workPackage.name": "A short name for the piece of work, such as \"Move orders to their own database\". It identifies the work package on the roadmap.",
  "workPackage.status": "Proposed while it is an idea, planned once agreed, in progress while under way, done when finished, dropped if it will not go ahead.",
  "workPackage.transition": "The stage on the way to the target that delivers this work. Leave it unscheduled until the order is decided.",
  "workPackage.description": "What is done and why, in a few sentences, so someone can estimate or start it.",
  "workPackage.blocks": "The building blocks this work changes, retires or creates. Every gap on the Gap analysis tab should end up on a work package.",
  "workPackage.dependsOn": "Work packages that must finish before this one can start. A package placed in an earlier stage than one it needs is flagged.",
  "workPackage.value": "How much the business gains from this work: high, medium or low. It helps order the work; nothing is calculated from it.",
  "workPackage.effort": "How much work it is to deliver: high, medium or low. Use it for relative size, not a precise estimate.",
  "workPackage.risk": "How likely it is to go wrong or cause harm while being delivered: high, medium or low.",
  "workPackage.owner": "The person or team accountable for delivering this work package.",
  "workPackage.links": "Decisions that shape this work and requirements it satisfies.",
  "workPackage.notes": "Assumptions, constraints, or anything else worth remembering about this work.",
  "transition.name": "A short name for this stage, such as \"Orders split out\". The stages run in the order listed, earliest first.",
  "transition.timing": "When the stage is expected, in your own words, such as \"Q2 2027\" or \"after the data migration\".",
  "transition.description": "What the architecture looks like at the end of this stage: what exists, what has gone, and what still runs the old way.",

  // Governance: compliance reviews
  "review.name": "What was reviewed, such as \"Payments split, release 1\". It identifies the review in the list and in the report.",
  "review.status": "Planned while the review is being arranged, in progress while it is held, done once it has been judged.",
  "review.outcome": "What the review found: compliant, compliant with a departure that was accepted, or non-compliant. Not assessed means it has not been judged yet.",
  "review.date": "When the review was held. Click the field to pick the day from a calendar, or type it.",
  "review.reviewer": "The person or group who carried out the review.",
  "review.workPackages": "The work packages whose delivered work was checked against the architecture.",
  "review.blocks": "The building blocks that were checked, whether they changed or stayed as they were.",
  "review.findings": "What was found: where the work follows the architecture, and where it does not.",
  "review.departure": "What differs from the architecture and why it was accepted. Link the decision that records it.",
  "review.links": "The decisions and requirements the work was judged against, and the decision that records an accepted departure.",
  "review.notes": "Follow-ups, evidence, or anything else worth remembering about this review.",

  // Governance: change requests
  "change.name": "The change asked for, such as \"Add a second payment provider\". It identifies the request in the list and in the report.",
  "change.status": "Raised when first recorded, assessed once its size is judged, approved or rejected when decided, implemented once it has been carried out.",
  "change.assessment": "How big the change is: a simplification stays inside the current architecture, an incremental change needs work but no new cycle, a re-architecting change needs a new ADM cycle.",
  "change.source": "Who or what raised the request, such as a stakeholder, an incident, a regulation or a supplier.",
  "change.raisedOn": "When the request was raised. Click the field to pick the day from a calendar, or type it.",
  "change.description": "What is asked for and why, so someone can judge it without asking.",
  "change.impact": "What the change affects and what it costs, and what happens if it is not made.",
  "change.reviews": "The compliance reviews whose findings led to this request.",
  "change.workPackages": "The work packages this change affects, or that will deliver it.",
  "change.blocks": "The building blocks this change affects.",
  "change.links": "The decisions and requirements the change touches, and any decision that records the outcome.",
  "change.notes": "Why it was approved or rejected, follow-ups, or anything else worth remembering.",

  // Projects
  "project.name": "The project's display name. It names the project folder when the project is created.",
  "project.description": "What the system is for, in a sentence. It appears on the overview and in the report.",
  "project.location": "The vault folder the project folder is created in.",

  // Diagrams, sketches and the report
  "diagram.name": "The diagram's name. It becomes the source file name in the project's diagrams folder.",
  "diagram.folder": "The folder in the project's diagrams folder to create the diagram in. Top level means no folder.",
  "diagram.syntax": "The diagram language the source is written in. It sets the file type and how the diagram renders.",
  "diagram.starter": "Example source to start from in the chosen syntax, or Blank for an empty diagram.",
  "diagram.format": "SVG keeps the diagram as sharp vector graphics; PNG makes an image that works anywhere.",
  "diagram.mermaidFormat": "PNG (image) has a white background; PNG (transparent) has none. SVG keeps the diagram as sharp vector graphics.",
  "sketch.name": "The sketch's name. It becomes the .tldr file name in the project's sketches folder.",
  "note.folder": "The folder in the project's notes folder to create the note in. Top level means no folder.",
  "sketch.folder": "The folder in the project's sketches folder to create the sketch in. Top level means no folder.",
  "sketch.format": "SVG keeps the sketch as vector graphics. PNG makes an image, with a white or a transparent background.",
  "folder.name": "The folder's name, such as \"Payments\". It is created as a folder in your vault, spelled as you type it.",
  "folder.parent": "The folder the new one goes in. Top level puts it directly in the module's own folder.",
  "note.name": "The note's title. It becomes the file name in the project's notes folder, kept readable.",
  "note.template": "A starting structure: Blank, or headings and properties for a meeting, an interview, research or a design review.",
  "export.destination": "Project folder saves into the project's exports, inside the vault. Choose a location opens your computer's Save dialog and saves only there, so the vault is left alone.",
  "report.format": "A Markdown note in the vault, or a PDF file when available. Both include the vision and scope, stakeholders, principles, style, gap analysis and roadmap, quality attributes, trade-offs, requirements, risks, decisions, diagrams, sketches and the notes marked to include in the report.",
} as const;

export type FieldHelpKey = keyof typeof FIELD_HELP;
