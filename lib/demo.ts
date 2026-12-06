import { type Answer, type RawClaim, type RawEvaluation, type Source, type Task, type Variant } from "./contracts";
import { scenarios } from "./examples";
import { personas, type Expert } from "./personas";
import { sample } from "./sources";
import { walkthroughAnswer, walkthroughReview } from "./walkthroughs";

export const growthClaim = "Northstar’s revenue grew 25% year over year.";
export const expansionClaim = "Northstar is expanding internationally.";
const marginClaim = "Northstar reported an FY2024 EBITDA margin of 18%.";
const revenueClaim = "Revenue increased from $100M in FY2023 to $120M in FY2024.";
const pilotClaim = "In the Q1 pilot, 64% of small business accounts completed guided setup within 24 hours, compared with 52% on the standard flow.";
const contributionQuote = "First-year incremental gross contribution is projected at $60K.";
const supportQuote = "First-year support costs are estimated at $10K.";
const buildQuote = "First-year build costs are estimated at $40K.";
const contributionClaim = "Projected first-year contribution after support is $50K before build costs.";
const pilotHeading = "### Pilot guided setup next quarter";
const financeHeading = "### Check the economics of the guided setup pilot";
const engineeringPilotHeading = "### Ship guided setup behind a rollout flag";

function scenarioEvidence(scenario: typeof scenarios[number], sources: Source[]) {
  return scenario.observations.flatMap((observation) => {
    const source = sources.find(({ docId, page, text }) => docId === scenario.document.id && page === observation.page && text.includes(observation.excerpt));
    return source ? [{ ...observation, claim: observation.claim ?? observation.excerpt, sourceId: source.id }] : [];
  });
}

function quoteBlock(value: string) {
  return value.split("\n").map((line) => `> ${line.replace(/\[/g, "\\[").replace(/</g, "\\<")}`).join("\n");
}

