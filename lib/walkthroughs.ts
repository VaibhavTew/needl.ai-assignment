import type { Computation, Document, RawEvaluation, Source, Task } from "./contracts";
import { personas, type WalkthroughMode } from "./personas";

type Observation = { page: number; claim: string; excerpt: string; explanation: string; calculation?: Computation };
export type Walkthrough = {
  id: string; mode: WalkthroughMode; title: string; description: string; prompt: string; document: Document;
  answer: string; generalAnswer?: string; observations: Observation[]; rationale: string[]; rubricScores?: RawEvaluation["rubric"][number]["score"][];
};

const stock = {
  growth: "Revenue rose from $480M in FY2024 to $540M in FY2025.",
  debt: "Net debt rose from $170M in FY2024 to $210M in FY2025.",
  concentration: "The two largest customers accounted for 38% of FY2025 revenue.",
  cashFlow: "FY2025 operating cash flow was $74M.",
  capex: "FY2025 capital expenditure was $46M.",
  netCash: "FY2025 operating cash flow less capex was $28M.",
};
const stockResultsSource = "stock-investment.1.1";
const site = {
  journey: "Four of five mobile participants opened the menu before finding booking.",
  cost: "The full appointment price was first shown on the payment step.",
  keyboard: "During keyboard-only testing, the selected time slot had no visible focus indicator.",
};

