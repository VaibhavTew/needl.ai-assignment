import { BadgeCheck, CircleHelp, LoaderCircle, PenLine, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { claimText, summarizeReview } from "@/lib/checks";
import type { TurnResponse } from "./chat-session";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The short review shown under an expert answer: what passed, what was corrected and what could not be checked. */
export function ReviewSummary({ response }: { response: Pick<TurnResponse, "state" | "evaluation" | "corrections" | "sources"> }) {
  const { state, evaluation, corrections = [] } = response;
  if (state === "checking") return <div className="review-summary" role="status">
    <span className="summary-badge muted"><LoaderCircle size={13} className="spin" />{corrections.length ? "Rechecking the corrected answer" : "Checking before you act on it"}</span>
    <p className="summary-note">{corrections.length ? `${plural(corrections.length, "correction")} applied. Running the checks again.` : "Recalculating figures and matching claims to sources."}</p>
  </div>;
  if (state === "preview") return <div className="review-summary">
    <span className="summary-badge muted"><ShieldCheck size={13} />Checklist preview</span>
    <p className="summary-note">Live analysis scores your criteria and checks each claim against its source.</p>
  </div>;
  if (state === "stale") return <div className="review-summary">
    <span className="summary-badge amber"><TriangleAlert size={13} />Edited · recheck needed</span>
    <p className="summary-note">You applied a change after the review. Recheck before relying on it.</p>
  </div>;
  if (!evaluation || state !== "complete") return state === "incomplete" ? <div className="review-summary">
    <span className="summary-badge amber"><TriangleAlert size={13} />Not verified · check incomplete</span>
    <p className="summary-note">The answer is available, but its checks did not finish. Retry from the review.</p>
  </div> : null;

  const summary = summarizeReview(evaluation, corrections);
  const failed = evaluation.checks.filter(({ verdict }) => verdict === "contradicted");
  const unchecked = evaluation.checks.filter(({ verdict }) => verdict === "insufficient_evidence");
  const material = summary.passed + summary.failed + summary.unchecked;
  const headline = summary.verified ? `Verified · all ${plural(material, "material check")} passed`
    : material ? `Not verified · ${[failed.length && `${failed.length} unresolved`, unchecked.length && `${unchecked.length} couldn’t be checked`, summary.weakCriteria && plural(summary.weakCriteria, "rubric gap")].filter(Boolean).join(" · ")}`
    : "Not verified · no factual claims could be checked";

  return <div className={`review-summary ${summary.verified ? "verified" : "unverified"}`} aria-label="Review summary">
    <span className={`summary-badge ${summary.verified ? "green" : "amber"}`}>{summary.verified ? <BadgeCheck size={13} /> : <ShieldAlert size={13} />}{headline}</span>
    <ul className="summary-lines">
      {summary.passed > 0 && <li className="passed"><BadgeCheck size={13} aria-hidden="true" /><span><strong>Passed:</strong> {plural(summary.passed, "claim")} matched to sources{evaluation.checks.some(({ calculation, verdict }) => calculation && verdict === "supported") ? ", figures recalculated" : ""}</span></li>}
      {corrections.map((correction) => <li className="corrected" key={correction.checkId}><PenLine size={13} aria-hidden="true" /><span><strong>Corrected:</strong> {correction.label}</span></li>)}
      {failed.map((check) => <li className="failed" key={check.id}><TriangleAlert size={13} aria-hidden="true" /><span><strong>Unresolved:</strong> {claimText(check.claim)}</span></li>)}
      {unchecked.map((check) => <li className="unchecked" key={check.id}><CircleHelp size={13} aria-hidden="true" /><span><strong>Couldn’t check:</strong> {claimText(check.claim)}{check.missingInput && <em> Add {check.missingInput} to check this.</em>}</span></li>)}
      {!material && <li className="unchecked"><CircleHelp size={13} aria-hidden="true" /><span>{response.sources.length ? "The answer made no factual claims the sources could confirm." : "Attach a source so claims and figures can be checked."}</span></li>}
    </ul>
  </div>;
}
