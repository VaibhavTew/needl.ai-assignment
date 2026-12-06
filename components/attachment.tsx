"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, FileText, LoaderCircle, Paperclip, X } from "lucide-react";
import type { Document } from "@/lib/contracts";
import { Modal } from "./ui";

export function Attachment({ close, add, sample, live }: { close: () => void; add: (document: Document) => void; sample: Document; live: boolean }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const dismiss = () => { upload.current?.abort(); close(); };
  async function handlePdf(file: File | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) { setError("Choose a PDF file or paste text below."); return; }
    if (file.size > 4 * 1024 * 1024) { setError("PDFs have a 4 MB limit. Paste the relevant text below."); return; }
    const controller = new AbortController();
    upload.current = controller;
    setError(""); setLoading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/document", { method: "POST", body: form, signal: controller.signal });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The PDF could not be read. Paste its text instead.");
      if (!controller.signal.aborted) add(body);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "The PDF could not be read.");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }
  return <Modal title="Add a source" close={dismiss}>
    <div className="dialog-head"><div><h2>Add a source</h2><p>Attach material for this chat’s answers and checks.</p></div><button className="icon-button" aria-label="Close source dialog" onClick={dismiss}><X size={18} /></button></div>
    <div className="dialog-content">
      <button className="attachment-option" onClick={() => add(sample)} disabled={loading}><span className="tile-icon blue"><FileText size={17} /></span><span><strong>{sample.filename}</strong><small>Fictional sample · {sample.pages.length} pages</small></span><ArrowUpRight size={16} /></button>
      <button className="attachment-option" onClick={() => input.current?.click()} disabled={loading}><span className="tile-icon"><Paperclip size={17} /></span><span><strong>{loading ? "Reading PDF…" : "Upload a PDF"}</strong><small>4 MB · first 30 pages · 30,000 characters</small></span>{loading && <LoaderCircle size={16} className="spin" />}</button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(event) => { void handlePdf(event.target.files?.[0]); event.target.value = ""; }} />
      <label className="paste-label" htmlFor="source-text">Or paste text <span>{value.length.toLocaleString()} / 30,000</span></label>
      <textarea id="source-text" className="paste-text" placeholder="Paste the material you want to use…" value={value} onChange={(event) => setValue(event.target.value)} maxLength={30000} rows={5} />
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="privacy-text">{live ? "Relevant passages are sent to the configured model provider for analysis. Please omit confidential material." : "Offline demo. PDF text is extracted by this app and kept in your browser session."}</p>
      <div className="dialog-actions"><button className="secondary-button" onClick={dismiss}>Cancel</button><button className="primary-button" disabled={!value.trim() || loading} onClick={() => add({ id: crypto.randomUUID(), filename: "Pasted text", kind: "text", pages: [value.trim()], truncated: false })}>Attach text</button></div>
    </div>
  </Modal>;
}