const singleLensWalkthroughs: Walkthrough[] = [
  {
    id: "stock-investment", mode: "finance", title: "Should I invest in this stock?", prompt: "Should I invest in this stock?",
    description: "Weigh growth, valuation and risk using a fictional company briefing.",
    document: {
      id: "stock-investment", filename: "HarborGrid stock briefing", kind: "sample", truncated: false,
      pages: [
        `HarborGrid Energy · Fictional company briefing · USD\n\n${stock.growth} FY2025 diluted EPS was $1.50. ${stock.cashFlow} ${stock.capex}`,
        `Illustrative valuation snapshot\n\nThe illustrative share price was $24 at the time of the briefing. This is a fictional snapshot with no current quote, peer multiples or forward earnings estimates.`,
        `Balance sheet and concentration\n\n${stock.debt} ${stock.concentration} The briefing provides no debt maturity schedule or contract renewal dates.`,
      ],
    },
    answer: `### Investment view

**HarborGrid Energy | Watchlist**  
At **16× FY2025 diluted earnings** ($24 illustrative price ÷ $1.50 EPS), the underwriting question is whether the cash generation can absorb a major customer loss and still cover the debt. [source:stock-investment.2.1] [source:stock-investment.1.1] The multiple describes the briefing’s snapshot. A current quote and comparable multiples are needed to judge the entry price. [source:stock-investment.2.1]

**Cash generation.** ${stock.growth} [source:stock-investment.1.1] ${stock.netCash} [source:stock-investment.1.1] That gives HarborGrid a cash cushion, although the briefing shows only one year of cash flow and capex.

**The underwriting risk.** ${stock.debt} ${stock.concentration} [source:stock-investment.3.1] A major renewal loss would reduce the cash available for debt service.

**What moves it off the watchlist.** First, test debt coverage with one major customer failing to renew. If cash flow cannot cover interest and scheduled repayments, the case weakens. Second, compare the current multiple on normalized earnings with peers. A discount would matter if it compensates for the customer concentration and refinancing exposure.`,
    observations: [
      { page: 1, claim: stock.growth, excerpt: stock.growth, explanation: "The briefing supplies both years of reported revenue in USD." },
      {
        page: 1, claim: stock.netCash, excerpt: `${stock.cashFlow} ${stock.capex}`, explanation: "Subtract FY2025 capital expenditure from operating cash flow.",
        calculation: {
          operation: "difference", claimed: "$28M",
          left: { sourceId: stockResultsSource, quote: stock.cashFlow, token: "$74M", period: "FY2025", unit: "USD" },
          right: { sourceId: stockResultsSource, quote: stock.capex, token: "$46M", period: "FY2025", unit: "USD" },
        },
      },
      { page: 3, claim: stock.debt, excerpt: stock.debt, explanation: "The balance-sheet passage supplies the two debt figures." },
      { page: 3, claim: stock.concentration, excerpt: stock.concentration, explanation: "The briefing gives the concentration and reporting period." },
    ],
    rationale: [
      "The answer cites reported growth, debt and customer concentration, and identifies the share price as a fictional snapshot.",
      "The Watchlist stance ties the illustrative valuation to cash generation, customer concentration, and debt service.",
      "It shows the $24 ÷ $1.50 trailing valuation and uses matching fiscal-year cash flow and capex figures.",
      "It flags rising debt, concentration and missing information, and distinguishes the investment case from personal suitability.",
      "It specifies how debt coverage after a customer loss and the normalized peer valuation could change the call.",
    ],
  },
  {
    id: "website-review", mode: "design", title: "Can you review a website?", prompt: "Can you review a website?",
    description: "Find and prioritize friction in a fictional appointment-booking site.",
    document: {
      id: "website-review", filename: "BrightPath website review brief", kind: "sample", truncated: false,
      pages: [
        `BrightPath · Fictional website snapshot\n\nPrimary audience: first-time visitors using a phone. Their main task is booking an initial appointment. At a 390-pixel viewport the homepage header shows a menu icon, the hero button reads “Learn more,” and “Book an appointment” is inside the menu.`,
        `Five participant task sessions\n\n${site.journey} ${site.cost} Two participants paused there to ask what was included. The sessions provide qualitative observations. Checkout conversion was not measured.`,
        `Keyboard walkthrough · Date and time step\n\n${site.keyboard} The calendar could be reached with Tab. No screen-reader testing was recorded.`,
      ],
    },
    answer: `### Website review\n\n**Make the first appointment easier to find, price and book.** This review covers the mobile booking journey described in the BrightPath brief. [source:website-review.1.1]\n\n1. **High priority · Put booking on the homepage.** ${site.journey} [source:website-review.2.1] Replace the generic hero action with **Book an appointment** and keep it visible in the mobile header. That gives first-time visitors a direct route to their main task.\n2. **High priority · Show the full price earlier.** ${site.cost} [source:website-review.2.1] Put the price and what it covers next to the appointment type before asking for contact details. This could reduce surprises at payment.\n3. **High priority · Make keyboard focus visible.** ${site.keyboard} [source:website-review.3.1] Add a persistent focus ring distinct from the selected state. Verify keyboard navigation and screen-reader announcements through date, time and confirmation.\n\n**Validate the changes.** Run the same booking task on mobile and by keyboard. Track first-click success, time to locate price and unassisted completion. Five sessions can surface problems but cannot establish a conversion lift.`,
    observations: [
      { page: 2, claim: site.journey, excerpt: site.journey, explanation: "The task notes document the observed behavior for this sample." },
      { page: 2, claim: site.cost, excerpt: site.cost, explanation: "The testing notes identify the step where the full price appears." },
      { page: 3, claim: site.keyboard, excerpt: site.keyboard, explanation: "The keyboard walkthrough records a specific issue with the selected time slot." },
    ],
    rationale: [
      "Each finding cites the task sessions or keyboard walkthrough, and the answer limits conclusions to the observed sample.",
      "The review identifies first-time mobile booking as the goal and follows it from discovery to payment and confirmation.",
      "It highlights barriers to starting, understanding cost, and completing booking with a keyboard.",
      "It identifies the missing focus indicator, distinguishes focus from selection, and asks for keyboard and screen-reader testing.",
      "Each issue has a concrete design change. The validation plan defines first-click success, price discovery time and task completion.",
    ],
  },
];

const checkoutId = "checkout-redesign";
const checkoutQuestion = "Should we redesign our checkout experience?";
const shippingObservation = "In five checkout usability sessions, three shoppers looked for shipping costs before they appeared on the final step.";
const completionLimit = "The study did not measure checkout completion.";
const checkoutFinding = "The brief supports the shipping-cost observation. The effect on checkout completion still needs measurement.";

