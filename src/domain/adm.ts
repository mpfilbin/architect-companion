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
export const ADM_GUIDE: { id: string; purpose: string; outputs: string }[] = [
  {
    id: "preliminary",
    purpose: "Prepare the organization for architecture work: who does it, which principles guide it, and how the framework is tailored.",
    outputs: "Architecture principles, a tailored framework, and the organizational model for architecture.",
  },
  {
    id: "A",
    purpose: "Set the scope, identify the stakeholders, describe the target in outline, and get approval to proceed.",
    outputs: "The Architecture Vision and the Statement of Architecture Work.",
  },
  {
    id: "B",
    purpose: "Describe the business as it is and as it should be: capabilities, processes, organization, and the gaps between them.",
    outputs: "The baseline and target business architecture, and its gap analysis.",
  },
  {
    id: "C",
    purpose: "Describe the data and the applications, as they are and as they should be, and the gaps between them.",
    outputs: "The baseline and target data and application architectures, and their gap analysis.",
  },
  {
    id: "D",
    purpose: "Describe the technology that will host the applications and data, as it is and as it should be.",
    outputs: "The baseline and target technology architecture, and its gap analysis.",
  },
  {
    id: "E",
    purpose: "Consolidate the gaps from B to D into work packages, and define the transition architectures on the way to the target.",
    outputs: "Work packages, transition architectures, and a first implementation and migration plan.",
  },
  {
    id: "F",
    purpose: "Order the work packages by value, cost, and risk, and finalize the plan for moving to the target.",
    outputs: "The finalized implementation and migration plan.",
  },
  {
    id: "G",
    purpose: "Oversee the implementation so that what is built conforms to the architecture.",
    outputs: "Architecture contracts and compliance assessments.",
  },
  {
    id: "H",
    purpose: "Manage changes to the architecture once it is in place, and decide when a change needs a new cycle.",
    outputs: "Change requests, and updates to the architecture or a new cycle of the ADM.",
  },
  {
    id: "requirements",
    purpose: "Keep the architecture requirements current throughout. It sits at the centre and feeds every phase.",
    outputs: "The architecture requirements specification and the requirements repository.",
  },
];