export function demoAnswer(task: Task, sources: Source[], variant: Exclude<Variant, "D">) {
  if (task.mode === "custom") {
    const source = sources[0];
    const preview = source ? `\n\n**Top retrieved passage**\n\n${quoteBlock(source.text.slice(0, 280).trim())}\n\n[source:${source.id}]` : "";
    return {
      markdown: `### Custom persona preview\n\nThe offline demo shows your saved workflow and the source it would bring into the answer. Custom generation and scoring require live analysis.\n\n**Your workflow**\n\n${quoteBlock(task.persona.instructions)}${preview}`,
      assumptions: [], sourceIds: source ? [source.id] : [],
    };
  }
  const walkthrough = variant === "C" ? walkthroughAnswer(task, sources) : undefined;
  if (walkthrough) return walkthrough;
  const mode = variant === "A" ? "general" : task.mode;
  const byPage = (page: number) => sources.find((source) => source.docId === sample.id && source.page === page);
  const cite = (page: number) => ` [source:${byPage(page)?.id}]`;
  let markdown: string;
  const assumptions: string[] = [];
  const scenario = task.document?.kind === "sample" ? scenarios.find(({ document }) => document.id === task.document?.id) : undefined;
  if (scenario) {
    const evidence = scenarioEvidence(scenario, sources).map(({ claim, sourceId }) => `- ${claim} [source:${sourceId}]`).join("\n");
    if (mode === scenario.mode && variant === "C") {
      markdown = `### ${scenario.heading}\n\n${scenario.recommendation}\n\n**What the source shows**\n\n${evidence}\n\n**Next step.** ${scenario.nextStep}`;
    } else {
      markdown = `### ${scenario.document.filename}\n\n${evidence}\n\n${variant === "B" && mode === scenario.mode ? scenario.recommendation : `Choose ${personas[scenario.mode].label} to try this example’s full review.`}`;
    }
  } else if (task.document?.kind === "sample" && byPage(1)?.text.startsWith("Northstar Software") && byPage(2) && byPage(3)) {
    const priorPilot = task.history.some(({ role, content }) => role === "assistant" && content.includes(pilotHeading));
    const hasPilot = Boolean(byPage(4)?.text.includes(pilotClaim));
    const launchQuestion = hasPilot && /\bguided setup\b/i.test(task.prompt) && /\b(launch|rollout|pilot)\b/i.test(task.prompt);
    const followUp = task.history.length && !priorPilot ? "\n\nThis follows the earlier discussion using the same Northstar briefing." : "";
    switch (mode) {
      case "finance":
        if (variant === "C" && (launchQuestion || (hasPilot && priorPilot && /\b(economics|costs?|payback|afford|investment|budget|rollout|profitable|financial|worth|viable)\b/i.test(task.prompt)))) {
          const decision = priorPilot ? "Keep the small-business rollout from the product answer gated." : "Fund a limited rollout to test conversion before committing to a broad launch.";
          markdown = `${financeHeading}\n\n**Decision.** ${decision}\n\n**Economics.** ${contributionQuote}${cite(4)} ${supportQuote}${cite(4)} ${buildQuote}${cite(4)} ${contributionClaim}${cite(4)}\n\n**What could change the decision.** The 24-hour completion lift is promising. The briefing says the Q1 pilot did not measure paid conversion.${cite(4)} Track incremental paid conversion and support cost per account before expanding.`;
          assumptions.push("Finance's first-year contribution and cost figures are projections in USD.");
          break;
        }
        markdown = variant === "B"
          ? `### Financial snapshot\n\n${revenueClaim}${cite(1)} ${marginClaim}${cite(1)}\n\nCompare the draft with the reported figures before circulating it.`
          : `### Northstar board update\n\n**Reported results.** ${revenueClaim}${cite(1)} ${marginClaim}${cite(1)}\n\n**Draft wording to review**\n\n1. ${growthClaim}${cite(3)}\n2. ${expansionClaim}${cite(3)}\n\n**Next step.** Reconcile the growth rate against the reported periods and ask for a signed expansion plan before presenting a market outlook.`;
        break;
      case "product":
        if (hasPilot && variant === "C" && /\b(launch|rollout|pilot)\b/i.test(task.prompt)) {
          markdown = `${pilotHeading}\n\n**Recommendation.** Launch a limited guided setup rollout for small businesses. Gate broader release on results from a holdout group.\n\n**What we know.** ${pilotClaim}${cite(4)} The pilot did not measure paid conversion.${cite(4)}\n\n**MVP.** Guide customers through account setup and measure completion within 24 hours. Monitor setup-related support contacts and paid conversion before widening the rollout.\n\n**Decision gate.** Agree on a minimum completion lift before the test, then review the result with Finance alongside the cost of expanding.`;
          assumptions.push("The team can instrument setup completion, support contacts, and paid conversion for both groups.");
          break;
        }
        markdown = variant === "B"
          ? `### Product priority\n\nStart with small-business onboarding. The briefing identifies account setup as a friction point.${cite(2)} Test improvements before expanding the rollout.`
          : `### Prioritize small-business onboarding\n\nThe briefing identifies account setup as the biggest reported friction for small business customers.${cite(2)}\n\n**MVP.** Test a shorter setup flow with one cohort. Keep larger workflow changes out of this release until the baseline is measured.\n\n**Success metric.** Compare setup completion within 24 hours against the existing flow. Track support contacts as a guardrail.\n\n**Decision.** Establish the baseline, then set a lift target and a rollout threshold.`;
        assumptions.push("A controlled rollout and setup instrumentation are available.");
        break;
      case "engineer":
        if (launchQuestion && variant === "C") {
          markdown = `${engineeringPilotHeading}\n\n**Implementation.** Reuse the setup flow and persist steps server-side. Use a per-account flag to keep pilot and holdout assignment stable across devices.\n\n**Validation.** ${pilotClaim}${cite(4)} Instrument flow completion, step errors, and support contacts so the team can distinguish a real improvement from a broken path. The pilot did not measure paid conversion.${cite(4)}\n\n**Rollback.** Return flagged accounts to standard setup without losing progress. Test resume, duplicate events, and the rollback path before widening the rollout.`;
          assumptions.push("The team has account-level rollout controls and can record setup events without storing document contents.");
          break;
        }
        markdown = variant === "B"
          ? `### A simple review workflow\n\nRetrieve passages from the briefing and compare draft claims against them. ${revenueClaim}${cite(1)} Route weak evidence to a reviewer.`
          : `### Build a source-scoped review pipeline\n\n1. Retrieve relevant page passages and keep each passage’s source ID.\n2. Extract factual claims from the draft. Compute growth from the reported periods with deterministic arithmetic. ${revenueClaim}${cite(1)}\n3. Route contradictions and claims without evidence to a reviewer. Keep the original draft available.\n\n**First test.** Measure exact quote alignment, false support and timeout behavior. Store operational counts without recording document text.`;
        break;
      default:
        markdown = launchQuestion
          ? `### Start with a limited launch\n\n${pilotClaim}${cite(4)} The pilot did not measure paid conversion.${cite(4)}\n\nTry guided setup with a small group next quarter, gather feedback, and decide whether to expand once you have more results.`
          : `### Briefing summary\n\n${revenueClaim}${cite(1)} ${marginClaim}${cite(1)}\n\nThe briefing highlights onboarding for small business customers.${cite(2)}`;
    }
    markdown += followUp;
  } else if (sources.length) {
    const source = sources[0];
    const excerpt = source.text.slice(0, 240).trim();
    const focus = mode === "finance" ? "Identify the period and unit for each amount before recomputing a derived figure." : mode === "product" ? "Separate observed customer friction from proposed solutions and choose one outcome to measure." : mode === "engineer" ? "Identify the inputs and failure cases, then define a small acceptance test." : "Identify which statements in the passage directly answer your question.";
    markdown = `### Source preview\n\n${quoteBlock(excerpt)}\n\n[source:${source.id}]\n\n${focus}\n\nThis offline fixture shows a retrieved passage. Live mode can analyze the full task.`;
  } else {
    const framework = {
      general: "State the decision, gather relevant facts, and identify the next action.",
      product: "Start with the affected segment and the problem. Define a measurable outcome, then compare the smallest viable options.",
      finance: "Collect comparable periods, establish the currency and units, and reconcile reported figures before calculating changes.",
      design: "Identify the page, intended audience and task. Share page content or usability observations before assessing specific issues.",
      engineer: "Define the requirements and failure cases. Start with the simplest viable architecture and test correctness before adding complexity.",
    }[mode];
    markdown = `### ${mode === "general" ? "A starting point" : personas[mode].label}\n\n${framework}\n\nAttach a source to see how evidence is presented in the offline demo.`;
  }
  return { markdown, assumptions, sourceIds: sources.filter(({ id }) => markdown.includes(`[source:${id}]`)).map(({ id }) => id) };
}