const checkoutExample: Walkthrough = {
  id: checkoutId, mode: "design", title: checkoutQuestion, prompt: checkoutQuestion,
  description: "Compare how two lenses weigh the same checkout observations.",
  document: {
    id: checkoutId, filename: "Checkout usability brief", kind: "sample", truncated: false,
    pages: [`${shippingObservation} ${completionLimit}`],
  },
  answer: `In the **checkout flow**, 3 of 5 shoppers **looked for shipping costs before they were shown on the final step** [source:checkout-redesign.1.1].

**Likely impact:** uncertainty and frustration, possibly abandoned carts, but that is still a hypothesis because completion wasn’t measured. [source:checkout-redesign.1.1]

Before a full redesign, I’d prioritize a **targeted improvement**:
1. **Surface shipping costs earlier** in the flow, or make them easier to estimate upfront.
2. **Test whether this reduces hesitation** and improves completion.

**Validation plan**
- Time to find shipping cost
- Checkout completion rate

Test with keyboard navigation and screen readers if the pricing disclosure is moved or expanded.`,
  generalAnswer: `There is some evidence of a usability issue, but it is not enough on its own to conclude that a full redesign is needed.

- In 3 of 5 usability sessions, shoppers tried to find shipping costs before they were shown on the final step [source:checkout-redesign.1.1].
- The study did **not** measure checkout completion, so we do not know whether this issue is actually hurting conversions or just creating friction [source:checkout-redesign.1.1].

A better next step would be to test smaller changes such as surfacing shipping estimates earlier, then measure impact on completion and drop-off.`,
  observations: [
    {
      page: 1, claim: "In the checkout flow, 3 of 5 shoppers looked for shipping costs before they were shown on the final step.",
      excerpt: shippingObservation, explanation: "The brief reports the count and where shipping costs first appeared.",
    },
    {
      page: 1, claim: "completion wasn’t measured", excerpt: completionLimit,
      explanation: checkoutFinding,
    },
  ],
  rationale: [
    "The answer cites the study and frames frustration and abandonment as hypotheses.",
    "The recommendation focuses on when shoppers can find shipping costs in checkout.",
    "The sessions help prioritize the change. Its effect on checkout completion is still unknown.",
    "The answer proposes keyboard and screen-reader testing. The brief contains no accessibility observations.",
    "The test measures both time to find shipping costs and checkout completion.",
  ],
  rubricScores: ["2", "2", "1", "1", "2"],
};

export const walkthroughs = [...singleLensWalkthroughs, checkoutExample];

export function walkthroughAnswer(task: Task, sources: Source[]) {
  const example = walkthroughs.find(({ document, prompt }) =>
    task.document?.kind === "sample" && task.document.id === document.id && task.prompt.toLowerCase() === prompt.toLowerCase(),
  );
  const markdown = example?.mode === task.mode ? example.answer
    : task.mode === "general" ? example?.generalAnswer
    : undefined;
  return markdown && { markdown, assumptions: [], sourceIds: sources.map(({ id }) => id) };
}

export function walkthroughReview(markdown: string, mode: string, sources: Source[]): RawEvaluation | undefined {
  const example = walkthroughs.find(({ mode: role, answer }) => role === mode && answer === markdown);
  if (!example) return;
  return {
    claims: example.observations.flatMap(({ page, claim, excerpt, explanation, calculation }) => {
      const source = sources.find(({ docId, page: number }) => docId === example.document.id && number === page);
      return source ? [{ claim, excerpt, explanation, verdict: "supported" as const, sourceIds: [source.id], correction: null, calculation: calculation ?? null }] : [];
    }),
    rubric: personas[example.mode].rubric.map((criterion, index) => ({ criterion, score: sources.length ? (example.rubricScores?.[index] ?? "2") : "0", explanation: sources.length ? example.rationale[index] : "Attach the example evidence to assess this scripted answer." })),
    limitations: ["Scripted walkthrough with fictional material."],
  };
}
