"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, FlaskConical, LoaderCircle, X } from "lucide-react";
import { variants, type Comparison, type Document, type Task, type Variant } from "@/lib/contracts";
import { personas, type Expert } from "@/lib/personas";
import { featuredExamples, scenarios } from "@/lib/examples";
import { sample } from "@/lib/sources";
import { api, Markdown, Modal } from "./ui";
import { Verdict } from "./review";

const labels = { A: "General baseline", B: "Simple role prompt", C: "Structured persona", D: "Structured + reviewed" };

export function ComparisonView({ document, initialMode, live, close }: { document: Document | null; initialMode: Expert; live: boolean; close: () => void }) {
  const [prompt, setPrompt] = useState(() => scenarios.find((scenario) => scenario.document.id === document?.id)?.prompt ?? featuredExamples.find(({ mode }) => mode === initialMode)!.prompt);
  const [mode, setMode] = useState(initialMode);
  const [results, setResults] = useState<Partial<Record<Variant, Comparison | string>>>({});
  const [running, setRunning] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const evaluatedTask = useRef<Task | null>(null);
  const selectedSource = document ?? sample;
  useEffect(() => () => controller.current?.abort(), []);
  const resultCount = Object.values(results).filter((item) => item && typeof item !== "string").length;
  const failures = Object.values(results).filter((item) => typeof item === "string" || item?.evaluation.status === "incomplete").length;

  async function run() {
    if (!prompt.trim() || running) return;
    const request = new AbortController(); controller.current = request;
    const task = { prompt: prompt.trim(), mode, history: [], document: selectedSource };
    evaluatedTask.current = task;
    setResults({}); setRunning(true);
    async function variant(id: Variant, baseline?: Comparison) {
      try {
        const result = await api<Comparison>({ action: "compare", task, variant: id, ...(baseline && { answer: baseline.answer, sourceIds: baseline.sources.map(({ id }) => id) }) }, request.signal);
        if (!request.signal.aborted) setResults((previous) => ({ ...previous, [id]: result }));
        return result;
      } catch (error) {
        if (!request.signal.aborted) setResults((previous) => ({ ...previous, [id]: error instanceof Error ? error.message : "Run failed." }));
      }
    }
    await Promise.allSettled([variant("A"), variant("B"), (async () => {
      const baseline = await variant("C");
      if (baseline && !request.signal.aborted) await variant("D", baseline);
      else if (!request.signal.aborted) setResults((previous) => ({ ...previous, D: "The structured baseline failed, so there was no answer to revise." }));
    })()]);
    if (!request.signal.aborted) setRunning(false);
  }

  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ mode: live ? "live" : "demo", timestamp: new Date().toISOString(), task: evaluatedTask.current, results }, null, 2)], { type: "application/json" }));
    const link = window.document.createElement("a"); link.href = url; link.download = "expert-mode-comparison.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <Modal title="Prototype comparison" close={close} wide>
    <div className="dialog-head"><div><span className="testing-label"><FlaskConical size={13} /> Prototype testing</span><h2>Compare answer workflows</h2><p>One question, one source set, four approaches, and the same role rubric.</p></div><button className="icon-button" aria-label="Close comparison" onClick={close}><X size={18} /></button></div>
    <div className="dialog-content comparison-content">
      <label htmlFor="compare-question">Question</label><textarea id="compare-question" className="paste-text" rows={2} maxLength={4000} value={prompt} onChange={(event) => setPrompt(event.target.value)} disabled={running} />
      <div className="comparison-actions"><select aria-label="Comparison lens" value={mode} disabled={running} onChange={(event) => setMode(event.target.value as Expert)}>{featuredExamples.map(({ mode }) => <option key={mode} value={mode}>{personas[mode].label}</option>)}</select><span>{selectedSource.filename}</span><button type="button" className="primary-button" onClick={() => void run()} disabled={running || !prompt.trim()}>{running ? <LoaderCircle size={14} className="spin" /> : <ArrowRight size={14} />}{running ? "Running…" : "Run comparison"}</button></div>
      <div className="comparison-meta" aria-live="polite"><span className="status-pill"><i />{live ? "Live run" : "Scripted demo"}</span><span>{Object.keys(results).length ? `1 question · ${resultCount}/4 responses · ${failures} incomplete or failed` : "Runs measure latency and tokens when available."}</span>{Object.keys(results).length > 0 && !running && <button type="button" className="text-button" onClick={save}><Download size={14} />Export JSON</button>}</div>
      <div className="comparison-grid">{variants.map((id) => {
        const result = results[id];
        return <article className="comparison-card" key={id}><div className="comparison-card-title"><span>{id}</span><h3>{labels[id]}</h3></div>
          {!result ? <p>{running ? "Waiting for result…" : id === "D" ? "One evidence-led revision pass after checks." : id === "C" ? "Role-specific workflow and evidence instructions." : id === "B" ? "A short role instruction on the baseline." : "A general-purpose baseline for the prototype."}</p> : typeof result === "string" ? <p className="error-text">{result}</p> : <>
            <div className="comparison-measure"><span>{result.elapsedMs} ms</span><span>{result.stage.every(({ usage }) => usage) ? `${result.stage.reduce((sum, { usage }) => sum + (usage?.input ?? 0) + (usage?.output ?? 0), 0).toLocaleString()} tokens` : "Tokens N/A"}</span>{result.changedClaims.length > 0 && <span>{result.changedClaims.length} corrected</span>}</div>
            <details><summary>Read answer</summary><Markdown value={result.answer.markdown} sources={result.sources} /></details>
            <details><summary>{result.evaluation.status === "complete" ? "Review findings" : "Review incomplete"}</summary>{result.evaluation.checks.map((check) => <div key={check.id} className="comparison-claim"><Verdict check={check} /><p>{check.claim}</p>{check.excerpt && <blockquote>{check.excerpt}</blockquote>}</div>)}{result.evaluation.rubric.map((item) => <p key={item.criterion}>{item.criterion} · {item.score}/2</p>)}{result.evaluation.limitations.map((limit, index) => <p key={index}>{limit}</p>)}</details>
          </>}
        </article>;
      })}</div>
      <p className="privacy-text">{live ? "Rubric judgments are supplementary model reviews. Baselines are prototype workflows." : "Scripted answers and checks illustrate the workflow. This view does not measure model quality."}</p>
    </div>
  </Modal>;
}
