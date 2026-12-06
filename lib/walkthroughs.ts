import type { Computation, Document, RawEvaluation, Source, Task } from "./contracts";
import { claimText } from "./checks";
import { composerModes, expertModes, personas, type WalkthroughMode } from "./personas";

type Score = RawEvaluation["rubric"][number]["score"];
type Observation = {
  page: number; claim: string; excerpt: string; explanation: string; calculation?: Computation;
  verdict?: "supported" | "insufficient_evidence"; missingInput?: string;
};
type LensScript = { answer: string; observations: Observation[]; rationale: string[]; rubricScores?: Score[] };
export type Walkthrough = {
  id: string; mode: WalkthroughMode; lenses: (typeof composerModes[number])[]; title: string; description: string; prompt: string; document: Document;
  scripts: Partial<Record<WalkthroughMode, LensScript>>; generalAnswer?: string;
};

const inr = (quote: string, token: string, period: string, sourceId: string) => ({ sourceId, quote, token, period, unit: "INR lakh" });

// Business case: the doc's worked example. The draft states 25% growth; the calculator returns 20%.
const caseId = "business-case";
const memo = {
  revenue2024: "FY2024 revenue was ₹100 lakh.",
  revenue2025: "FY2025 revenue was ₹120 lakh.",
  profit: "FY2025 operating profit was ₹18 lakh.",
  budget: "The FY2026 budget for a second store is ₹30 lakh.",
  assumption: "The proposal assumes the store reaches ₹40 lakh of annual revenue by its second year.",
  gap: "No store-level cost plan is attached, so store profit and payback are not estimated.",
};
const draftGrowth = "Revenue grew 25% from ₹100 lakh in FY2024 to ₹120 lakh in FY2025.";
const margin = "The FY2025 operating margin was 15%.";
const assumption = "It assumes ₹40 lakh of annual revenue by the second year.";
const payback = "At that level, the ₹30 lakh store budget pays back within two years.";
const growthCalculation = (claimed: string): Computation => ({
  operation: "growth", claimed,
  left: inr(memo.revenue2025, "₹120", "FY2025", `${caseId}.1.1`),
  right: inr(memo.revenue2024, "₹100", "FY2024", `${caseId}.1.1`),
});

const businessCase: Walkthrough = {
  id: caseId, mode: "finance", lenses: ["finance"], title: "Is this business case board-ready?", prompt: "Is our second-store business case ready for the board?",
  description: "Recalculate the figures in a fictional board memo, correct what fails and flag what can’t be checked.",
  document: {
    id: caseId, filename: "Kestrel second-store board memo", kind: "sample", truncated: false,
    pages: [
      `Kestrel Home Goods · Fictional board briefing · INR\n\n${memo.revenue2024} ${memo.revenue2025} ${memo.profit} All figures are in Indian rupees.`,
      `Second-store proposal\n\n${memo.budget} ${memo.assumption} ${memo.gap}`,
    ],
  },
  scripts: {
    finance: {
      answer: `### Second-store business case

**Not board-ready yet.** The core business is growing and profitable, but the memo can’t yet show when a second store pays back.

**Performance.** ${draftGrowth} [source:${caseId}.1.1] ${margin} [source:${caseId}.1.1]

**The proposal.** ${memo.budget} [source:${caseId}.2.1] ${assumption} [source:${caseId}.2.1] ${payback}

**Scenarios to add before the board meeting**
- **Base:** the store reaches ₹40 lakh of revenue by year two, as the proposal assumes.
- **Downside:** it reaches half that, or fit-out runs over budget.
- **What would change the decision:** store-level costs. Without them, store profit and payback can’t be estimated.`,
      observations: [
        { page: 1, claim: draftGrowth, excerpt: `${memo.revenue2024} ${memo.revenue2025}`, explanation: "Recalculate growth from the two reported years.", calculation: growthCalculation("25%") },
        { page: 1, claim: draftGrowth.replace("25%", "20%"), excerpt: `${memo.revenue2024} ${memo.revenue2025}`, explanation: "Recalculate growth from the two reported years.", calculation: growthCalculation("20%") },
        {
          page: 1, claim: margin, excerpt: `${memo.revenue2025} ${memo.profit}`, explanation: "Divide FY2025 operating profit by FY2025 revenue.",
          calculation: { operation: "ratio", claimed: "15%", left: inr(memo.profit, "₹18", "FY2025", `${caseId}.1.1`), right: inr(memo.revenue2025, "₹120", "FY2025", `${caseId}.1.1`) },
        },
        { page: 2, claim: memo.budget, excerpt: memo.budget, explanation: "The proposal states the budget and its year." },
        { page: 2, claim: assumption, excerpt: memo.assumption, explanation: "The memo presents ₹40 lakh as the proposal’s assumption, not a result." },
        {
          page: 2, claim: payback, excerpt: memo.gap, verdict: "insufficient_evidence", missingInput: "the store-level cost plan (rent, staff and fit-out)",
          explanation: "Payback needs store costs. The memo gives the budget and a revenue assumption only.",
        },
      ],
      rationale: [
        "Revenue, profit and budget figures are cited. The payback statement has no supporting cost data.",
        "Growth and operating margin are checked against the reported revenue and profit.",
        "Every figure carries its fiscal year and is in ₹ lakh.",
        "The ₹40 lakh revenue level is presented as the proposal’s assumption, not a result.",
        "Base and downside cases are named but not quantified. Store costs are flagged as the deciding input.",
      ],
      rubricScores: ["1", "2", "2", "2", "1"],
    },
  },
};

