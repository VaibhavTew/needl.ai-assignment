"use client";

import { useEffect, useRef } from "react";
import { ArrowRight, BadgeCheck, BookOpen, ChevronDown, CircleHelp, FileText, Layers3, LoaderCircle, PanelRightClose, PenLine, RotateCcw, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { claimText } from "@/lib/checks";
import type { AppliedCorrection, Check, Document, Evaluation, Source } from "@/lib/contracts";
import type { AnswerMode } from "@/lib/personas";
import { ReviewSummary } from "./review-summary";

export const verdicts = {
  supported: { label: "Passed", icon: BadgeCheck, color: "green" },
  contradicted: { label: "Failed", icon: TriangleAlert, color: "rose" },
  insufficient_evidence: { label: "Couldn’t check", icon: CircleHelp, color: "amber" },
  not_applicable: { label: "Recommendation", icon: Layers3, color: "muted" },
};

export function Verdict({ check }: { check: Check }) {
  const { label, icon: Icon, color } = verdicts[check.verdict];
  return <span className={`verdict ${color}`}><Icon size={13} aria-hidden="true" />{label}</span>;
}

type Props = {
  tab: "evidence" | "quality"; onTab: (tab: "evidence" | "quality") => void; close: () => void;
  document: Document | null; sources: Source[]; activeSource: string | null; openSource: (id: string | null) => void;
  loadSample: () => void; sampleName: string; remove: () => void; live: boolean; lens?: AnswerMode; lensLabel?: string; answerId?: string; pendingAnswer?: boolean;
  state?: Evaluation["status"] | "checking" | "stale"; evaluation?: Evaluation; corrections?: AppliedCorrection[];
  decisions?: Record<string, "accepted" | "retained">; decide: (check: Check, action: "accepted" | "retained") => void; recheck: () => void;
};

export function Review(props: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0; }, [props.tab, props.answerId]);
  const order = { contradicted: 0, insufficient_evidence: 1, supported: 2, not_applicable: 3 };
  const findings = props.evaluation?.checks.toSorted((a, b) => order[a.verdict] - order[b.verdict]) ?? [];
  const rubric = props.evaluation?.rubric ?? [];
  const rubricScore = props.state === "complete" && rubric.length && rubric.every(({ score }) => score !== null)
    ? `${rubric.reduce((sum, { score }) => sum + (score ?? 0), 0)}/${rubric.length * 2}`
    : null;
  const sourceLabel = (source: Source) => `Page ${source.page}${source.chunkId > 1 ? ` · Passage ${source.chunkId}` : ""}`;
  return <aside className="review" aria-label="Answer review">
    <header className="review-head"><span className="review-head-title"><Layers3 size={17} /> Review panel</span><button className="icon-button" aria-label="Hide review panel" onClick={props.close}><PanelRightClose size={17} /></button></header>
    <div className="review-tabs" aria-label="Review views"><button type="button" aria-pressed={props.tab === "evidence"} onClick={() => props.onTab("evidence")}><BookOpen size={14} />Evidence{props.sources.length > 0 && <span className="tab-count">{props.sources.length}</span>}</button><button type="button" aria-pressed={props.tab === "quality"} onClick={() => props.onTab("quality")}><ShieldCheck size={15} />Quality checks</button></div>
    <div className="review-scroll" ref={scroll}>
      {props.tab === "evidence" ? <>
        <h2 className="review-kicker">SOURCE MATERIAL</h2>
        {props.document ? <>
          <div className="attached-file"><span className="tile-icon blue"><FileText size={17} /></span><span><strong>{props.document.filename}</strong><small>{props.document.kind === "sample" ? "Fictional sample" : props.document.kind === "pdf" ? "PDF document" : "Pasted text"} · {props.document.pages.length} {props.document.pages.length === 1 ? "page" : "pages"}</small></span><button className="icon-button" aria-label="Delete source" onClick={props.remove}><X size={15} /></button></div>
          {props.document.truncated && <p className="review-note">Only the first 30 pages or 30,000 extracted characters were kept.</p>}
        </> : <>
          <div className="review-empty"><div className="empty-icon"><FileText size={21} strokeWidth={1.6} /></div><h2>No sources attached</h2><p>Add a document or paste text to ground your answers.</p></div>
          <button className="sample-card" onClick={props.loadSample}><span className="tile-icon blue"><FileText size={17} /></span><span><strong>Try a sample source</strong><small>{props.sampleName}</small></span><ArrowRight size={16} /></button>
        </>}
        {props.sources.length > 0 && <div className="passages"><h2 className="review-kicker">{props.answerId ? "ANSWER PASSAGES" : "SOURCE PASSAGES"}</h2>{props.sources.map((source) => <details key={source.id} open={props.activeSource === source.id}><summary onClick={(event) => { event.preventDefault(); props.openSource(props.activeSource === source.id ? null : source.id); }}><span><BookOpen size={14} />{sourceLabel(source)}</span><ChevronDown size={14} /></summary><p>{source.text}</p></details>)}</div>}
        {props.answerId && !props.sources.length && props.document && <p className="review-note">The selected answer has no passages from this source.</p>}
      </> : <>
        <div className="review-kicker">ANSWER REVIEW{props.lensLabel && <span>{props.lensLabel}</span>}</div>
        {props.pendingAnswer ? <div className="review-empty" role="status"><div className="empty-icon"><LoaderCircle size={22} className="spin" /></div><h2>Preparing the answer</h2><p>The rubric and source checks will appear here.</p></div>
          : (!props.answerId || props.lens === "general") && <div className="review-empty"><div className="empty-icon"><ShieldCheck size={22} /></div><h2>Not checked</h2><p>Quality and evidence checks appear here after an expert answers.</p></div>}
        {props.state === "checking" && <div className="review-empty" role="status"><div className="empty-icon"><LoaderCircle size={22} className="spin" /></div><h2>Checking the answer</h2><p>Reviewing role fit and available evidence.</p></div>}
        {props.state === "preview" && <div className="review-empty"><div className="empty-icon"><ShieldCheck size={22} /></div><h2>Checklist preview</h2><p>Live analysis scores your custom criteria and checks the answer against its sources.</p></div>}
        {(props.state === "incomplete" || props.state === "stale") && <div className="review-status" role="status"><TriangleAlert size={17} /><div><strong>{props.state === "stale" ? "Revision needs recheck" : "Check incomplete"}</strong><p>{props.state === "stale" ? "Findings below refer to the earlier answer." : props.evaluation?.limitations[0] || "The answer is available. Try the checks again."}</p><button className="text-button" onClick={props.recheck}><RotateCcw size={13} />{props.state === "stale" ? "Recheck answer" : "Retry checks"}</button></div></div>}
        {props.evaluation && <>
          {props.state === "complete" && <ReviewSummary response={{ state: props.state, evaluation: props.evaluation, corrections: props.corrections, sources: props.sources }} />}
          {props.corrections && props.corrections.length > 0 && <div className="corrections-made"><h2 className="review-kicker">CORRECTED BEFORE DELIVERY <span>{props.corrections.length}</span></h2>{props.corrections.map((item) => <div key={item.checkId} className="correction-made">
            <strong><PenLine size={13} />{item.label}</strong>
            <p><span className="sr-only">Draft: </span><del>{item.original}</del></p>
            <p><span className="sr-only">Corrected: </span>{item.replacement}</p>
          </div>)}</div>}
          {findings.length ? <div className="claim-list"><h2 className="review-kicker">UNIVERSAL CHECKS · CLAIMS VS SOURCES <span>{findings.length}</span></h2>{findings.map((check) => <details key={check.id} className="claim" open={check.verdict !== "supported" && check.verdict !== "not_applicable" || undefined}>
            <summary><div><Verdict check={check} /><strong>{claimText(check.claim)}</strong></div><ChevronDown size={14} /></summary>
            <div className="claim-detail"><p>{check.explanation}</p>{check.missingInput && <p className="missing-input"><CircleHelp size={13} />To check this, add {check.missingInput}.</p>}{check.excerpt && <blockquote>{check.excerpt}</blockquote>}{check.sourceIds.map((id) => { const source = props.sources.find((item) => item.id === id); return source ? <button key={id} className="text-button" onClick={() => props.openSource(id)}><BookOpen size={13} />{sourceLabel(source)}</button> : null; })}
              {check.calculation && <div className="formula"><span>{check.calculation.formula}</span><strong>= {check.calculation.result}</strong></div>}
              {check.correction && <div className="correction"><span>PROPOSED CORRECTION</span><p>{claimText(check.correction.replacement)}</p>{props.decisions?.[check.id] ? <small role="status">{props.decisions[check.id] === "accepted" ? "Correction applied" : "Original retained"}</small> : <div><button className="primary-button compact" disabled={props.state === "checking"} onClick={() => props.decide(check, "accepted")}>Apply</button><button className="secondary-button compact" disabled={props.state === "checking"} onClick={() => props.decide(check, "retained")}>Keep original</button></div>}</div>}
            </div></details>)}</div> : props.state === "complete" && <p className="review-note">No factual findings were returned for this answer.</p>}
          {rubric.length > 0 && <div className="rubric"><h2 className="review-kicker">ROLE RUBRIC{props.lensLabel ? ` · ${props.lensLabel.toUpperCase()}` : ""} {rubricScore && <span>{rubricScore} total</span>}</h2>{rubric.map((item, index) => <details key={item.criterion} open={index < 2 || undefined}><summary><span>{item.criterion}</span><code>{item.score === null ? "Unscored" : `${item.score}/2`}</code></summary><p>{item.explanation}</p></details>)}</div>}
          {props.evaluation.limitations.map((limit, index) => <p className="review-note" key={index}>{limit}</p>)}
        </>}
      </>}
    </div>
    <footer className="review-footer"><ShieldCheck size={15} /><span>{props.live ? "Evidence scope: attached sources only" : "Source storage is session-only"}</span></footer>
  </aside>;
}
