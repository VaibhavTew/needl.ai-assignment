import { Check, Copy, FileText, LoaderCircle, RotateCcw, ShieldCheck, UserRound } from "lucide-react";
import type { Answer } from "@/lib/contracts";
import { roleLabel, type TurnResponse } from "./chat-session";
import { lensIcons, Markdown, Mark } from "./ui";
import { WorkflowPreview } from "./workflow-preview";

type ResponseCardProps = {
  response: TurnResponse;
  parallel: boolean;
  live: boolean;
  busy: boolean;
  copied: boolean;
  tourTarget: boolean;
  review: (tab: "evidence" | "quality") => void;
  openSource: (id: string) => void;
  copy: (answer: Answer) => void;
  retry: () => void;
};

const reviewLabels = {
  checking: "Checking answer…",
  preview: "View checklist",
  incomplete: "Check incomplete",
  stale: "Review revision",
  complete: "View checks",
};

export function ResponseCard({ response, parallel, live, busy, copied, tourTarget, review, openSource, copy, retry }: ResponseCardProps) {
  const { answer, error, evaluation, original, sources, state, task } = response;
  const Icon = task.mode === "custom" ? UserRound : lensIcons[task.mode];
  const attentionCount = evaluation?.checks.filter(({ verdict }) => verdict === "contradicted" || verdict === "insufficient_evidence").length ?? 0;
  const label = roleLabel(task);

  return <article className="answer" aria-label={label}>
    <div className="answer-head">
      <span className={`tile-icon ${task.mode}`}>{task.mode === "general" ? <Mark size={16} /> : <Icon size={16} />}</span>
      <strong>{label}</strong>
      {!live && <span className="answer-tag">Demo</span>}
      {answer?.revised && <span className="answer-tag revised">Revised</span>}
    </div>
    <WorkflowPreview turn={response} expandSample={!parallel} />
    {answer ? <>
      <Markdown value={answer.markdown} sources={sources} openSource={openSource} />
      {answer.assumptions.length > 0 && <details className="answer-detail"><summary>Assumptions</summary><ul>{answer.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul></details>}
      {original && <details className="answer-detail"><summary>Original answer</summary><Markdown value={original.markdown} sources={sources} /></details>}
      {answer.notices.map((notice) => <p className="review-note" key={notice}>{notice}</p>)}
      <div className="answer-actions">
        {task.mode !== "general" && <button className="answer-review" data-tour={tourTarget ? "answer-checks" : undefined} onClick={() => review("quality")}>
          {state === "checking" ? <LoaderCircle size={14} className="spin" /> : <ShieldCheck size={15} />}
          {reviewLabels[state ?? "complete"]}
          {state === "complete" && attentionCount > 0 && <span>{attentionCount} to review</span>}
        </button>}
        {sources.length > 0 && <button onClick={() => review("evidence")} aria-label="View sources"><FileText size={14} />Sources</button>}
        <button className="copy-answer" onClick={() => copy(answer)} aria-label={copied ? "Copied answer" : "Copy answer"} title="Copy answer">
          {copied ? <Check size={15} /> : <Copy size={14} />}
        </button>
      </div>
    </> : error ? <div className="answer-error" role="alert">
      <p>{error}</p><button className="text-button" disabled={busy} onClick={retry}><RotateCcw size={14} />Retry answer</button>
    </div> : <p className="answer-loading" role="status"><LoaderCircle size={16} className="spin" />Preparing an answer…</p>}
  </article>;
}
