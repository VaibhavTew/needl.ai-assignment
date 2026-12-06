"use client";

import { ArrowRight, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { customPersonaSchema, type CustomPersona } from "@/lib/contracts";
import { Modal } from "./ui";

const marketResearcher = {
  label: "Market Researcher",
  instructions: "Compare alternatives against the decision criteria. Separate observed evidence from assumptions, recommend a shortlist, and say what to validate next.",
  rubric: "Decision criteria\nSource support\nTrade-offs\nResearch gaps",
  focus: "customers, competitors, trials, pricing",
};

export function PersonaEditor({ persona, live, close, save, remove }: {
  persona: CustomPersona | null; live: boolean; close: () => void;
  save: (value: CustomPersona) => string | null; remove: (id: string) => string | null;
}) {
  const [fields, setFields] = useState({ label: persona?.label ?? "", instructions: persona?.instructions ?? "", rubric: persona?.rubric.join("\n") ?? "", focus: persona?.focus.join(", ") ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const title = persona ? "Edit persona" : "Create persona";

  function change(field: keyof typeof fields, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }));
    setError(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = customPersonaSchema.safeParse({
      id: persona?.id ?? crypto.randomUUID(), label: fields.label, instructions: fields.instructions,
      rubric: fields.rubric.split(/\r?\n/).map((value) => value.trim()).filter(Boolean),
      focus: fields.focus.split(",").map((value) => value.trim()).filter(Boolean),
    });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the persona fields."); return; }
    setError(save(parsed.data));
  }

  return <Modal title={title} close={close}>
    <div className="dialog-head">
      <div><h2>{title}</h2><p>Define how Expert Mode should approach an answer and what it should check.</p></div>
      <button className="icon-button" aria-label="Close persona editor" onClick={close}><X size={18} /></button>
    </div>
    {confirmDelete && persona ? <div className="dialog-content">
      <h3 className="persona-delete-title">Delete {persona.label}?</h3>
      <p className="dialog-note">This removes the persona from your picker. Earlier answers keep the checklist and instructions they used.</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => { setError(null); setConfirmDelete(false); }}>Back to editing</button><button type="button" className="primary-button" onClick={() => setError(remove(persona.id))}>Delete persona</button></div>
    </div> : <form className="dialog-content persona-form" onSubmit={submit}>
      {!persona && <button type="button" className="secondary-button persona-template" onClick={() => { setFields(marketResearcher); setError(null); }}>Use Market Researcher example <ArrowRight size={14} /></button>}
      <label htmlFor="persona-name">Persona name</label>
      <input id="persona-name" className="paste-text persona-input" value={fields.label} onChange={(event) => change("label", event.target.value)} maxLength={48} required placeholder="e.g., Market Researcher" />
      <label htmlFor="persona-workflow">Workflow instructions</label>
      <textarea id="persona-workflow" className="paste-text" rows={4} value={fields.instructions} onChange={(event) => change("instructions", event.target.value)} maxLength={2000} required placeholder="What should this persona do? What should its answer include?" />
      <label htmlFor="persona-criteria">Review criteria <span>One per line, up to six</span></label>
      <textarea id="persona-criteria" className="paste-text" rows={4} value={fields.rubric} onChange={(event) => change("rubric", event.target.value)} maxLength={500} required placeholder={"Source support\nResearch gaps"} />
      <label htmlFor="persona-focus">Evidence focus <span>Optional, comma-separated</span></label>
      <input id="persona-focus" className="paste-text persona-input" value={fields.focus} onChange={(event) => change("focus", event.target.value)} maxLength={340} placeholder="e.g., competitors, pricing, trials" />
      <p className="privacy-text">{live ? "Saved in this browser. Live answers send the workflow and relevant source excerpts to the configured model provider." : "Saved in this browser. Demo mode previews the workflow, source, and checklist. Live analysis generates and scores custom answers."}</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="dialog-actions">
        {persona && <button type="button" className="text-button delete-persona" onClick={() => { setError(null); setConfirmDelete(true); }}>Delete persona</button>}
        <button type="button" className="secondary-button" onClick={close}>Cancel</button>
        <button type="submit" className="primary-button">Save and select</button>
      </div>
    </form>}
  </Modal>;
}