const site = {
  journey: "Four of five mobile participants opened the menu before finding booking.",
  cost: "The full appointment price was first shown on the payment step.",
  keyboard: "During keyboard-only testing, the selected time slot had no visible focus indicator.",
};

const websiteReview: Walkthrough = {
  id: "website-review", mode: "design", lenses: ["design"], title: "Can you review a website?", prompt: "Can you review a website?",
  description: "Find and prioritize friction in a fictional appointment-booking site.",
  document: {
    id: "website-review", filename: "BrightPath website review brief", kind: "sample", truncated: false,
    pages: [
      `BrightPath · Fictional website snapshot\n\nPrimary audience: first-time visitors using a phone. Their main task is booking an initial appointment. At a 390-pixel viewport the homepage header shows a menu icon, the hero button reads “Learn more,” and “Book an appointment” is inside the menu.`,
      `Five participant task sessions\n\n${site.journey} ${site.cost} Two participants paused there to ask what was included. The sessions provide qualitative observations. Checkout conversion was not measured.`,
      `Keyboard walkthrough · Date and time step\n\n${site.keyboard} The calendar could be reached with Tab. No screen-reader testing was recorded.`,
    ],
  },
  scripts: {
    design: {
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
  },
};

// Same question, different lens: the doc's checkout comparison across General, Financial Analyst and UI/UX Designer.
const checkoutId = "checkout-redesign";
const checkoutQuestion = "Should we redesign our checkout experience?";
const shippingObservation = "In five checkout usability sessions, three shoppers looked for shipping costs before they appeared on the final step.";
const completionLimit = "The study did not measure checkout completion.";
const checkoutFinding = "The brief supports the shipping-cost observation. The effect on checkout completion still needs measurement.";
const economics = {
  revenue: "FY2025 online revenue was ₹600 lakh.",
  quotes: "FY2025 quotes: a full checkout redesign is ₹18 lakh; showing shipping costs on the cart page is ₹2 lakh.",
  unmeasured: "Neither change has a measured effect on checkout completion or revenue.",
};
const quoteClaim = "A full checkout redesign is quoted at ₹18 lakh, against ₹2 lakh for showing shipping costs on the cart page.";
const shareClaim = "The ₹18 lakh quote equals 3% of FY2025 online revenue.";
const savingClaim = "The cart-page fix costs ₹16 lakh less.";
const unmeasuredClaim = "Neither change has a measured effect on checkout completion or revenue";
const shopperClaim = "3 of 5 shoppers looked for shipping costs before the final step";
const quoteOperand = (token: string) => inr(economics.quotes, token, "FY2025", `${checkoutId}.2.1`);

const checkoutExample: Walkthrough = {
  id: checkoutId, mode: "design", lenses: ["general", "finance", "design"], title: checkoutQuestion, prompt: checkoutQuestion,
  description: "One question, three lenses: General Chat, Financial Analyst and UI/UX Designer.",
  document: {
    id: checkoutId, filename: "Checkout usability brief", kind: "sample", truncated: false,
    pages: [
      `${shippingObservation} ${completionLimit}`,
      `Checkout economics · fictional · INR\n\n${economics.revenue} ${economics.quotes} ${economics.unmeasured}`,
    ],
  },
  scripts: {
    design: {
      answer: `In the **checkout flow**, 3 of 5 shoppers **looked for shipping costs before they were shown on the final step** [source:checkout-redesign.1.1].

**Likely impact:** uncertainty and frustration, possibly abandoned carts, but that is still a hypothesis because completion wasn’t measured. [source:checkout-redesign.1.1]

Before a full redesign, I’d prioritize a **targeted improvement**:
1. **Surface shipping costs earlier** in the flow, or make them easier to estimate upfront.
2. **Test whether this reduces hesitation** and improves completion.

**Validation plan**
- Time to find shipping cost
- Checkout completion rate

Test with keyboard navigation and screen readers if the pricing disclosure is moved or expanded.`,
      observations: [
        {
          page: 1, claim: "In the checkout flow, 3 of 5 shoppers looked for shipping costs before they were shown on the final step.",
          excerpt: shippingObservation, explanation: "The brief reports the count and where shipping costs first appeared.",
        },
        { page: 1, claim: "completion wasn’t measured", excerpt: completionLimit, explanation: checkoutFinding },
      ],
      rationale: [
        "The answer cites the study and frames frustration and abandonment as hypotheses.",
        "The recommendation focuses on when shoppers can find shipping costs in checkout.",
        "The sessions help prioritize the change. Its effect on checkout completion is still unknown.",
        "The answer proposes keyboard and screen-reader testing. The brief contains no accessibility observations.",
        "The test measures both time to find shipping costs and checkout completion.",
      ],
      rubricScores: ["2", "2", "1", "1", "2"],
    },
    finance: {
      answer: `### Checkout redesign: the economics

**Test the cart-page fix before funding a full redesign.** ${quoteClaim} [source:${checkoutId}.2.1]

**Cost against revenue.** ${shareClaim} [source:${checkoutId}.2.1] ${savingClaim} [source:${checkoutId}.2.1]

**Break-even.** The redesign pays back only if it adds enough margin to recover its cost. ${unmeasuredClaim}, so break-even can’t be checked yet. [source:${checkoutId}.2.1] In the usability sessions, ${shopperClaim}, which supports trying the cheaper fix first. [source:${checkoutId}.1.1]

**To check break-even, add:** your gross margin, and checkout completion before and after the cart-page test.`,
      observations: [
        { page: 2, claim: quoteClaim, excerpt: economics.quotes, explanation: "The brief lists both FY2025 quotes." },
        {
          page: 2, claim: shareClaim, excerpt: `${economics.revenue} ${economics.quotes}`, explanation: "Divide the redesign quote by FY2025 online revenue.",
          calculation: { operation: "ratio", claimed: "3%", left: quoteOperand("₹18"), right: inr(economics.revenue, "₹600", "FY2025", `${checkoutId}.2.1`) },
        },
        {
          page: 2, claim: savingClaim, excerpt: economics.quotes, explanation: "Subtract the cart-page quote from the redesign quote.",
          calculation: { operation: "difference", claimed: "₹16", left: quoteOperand("₹18"), right: quoteOperand("₹2") },
        },
        { page: 2, claim: unmeasuredClaim, excerpt: economics.unmeasured, explanation: "The brief records no measured effect, so the answer does not assume an uplift." },
        { page: 1, claim: shopperClaim, excerpt: shippingObservation, explanation: "The usability sessions report the count." },
      ],
      rationale: [
        "Each cost and revenue figure is cited to the checkout brief.",
        "The 3% share and the ₹16 lakh difference reproduce from the quoted figures.",
        "All amounts are FY2025 figures in ₹ lakh.",
        "The answer states that neither change has a measured effect, so it assumes no uplift.",
        "It names the inputs needed to check break-even but does not quantify a downside case.",
      ],
      rubricScores: ["2", "2", "2", "2", "1"],
    },
  },
  generalAnswer: `There is some evidence of a usability issue, but it is not enough on its own to conclude that a full redesign is needed.

- In 3 of 5 usability sessions, shoppers tried to find shipping costs before they were shown on the final step [source:checkout-redesign.1.1].
- The study did **not** measure checkout completion, so we do not know whether this issue is actually hurting conversions or just creating friction [source:checkout-redesign.1.1].

A better next step would be to test smaller changes such as surfacing shipping estimates earlier, then measure impact on completion and drop-off.`,
};

export const walkthroughs = [businessCase, websiteReview, checkoutExample];

const isWalkthroughMode = (mode: string): mode is WalkthroughMode => (expertModes as readonly string[]).includes(mode);
const heading = (markdown: string) => markdown.split("\n", 1)[0];

export function walkthroughAnswer(task: Task, sources: Source[]) {
  const example = walkthroughs.find(({ document, prompt }) =>
    task.document?.kind === "sample" && task.document.id === document.id && task.prompt.toLowerCase() === prompt.toLowerCase(),
  );
  const markdown = task.mode === "general" ? example?.generalAnswer
    : isWalkthroughMode(task.mode) ? example?.scripts[task.mode]?.answer
    : undefined;
  return markdown && { markdown, assumptions: [], sourceIds: sources.filter(({ id }) => markdown.includes(`[source:${id}]`)).map(({ id }) => id) };
}

/** Scripted review for a walkthrough answer, including its corrected revision. */
export function walkthroughReview(markdown: string, mode: string, sources: Source[]): RawEvaluation | undefined {
  if (!isWalkthroughMode(mode)) return;
  const example = walkthroughs.find(({ scripts }) => {
    const script = scripts[mode];
    return Boolean(script) && heading(script!.answer) === heading(markdown);
  });
  const script = example?.scripts[mode];
  if (!example || !script) return;
  const answerText = claimText(markdown);
  return {
    claims: script.observations.flatMap(({ page, claim, excerpt, explanation, calculation, verdict, missingInput }) => {
      const source = sources.find(({ docId, page: number }) => docId === example.document.id && number === page);
      if (!source || !answerText.includes(claimText(claim))) return [];
      return [{ claim, excerpt, explanation, verdict: verdict ?? "supported", sourceIds: [source.id], correction: null, calculation: calculation ?? null, missingInput: missingInput ?? null }];
    }),
    rubric: personas[mode].rubric.map((criterion, index) => ({
      criterion, score: sources.length ? (script.rubricScores?.[index] ?? "2") : "0",
      explanation: sources.length ? script.rationale[index] : "Attach the example evidence to assess this scripted answer.",
    })),
    limitations: ["Scripted walkthrough with fictional material."],
  };
}
