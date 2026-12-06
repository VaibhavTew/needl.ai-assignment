import { BookOpen, Check, ChevronDown, CircleAlert, ListChecks, LoaderCircle, Minus } from "lucide-react";
import { summarizeReview } from "@/lib/checks";
import { roleLabel, type TurnResponse } from "./chat-session";

type StepState = "done" | "active" | "waiting" | "skipped" | "attention";
const stepIcons = { done: Check, active: LoaderCircle, waiting: Minus, skipped: Minus, attention: CircleAlert };
const stepLabels: Record<StepState, string> = { done: "Done", active: "In progress", waiting: "Waiting", skipped: "Not run", attention: "Needs attention" };

/** The Expert Mode pipeline for one answer: Choose → Generate → Verify → Correct → Deliver. */
export function WorkflowPreview({ turn, expandSample = true }: { turn: TurnResponse; expandSample?: boolean }) {
  const { task, answer, state, evaluation, corrections = [], error } = turn;
  if (task.mode === "general") return null;
  const checking = state === "checking";
  const rechecking = checking && corrections.length > 0;
  const summary = evaluation && state === "complete" ? summarizeReview(evaluation, corrections) : null;
  const failing = summary ? summary.failed : 0;
  const steps: { title: string; detail: string; state: StepState }[] = [
    { title: "Choose", detail: `${roleLabel(task)}: role, lens and rubric`, state: "done" },
    { title: "Generate", detail: task.document ? "Answer with the retrieved source passages" : "Answer without a source", state: error ? "attention" : answer ? "done" : "active" },
    {
      title: "Verify", detail: state === "preview" ? "Scored in live analysis" : task.mode === "finance" ? "Rubric, source match and calculator" : "Rubric and source match",
      state: !answer ? "waiting" : state === "preview" ? "skipped" : checking && !rechecking ? "active" : state === "incomplete" ? "attention" : "done",
    },
    {
      title: "Correct",
      detail: corrections.length ? `${corrections.length} targeted ${corrections.length === 1 ? "fix" : "fixes"}, then rechecked` : failing ? "No safe correction: shown as unresolved" : summary ? "No failed checks to correct" : "One targeted revision if a check fails",
      state: rechecking ? "active" : corrections.length ? "done" : summary ? (failing ? "attention" : "skipped") : "waiting",
    },
    {
      title: "Deliver", detail: summary ? (summary.verified ? "Verified: every material check passed" : "Not verified: gaps shown below the answer") : "Answer, evidence and gaps",
      state: summary ? (summary.verified ? "done" : "attention") : "waiting",
    },
  ];
  const status = error ? "Answer interrupted"
    : !answer ? "Generating"
    : rechecking ? "Rechecking after correction"
    : checking ? "Verifying"
    : state === "preview" ? "Checklist preview"
    : state === "stale" ? "Edited · recheck needed"
    : summary ? (summary.verified ? "Verified" : "Delivered with gaps")
    : "Review incomplete";
  const hasSample = task.document?.kind === "sample";
  return <details className="workflow-preview" open={hasSample && expandSample || undefined}>
    <summary><ListChecks size={15} /><strong>How this answer was checked</strong><span>{status}</span><ChevronDown size={14} /></summary>
    <div className="workflow-body">
      <ol>{steps.map((step, index) => {
        const Icon = stepIcons[step.state];
        return <li key={step.title} className={`step-${step.state}`}>
          <span className="step-number" aria-hidden="true">{index + 1}</span>
          <span className="step-text"><strong>{step.title}</strong> {step.detail}</span>
          <span className="step-state" title={stepLabels[step.state]}><Icon size={12} className={step.state === "active" ? "spin" : undefined} aria-hidden="true" /><span className="sr-only">{stepLabels[step.state]}</span></span>
        </li>;
      })}</ol>
      {!task.document && <p className="workflow-source"><BookOpen size={13} /> Add a source so claims and figures can be checked.</p>}
    </div>
  </details>;
}
