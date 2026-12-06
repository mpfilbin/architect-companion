/** The TOGAF Architecture Development Method, which more than one module places its work in. */

export const ADM_PHASES: { id: string; label: string; detail: string }[] = [
  { id: "preliminary", label: "Preliminary", detail: "Framework and principles" },
  { id: "A", label: "A · Vision", detail: "Scope, stakeholders, and approval" },
  { id: "B", label: "B · Business", detail: "Business architecture" },
  { id: "C", label: "C · Information", detail: "Data and application architecture" },
  { id: "D", label: "D · Technology", detail: "Technology architecture" },
  { id: "E", label: "E · Solutions", detail: "Opportunities and solutions" },
  { id: "F", label: "F · Migration", detail: "Migration planning" },
  { id: "G", label: "G · Governance", detail: "Implementation governance" },
  { id: "H", label: "H · Change", detail: "Architecture change management" },
  { id: "requirements", label: "Requirements", detail: "Ongoing, across every phase" },
];

/**
 * What each ADM phase is for and what it produces, in this app's words. Keyed by the ADM_PHASES ids, in the same
 * order.
 */
export const ADM_GUIDE: { id: string; purpose: string; outputs: string; activities: string[] }[] = [
  {
    id: "preliminary",
    purpose: "Prepare the organization for architecture work: who does it, which principles guide it, and how the framework is tailored.",
    outputs: "Architecture principles, a tailored framework, and the organizational model for architecture.",
    activities: [
      "Agree the scope of the architecture work and which parts of the organization it touches.",
      "Confirm who sponsors it and who is on the architecture team.",
      "Find the principles, standards and frameworks already in force that the work must respect.",
      "Write the architecture principles.",
      "Tailor the ADM, and any other framework in use, to how the organization works.",
      "Set up the tools and the repository, and agree how the architecture will be governed.",
    ],
  },
  {
    id: "A",
    purpose: "Set the scope, identify the stakeholders, describe the target in outline, and get approval to proceed.",
    outputs: "The Architecture Vision and the Statement of Architecture Work.",
    activities: [
      "Confirm the business need, the sponsor and the reason for starting now.",
      "Identify the stakeholders and what each of them cares about.",
      "Capture the business goals, drivers and constraints the architecture must serve.",
      "Judge whether the organization is ready for the change.",
      "Set the scope, including what is deliberately left out.",
      "Outline the target architecture as the vision.",
      "Get approval to go ahead.",
    ],
  },
  {
    id: "B",
    purpose: "Describe the business as it is and as it should be: capabilities, processes, organization, and the gaps between them.",
    outputs: "The baseline and target business architecture, and its gap analysis.",
    activities: [
      "Choose the models, viewpoints and tools for describing the business.",
      "Describe the business as it is today: capabilities, processes, organization and roles.",
      "Describe the business as it should be.",
      "Analyse the gaps between the two.",
      "Note the pieces of work that would close each gap.",
      "Check the effects on the other architectures and review the result with stakeholders.",
    ],
  },
  {
    id: "C",
    purpose: "Describe the data and the applications, as they are and as they should be, and the gaps between them.",
    outputs: "The baseline and target data and application architectures, and their gap analysis.",
    activities: [
      "Choose the models and tools for describing data and applications.",
      "Describe the data and the applications as they are today.",
      "Describe them as they should be.",
      "Analyse the gaps between the two.",
      "Note the pieces of work that would close each gap.",
      "Check the effects on the business and technology architectures and review the result with stakeholders.",
    ],
  },
  {
    id: "D",
    purpose: "Describe the technology that will host the applications and data, as it is and as it should be.",
    outputs: "The baseline and target technology architecture, and its gap analysis.",
    activities: [
      "Choose the models and tools for describing technology.",
      "Describe the platforms, hosting and networks as they are today.",
      "Describe them as they should be.",
      "Analyse the gaps between the two.",
      "Note the pieces of work that would close each gap.",
      "Check the effects on the other architectures and review the result with stakeholders.",
    ],
  },
  {
    id: "E",
    purpose: "Consolidate the gaps from B to D into work packages, and define the transition architectures on the way to the target.",
    outputs: "Work packages, transition architectures, and a first implementation and migration plan.",
    activities: [
      "Find what drives and limits delivery, including other projects already under way.",
      "Collect the gaps from the business, data, application and technology work.",
      "Group related gaps into work packages.",
      "Decide whether each piece is built, bought or reused.",
      "Define transition architectures where the target cannot be reached in one step.",
      "Make a first estimate of effort, risk and dependencies.",
    ],
  },
  {
    id: "F",
    purpose: "Order the work packages by value, cost, and risk, and finalize the plan for moving to the target.",
    outputs: "The finalized implementation and migration plan.",
    activities: [
      "Work out the value, cost and risk of each work package.",
      "Estimate the resources and the time each one needs.",
      "Put the work packages in order, respecting their dependencies.",
      "Settle the transition architectures.",
      "Write the implementation and migration plan.",
      "Get the plan approved and handed to the people who will deliver it.",
    ],
  },
  {
    id: "G",
    purpose: "Oversee the implementation so that what is built conforms to the architecture.",
    outputs: "Architecture contracts and compliance assessments.",
    activities: [
      "Agree the scope and priorities of the implementation with the teams building it.",
      "Identify the people, skills and resources needed to deploy it.",
      "Set the rules for what is built, as architecture contracts.",
      "Review what is built against the architecture.",
      "Record the departures and decide what to do about each one.",
      "Keep the architecture and the plan up to date as delivery goes on.",
    ],
  },
  {
    id: "H",
    purpose: "Manage changes to the architecture once it is in place, and decide when a change needs a new cycle.",
    outputs: "Change requests, and updates to the architecture or a new cycle of the ADM.",
    activities: [
      "Set up the way architecture changes are requested, judged and approved.",
      "Watch for changes in the business, in technology and in how the architecture is performing.",
      "Assess each change: a small adjustment, an incremental change, or a new architecture.",
      "Decide whether a change is big enough to start a new cycle of the ADM.",
      "Carry approved changes through governance and update the architecture.",
    ],
  },
  {
    id: "requirements",
    purpose: "Keep the architecture requirements current throughout. It sits at the centre and feeds every phase.",
    outputs: "The architecture requirements specification and the requirements repository.",
    activities: [
      "Record requirements as they appear, in any phase.",
      "Assess what each one means for the architecture and for phases already done.",
      "Rank requirements and settle conflicts between stakeholders.",
      "Agree a baseline of requirements and keep them traceable to decisions and work.",
      "Send changes back to the phases they affect, and revisit them where needed.",
      "Check that what is built meets the requirements.",
    ],
  },
];
