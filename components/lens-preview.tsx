"use client";

import { ArrowRight, X } from "lucide-react";
import { useState } from "react";
import { normalizeEvaluation } from "@/lib/checks";
import type { Answer, Task } from "@/lib/contracts";
import { demoAnswer, demoEvaluation } from "@/lib/demo";
import { featuredExamples, type Example } from "@/lib/examples";
import { modes, personas, type Mode } from "@/lib/personas";
import { retrieve } from "@/lib/sources";
import { lensIcons, Markdown, Modal } from "./ui";

const example = featuredExamples[0];
const sampleTask: Task = { prompt: example.prompt, mode: "general", history: [], document: example.document };
const sources = retrieve(sampleTask);

export function LensPreview({ close, select }: { close: () => void; select: (example: Example) => void }) {
  const [mode, setMode] = useState<Mode>("general");
  const task = { ...sampleTask, mode };
  const result = demoAnswer(task, sources, "C");
  const answer: Answer = { ...result, id: "lens-preview", mode, latencyMs: 0, usage: null, model: null, revised: false, notices: [] };
  const review = mode === "general" ? null : normalizeEvaluation(demoEvaluation(answer, sources, mode), answer, sources, personas[mode].rubric, { latencyMs: 0, usage: null, model: null });
  const calculation = review?.checks.find((check) => check.calculation)?.calculation;

  return <Modal title="Compare lenses" close={close} wide>
    <div className="dialog-head">
      <div><h2>Compare lenses</h2><p>Switch roles to see what changes for the same question and the same source.</p></div>
      <button className="icon-button" aria-label="Close comparison" onClick={close}><X size={18} /></button>
    </div>
    <div className="dialog-content lens-preview">
      <div className="preview-question"><p>{example.prompt}</p><small>{example.document.filename} · Scripted example</small></div>
      <div className="preview-roles" aria-label="Compare four roles">
        {modes.map((choice) => {
          const Icon = lensIcons[choice];
          return <button type="button" key={choice} aria-pressed={choice === mode} onClick={() => setMode(choice)}><Icon size={14} />{personas[choice].label}</button>;
        })}
      </div>
      <div className="preview-grid" aria-live="polite">
        <div className="preview-answer"><Markdown value={result.markdown} sources={sources} /></div>
        <section className="preview-rubric" aria-label="Review focus">
          <h3>What gets checked</h3>
          {review ? <ul>{review.rubric.map(({ criterion }) => <li key={criterion}>{criterion}</li>)}</ul> : <p>General answers skip the automatic role review in this prototype.</p>}
          {calculation && <div className="formula">{calculation.formula} <strong>= {calculation.result}</strong></div>}
        </section>
      </div>
      <div className="preview-footer">
        <details><summary>Read the pilot source</summary><p>{example.document.pages[3]}</p></details>
        <button className="primary-button" onClick={() => select({ ...example, mode: mode === "general" ? "product" : mode })}>Try {mode === "general" ? "Product Manager" : personas[mode].label} in chat <ArrowRight size={14} /></button>
      </div>
    </div>
  </Modal>;
}
