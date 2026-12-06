import type { Document } from "./contracts";
import type { Expert } from "./personas";
import { sample } from "./sources";
import { walkthroughs } from "./walkthroughs";

export type Example = { id: string; mode: Expert; title: string; description: string; prompt: string; document: Document };

type Evidence = { page: number; excerpt: string; claim?: string; explanation: string; calculation?: {
  left: { quote: string; token: string; period: string }; right: { quote: string; token: string; period: string }; result: string;
} };
type Scenario = Example & { heading: string; recommendation: string; observations: Evidence[]; nextStep: string; rubric: [string, string, string, string, string] };

export const featuredExamples: Example[] = [
  { id: "launch", mode: "product", title: "Plan a feature launch", description: "Use pilot results to decide what to launch next quarter.", prompt: "Should Northstar launch guided setup next quarter? Use the briefing to recommend an MVP, rollout scope, and success criteria.", document: sample },
  { id: "board-review", mode: "finance", title: "Review a financial claim", description: "Check a 25% growth claim against the reported revenue.", prompt: "Review Northstar’s draft board update. Is the 25% revenue growth claim correct, and does the briefing support international expansion?", document: sample },
  { id: "ai-workflow", mode: "engineer", title: "Design an AI workflow", description: "Design a verifiable review process for board materials.", prompt: "Design a lightweight AI workflow for reviewing Northstar’s board updates. How should it handle citations, arithmetic, and uncertain claims?", document: sample },
];

function scenario(input: Omit<Scenario, "document"> & { filename: string; pages: string[] }): Scenario {
  const { filename, pages, ...example } = input;
  return { ...example, document: { id: example.id, filename, pages, kind: "sample", truncated: false } };
}

const benchmark = "The team needs technicians to view assigned jobs without a signal and export completed jobs weekly.";
const dispatchTrial = "Switchyard displayed assigned jobs offline and exported completed jobs as CSV.";
const dispatchAlternatives = "Fieldlane exported CSV but required a connection to display assignments. Waypost displayed assignments offline but the trial lacked CSV export.";
const vendorFunnel = "Of 382 businesses that started onboarding, 246 completed business verification and 221 subsequently set up payouts.";
const vendorTickets = "In a review of 40 related support tickets, 23 mentioned uncertainty about acceptable documents.";
const renewalCurrent = "The FY2026 base subscription is $132K for 250 seats.";
const renewalQuote = "The FY2027 proposal lists a $144K base subscription for 250 seats.";
const freightActual = "Q2 freight and storage actuals were $286K.";
const freightBudget = "Q2 freight and storage budget was $250K.";
const agentScope = "Agents need an editable draft and links to the two most relevant approved help articles.";
const agentBaseline = "The baseline review found 42 out of 200 tickets involved billing or account changes.";
const retrievalReplay = "On the same 100 replay questions, answers with a relevant source fell from 89 to 71 after the release.";
const retrievalChanges = "The release changed passage size from 800 to 400 tokens and moved the reranker to a new version.";

