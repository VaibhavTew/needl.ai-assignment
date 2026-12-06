import { BookOpen, ChevronDown, ListChecks } from "lucide-react";
import type { Task } from "@/lib/contracts";
import type { TurnResponse } from "./chat-session";

const finance = {
  stock: ["Read the company briefing", "Weigh growth, valuation and downside", "Check evidence and investment relevance"],
  general: ["Identify figures, periods and units", "Analyze the financial question", "Check evidence and financial relevance"],
};
const design = {
  website: ["Read the site brief and task observations", "Prioritize friction in the main user journey", "Check evidence, UX relevance and accessibility"],
  general: ["Identify the audience, task and available material", "Prioritize user friction and design changes", "Check evidence and the validation plan"],
};

function planFor(task: Task) {
  const question = task.prompt.toLowerCase();
  if (task.mode === "finance") return /\b(stock|invest\w*|shares?|equity)\b/.test(question) ? finance.stock : finance.general;
  if (task.mode === "design") return /\b(website|site|webpage|booking)\b/.test(question) ? design.website : design.general;
}

export function WorkflowPreview({ turn, expandSample = true }: { turn: TurnResponse; expandSample?: boolean }) {
  const plan = planFor(turn.task);
  if (!plan) return null;
  const status = turn.error ? "Answer interrupted"
    : !turn.answer ? "Preparing answer"
    : turn.state === "complete" ? "Review ready"
    : turn.state === "checking" ? "Checking answer"
    : turn.state === "stale" ? "Revision needs recheck"
    : "Review incomplete";
  const hasSample = turn.task.document?.kind === "sample";
  return <details className="workflow-preview" open={hasSample && expandSample || undefined}>
    <summary><ListChecks size={15} /><strong>Workflow preview</strong><span>{status}</span><ChevronDown size={14} /></summary>
    <div className="workflow-body">
      <p>Illustrative steps for this question</p>
      <ol>{plan.map((step, index) => <li key={step}><span aria-hidden="true">{index + 1}</span>{step}</li>)}</ol>
      {!turn.task.document && <p className="workflow-source"><BookOpen size={13} /> Add a source to check factual claims.</p>}
    </div>
  </details>;
}