export function demoEvaluation(answer: Answer, sources: Source[], mode: Expert): RawEvaluation {
  const walkthrough = walkthroughReview(answer.markdown, mode, sources);
  if (walkthrough) return walkthrough;
  const claims: RawClaim[] = [];
  const results = sources.find(({ id, text }) => id === "northstar.1.1" && text.includes("FY2024 revenue was $120M."));
  const operations = sources.find(({ id, text }) => id === "northstar.2.1" && text.includes("The briefing does not report an international expansion plan"));
  const pilot = sources.find(({ id, text }) => id === "northstar.4.1" && text.includes(pilotClaim));
  const add = (claim: string, verdict: RawClaim["verdict"], source: Source | undefined, excerpt: string, explanation: string, rest: Partial<RawClaim> = {}) => {
    if (!answer.markdown.includes(claim) || (source && !source.text.includes(excerpt))) return;
    claims.push({ claim, verdict, sourceIds: source ? [source.id] : [], excerpt: source ? excerpt : null, explanation, calculation: null, correction: null, missingInput: null, ...rest });
  };
  const scenario = scenarios.find(({ document }) => sources.some(({ docId }) => docId === document.id));
  if (scenario) {
    for (const observation of scenarioEvidence(scenario, sources)) {
      const { sourceId, calculation } = observation;
      const source = sources.find(({ id }) => id === sourceId);
      add(observation.claim, "supported", source, observation.excerpt, observation.explanation, calculation ? {
        calculation: { operation: "difference", left: { ...calculation.left, sourceId, unit: "USD" }, right: { ...calculation.right, sourceId, unit: "USD" }, claimed: calculation.result },
      } : {});
    }
    const completeAnswer = mode === scenario.mode && answer.markdown.startsWith(`### ${scenario.heading}`);
    const rubric = personas[mode].rubric.map((criterion, index) => ({
      criterion,
      score: completeAnswer ? "2" as const : "1" as const,
      explanation: completeAnswer ? scenario.rubric[index] : "The fixture exposes evidence excerpts. Its full rubric is scripted for the suggested lens.",
    }));
    const arithmetic = claims.some(({ calculation }) => calculation);
    return { claims, rubric, limitations: ["This answer and its rubric use a fictional scenario.", ...(arithmetic ? ["Arithmetic is recomputed from the cited inputs."] : [])] };
  }
  const revenueExcerpt = "FY2023 revenue was $100M. FY2024 revenue was $120M.";
  if (results) {
    add(revenueClaim, "supported", results, revenueExcerpt, "Both reported revenue figures match their periods in the briefing.");
    add(marginClaim, "supported", results, "The FY2024 EBITDA margin was 18%.", "The briefing reports the same margin and fiscal year.");
    for (const value of ["25%", "20%"]) {
      add(growthClaim.replace("25%", value), "supported", results, revenueExcerpt, "Recalculate the stated growth from the two reported periods.", {
        calculation: { operation: "growth", left: { sourceId: results.id, quote: "FY2024 revenue was $120M.", token: "$120M", unit: "USD", period: "FY2024" }, right: { sourceId: results.id, quote: "FY2023 revenue was $100M.", token: "$100M", unit: "USD", period: "FY2023" }, claimed: value },
      });
    }
  }
  add(expansionClaim, "insufficient_evidence", operations, "The briefing does not report an international expansion plan, a launch date, or overseas operating results.", "The expansion statement appears in the draft. The operating update supplies no approved plan or results.", { correction: { original: expansionClaim, replacement: "The supplied material does not establish this claim." }, missingInput: "an approved expansion plan or overseas operating results" });
  if (operations) add("The briefing identifies account setup as the biggest reported friction for small business customers.", "supported", operations, "The biggest reported friction is account setup for small business customers.", "The operating update identifies account setup as the biggest reported friction for this segment.");
  if (pilot) {
    add(pilotClaim, "supported", pilot, pilotClaim, "The pilot reports setup completion for both groups.");
    for (const claim of ["The pilot did not measure paid conversion.", "The briefing says the Q1 pilot did not measure paid conversion."]) {
      add(claim, "supported", pilot, "The pilot covered 200 accounts and did not measure paid conversion.", "The briefing reports completion and leaves the conversion assumption untested.");
    }
    for (const quote of [contributionQuote, supportQuote, buildQuote]) add(quote, "supported", pilot, quote, "The source states this as a first-year estimate in USD.");
    add(contributionClaim, "supported", pilot, `${contributionQuote} ${supportQuote}`, "Subtract projected first-year support costs from gross contribution.", {
      calculation: { operation: "difference", left: { sourceId: pilot.id, quote: contributionQuote, token: "$60K", unit: "USD", period: "first-year" }, right: { sourceId: pilot.id, quote: supportQuote, token: "$10K", unit: "USD", period: "first-year" }, claimed: "$50K" },
    });
  }
  const wrongGrowth = answer.markdown.includes(growthClaim);
  const correctedGrowth = answer.markdown.includes(growthClaim.replace("25%", "20%"));
  const rubricNotes = {
    finance: [
      ["2", "Figures and periods link to the briefing."],
      [wrongGrowth ? "0" : correctedGrowth || answer.markdown.includes(contributionClaim) ? "2" : "1", wrongGrowth ? "The draft growth rate differs from the deterministic calculation." : "The checked arithmetic uses the periods and values stated in the source."],
      ["2", "The response preserves periods and USD units."],
      ["1", "The response identifies the projections that need validation."],
      ["1", "The response identifies the main evidence gap. A sensitivity range would help with the decision."],
    ],
    product: [
      ["2", "The answer identifies account setup as the onboarding problem."],
      ["2", "Small business customers are the segment named in the evidence."],
      ["2", "The answer proposes a narrower setup experiment for one cohort."],
      ["1", "The experiment depends on instrumentation and a controlled rollout."],
      ["2", "Setup completion and support contacts make the decision measurable."],
    ],
    engineer: answer.markdown.startsWith(engineeringPilotHeading) ? [
      ["2", "The rollout reuses the existing setup flow and scopes the change to flagged accounts."],
      ["2", "The validation plan separates the measured pilot outcome from proposed instrumentation."],
      ["2", "The plan covers retries, resume, and rollback without losing progress."],
      ["1", "The plan calls for account-level controls. It leaves access-policy details for implementation."],
      ["2", "It keeps the holdout stable while monitoring adoption and failure signals."],
    ] as const : [
      ["2", "Retrieval, claim extraction and deterministic arithmetic form a small review pipeline."],
      ["2", "The workflow grounds numeric inputs in the two reported fiscal periods."],
      ["2", "The proposed reviewer handles contradictions and insufficient evidence."],
      ["1", "The pipeline avoids recording document text. Input trust boundaries need more detail."],
      ["1", "The test plan covers quote alignment, false support and timeouts."],
    ] as const,
  } as const;
  const fullSample = Boolean(results && [pilotHeading, financeHeading, engineeringPilotHeading, "### Northstar board update", "### Prioritize small-business onboarding", "### Build a source-scoped review pipeline"].some((heading) => answer.markdown.includes(heading)));
  const rubric = personas[mode].rubric.map((criterion, index) => {
    const [score, explanation] = fullSample && mode !== "design" ? rubricNotes[mode][index] : ["1", "The scripted answer provides a starting point. An open-ended review requires live analysis."] as const;
    return { criterion, score, explanation };
  });
  return { claims, rubric, limitations: ["Scripted demo checks cover named fixture claims. Arbitrary assertions and pasted passages require live review."] };
}