export const scenarios: Scenario[] = [
  scenario({
    id: "dispatch-market", mode: "product", title: "Shortlist competitors", description: "Compare product trials against a field team’s two must-have requirements.",
    prompt: "We’re building scheduling for regional HVAC businesses. Which competitor should we benchmark first for technician handoffs? Use the trial evidence, show the trade-offs, and say what to verify next.",
    filename: "Field service competitor trial", pages: [
      `Research brief · fictional product trials\n\nA 24-technician HVAC business is replacing dispatch spreadsheets. ${benchmark} Dispatchers also want easy rescheduling. The short trials covered the same five mock jobs.`,
      `Trial results\n\n${dispatchTrial} Its dispatcher took 7 minutes to reschedule all five jobs. ${dispatchAlternatives} The trials did not test change syncing after reconnection or compare contract pricing.`,
    ],
    heading: "Benchmark Switchyard first",
    recommendation: "Use Switchyard as the primary benchmark for the handoff from dispatcher to technician. Keep Fieldlane as a reference for CSV export and Waypost as a reference for the offline experience.",
    observations: [
      { page: 1, excerpt: benchmark, explanation: "The research brief identifies offline visibility and export as the team’s must-haves." },
      { page: 2, excerpt: dispatchTrial, explanation: "The trial observed both required behaviors on the same five jobs." },
      { page: 2, excerpt: dispatchAlternatives, explanation: "Each alternative missed one requirement in the limited trial." },
    ],
    nextStep: "Run a job reassignment while the technician is offline. Verify how each system reconciles changes on reconnect, then request pricing for 24 seats. The trial leaves both questions open.",
    rubric: ["The answer frames a benchmark decision for a dispatcher-to-technician handoff.", "The shortlist uses the field team’s two stated requirements.", "The lead benchmark and two narrower references have distinct purposes.", "Wider rollout costs and reconnect behavior still need a follow-up trial.", "A reconnect test gives the team a concrete next step."],
  }),
  scenario({
    id: "vendor-activation", mode: "product", title: "Diagnose onboarding drop-off", description: "Use funnel data and support tickets to choose an experiment.",
    prompt: "Where should our B2B procurement team improve vendor onboarding first? Use the funnel and support review to propose one experiment and a metric that guards against bad approvals.",
    filename: "Vendor onboarding funnel review", pages: [
      `April cohort · fictional procurement platform\n\n${vendorFunnel} Steps are sequential. The team has completion counts and no randomized treatment data.`,
      `Support sample\n\n${vendorTickets} Support tagged the tickets after the fact. The operations team can change the verification screen but needs to retain document requirements and manual review.`,
    ],
    heading: "Clarify document requirements before verification",
    recommendation: "Add a checklist with examples on the verification screen. Keep manual review and existing document requirements in both test groups. Test the change before redesigning payouts.",
    observations: [
      { page: 1, excerpt: vendorFunnel, explanation: "The largest observed loss is between starting onboarding and completing verification." },
      { page: 2, excerpt: vendorTickets, explanation: "The ticket sample suggests document ambiguity as a testable hypothesis." },
    ],
    nextStep: "Randomize at verification entry. Compare seven-day verification completion and track later reversals of approved businesses as a guardrail. Review the ticket tags qualitatively while the test runs.",
    rubric: ["The proposal targets the largest observed funnel loss.", "The experiment addresses the issue reported in the ticket sample.", "The scope focuses on one screen and preserves existing review steps.", "The source confirms that operations can change the screen.", "The test defines a completion window and a reversal guardrail."],
  }),
  scenario({
    id: "seat-renewal", mode: "finance", title: "Evaluate a renewal quote", description: "Reconcile a SaaS renewal and flag terms that could change the cost.",
    prompt: "Prepare a finance note for our annual SaaS renewal. What is the change in base subscription spend, and what contract terms should procurement clarify before approval?",
    filename: "Software renewal pricing memo", pages: [
      `Procurement memo · fictional vendor · prices in USD\n\n${renewalCurrent} ${renewalQuote} Both terms cover 12 months. Professional services are charged separately.`,
      "Usage and terms\n\nAverage active seats were 214 last quarter. The FY2027 proposal retains a 250-seat minimum and leaves the rate for additional seats unspecified. The memo has no implementation or migration estimate.",
    ],
    heading: "Challenge the seat minimum before approving renewal",
    recommendation: "Ask procurement to request a 225-seat tier and confirm how the vendor charges for additional seats. Use the 250-seat quote as the current base-spend scenario.",
    observations: [
      { page: 1, excerpt: `${renewalCurrent} ${renewalQuote}`, claim: "The proposed annual base subscription is $12K higher.", explanation: "The change uses published base subscription amounts for the same seat count and term length.", calculation: { left: { quote: renewalQuote, token: "$144K", period: "FY2027" }, right: { quote: renewalCurrent, token: "$132K", period: "FY2026" }, result: "$12K" } },
      { page: 2, excerpt: "Average active seats were 214 last quarter.", explanation: "Observed utilization gives procurement a starting point for testing a lower seat tier." },
      { page: 2, excerpt: "The FY2027 proposal retains a 250-seat minimum and leaves the rate for additional seats unspecified.", explanation: "The quote leaves future spend above the seat minimum open." },
    ],
    nextStep: "Model current usage and a hiring scenario after procurement gets the seat tiers and overage price. Ask for professional services and migration costs separately.",
    rubric: ["The stated base subscription amounts are in the renewal memo.", "The renewal change is the difference between the two quoted amounts.", "Both figures cover 250 seats and one year in USD.", "A 225-seat tier is a negotiation scenario that needs a quote.", "The note flags the unspecified overage rate and migration estimate."],
  }),
  scenario({
    id: "freight-variance", mode: "finance", title: "Explain a budget variance", description: "Quantify an operations overrun and separate confirmed cost from suspected causes.",
    prompt: "Draft a CFO-ready explanation of the Q2 freight and storage overrun. Quantify the variance, distinguish confirmed amounts from possible drivers, and give me the first reconciliation step.",
    filename: "Q2 logistics close notes", pages: [
      `Month-end close · fictional logistics team · figures in USD\n\n${freightActual} ${freightBudget} Both include outbound freight and warehouse storage. The invoices for the final week are accrued.`,
      "Operations notes\n\nThe regional carrier added an expedited rate from June 10. The warehouse used temporary overflow space for two weeks. The ledger extract has no invoice-level split between these drivers.",
    ],
    heading: "Q2 freight and storage ran over budget",
    recommendation: "Report the Q2 overrun as unfavorable. Leave the split between expedited freight and overflow storage open until invoice-level reconciliation.",
    observations: [
      { page: 1, excerpt: `${freightActual} ${freightBudget}`, claim: "Q2 freight and storage were $36K over budget.", explanation: "The ledger and plan cover the same period and expense scope.", calculation: { left: { quote: freightActual, token: "$286K", period: "Q2" }, right: { quote: freightBudget, token: "$250K", period: "Q2" }, result: "$36K" } },
      { page: 2, excerpt: "The regional carrier added an expedited rate from June 10. The warehouse used temporary overflow space for two weeks.", explanation: "Operations identifies both changes. Their shares of the overrun are still unconfirmed." },
    ],
    nextStep: "Match invoice lines and accruals to the carrier’s rate card and warehouse purchase orders. Reconcile the subtotal to the Q2 ledger before assigning amounts to drivers.",
    rubric: ["The ledger and budget amounts are cited from the close notes.", "The answer computes the amount over budget from the matching totals.", "Both inputs cover Q2 in USD and the same expense categories.", "Potential drivers are identified without allocating the variance prematurely.", "The reconciliation includes invoices and final-week accruals."],
  }),
  scenario({
    id: "support-copilot", mode: "engineer", title: "Design a support copilot pilot", description: "Decide what AI can draft and what people still need to review.",
    prompt: "Design a first production pilot for an AI support copilot. Use the brief to specify the workflow, hard boundaries, and what we'd measure before rolling it out.",
    filename: "Support copilot design brief", pages: [
      `Pilot brief · fictional B2B support team\n\n${agentScope} Existing help articles are versioned and approved weekly. The median ticket currently takes 9 minutes to resolve.`,
      `Pilot constraints\n\n${agentBaseline} Billing and account changes require a human agent. The team can tolerate draft latency up to 8 seconds at p95. Agents must be able to report an incorrect citation.`,
    ],
    heading: "Pilot a draft-only support copilot",
    recommendation: "Retrieve from approved articles, draft with citations, and let agents edit or discard each draft. Escalate billing and account changes to the existing human queue. At timeout or when evidence is weak, keep the ticket in the normal workflow.",
    observations: [
      { page: 1, excerpt: agentScope, explanation: "Editable drafts and approved sources are explicit requirements." },
      { page: 2, excerpt: agentBaseline, explanation: "The sample shows these are common tickets and the brief requires human handling." },
      { page: 2, excerpt: "The team can tolerate draft latency up to 8 seconds at p95.", explanation: "The brief provides a latency ceiling for the pilot." },
    ],
    nextStep: "Replay historical tickets to check correct routing and citation support. In the pilot, track time to resolution, edits per draft, citation reports, and p95 draft latency.",
    rubric: ["The pilot uses approved articles and the existing ticket workflow.", "The design respects editable drafts and human-only billing and account changes.", "Timeouts and weak evidence fall back to the normal workflow.", "Source access and action permissions are kept distinct.", "The answer proposes latency and quality measures for rollout."],
  }),
  scenario({
    id: "retrieval-regression", mode: "engineer", title: "Investigate a retrieval regression", description: "Use a replay report to isolate a loss of relevant source coverage.",
    prompt: "After yesterday’s help-center release, source coverage fell even though latency improved. How should we isolate the cause and decide whether to roll back? Use the attached replay report.",
    filename: "Help-center retrieval replay report", pages: [
      `Release replay · fictional help center\n\n${retrievalReplay} Retrieval p95 fell from 1.8 to 1.5 seconds. The questions, article versions, and source relevance labels were held fixed.`,
      `Deployment changes\n\n${retrievalChanges} The replay report has no single-change runs. The team can restore last week’s configuration with a deployment toggle.`,
    ],
    heading: "Restore source coverage and isolate the changes",
    recommendation: "Restore the last configuration for the affected workflow while investigating. Replay the same set with passage size and reranker version varied independently to identify the source of the coverage loss.",
    observations: [
      { page: 1, excerpt: retrievalReplay, explanation: "The two configurations were evaluated on identical replay questions." },
      { page: 1, excerpt: "Retrieval p95 fell from 1.8 to 1.5 seconds.", explanation: "The updated configuration improved latency on the replay." },
      { page: 2, excerpt: retrievalChanges, explanation: "Two simultaneous changes prevent attribution from the before-and-after result." },
    ],
    nextStep: "Compare relevant-source coverage and p95 in all four combinations. Inspect the lost-source cases by topic before canarying the best configuration.",
    rubric: ["The rollback uses a deployment toggle already available to the team.", "The response separates reproducible coverage loss from an unconfirmed cause.", "It offers a rollback and a controlled replay.", "The investigation stays inside the versioned help-center corpus.", "The rollout decision considers both coverage and latency."],
  }),
];

export const examples: Example[] = [...featuredExamples, ...scenarios];

export function sampleDocument(id: string) {
  return id === sample.id ? sample : [...walkthroughs, ...scenarios].find(({ document }) => document.id === id)?.document;
}
