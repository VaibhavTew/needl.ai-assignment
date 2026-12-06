"use client";

import { Aperture, ChartNoAxesCombined, CodeXml, Layers3, LayoutTemplate, MessageCircle, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Source } from "@/lib/contracts";
import type { Mode } from "@/lib/personas";

export const lensIcons: Record<Mode, LucideIcon> = { general: MessageCircle, product: Layers3, finance: ChartNoAxesCombined, engineer: CodeXml, design: LayoutTemplate };

export function Mark({ size = 20 }: { size?: number }) { return <Aperture size={size} strokeWidth={1.75} aria-hidden="true" />; }

export function Modal({ title, children, close, wide }: { title: string; children: ReactNode; close: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { dialog?.close(); }; }, []);
  return <dialog ref={ref} className={`dialog ${wide ? "dialog-wide" : ""}`} aria-label={title} onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    {children}
  </dialog>;
}

export function Markdown({ value, sources = [], openSource }: { value: string; sources?: Source[]; openSource?: (id: string) => void }) {
  const inline = value.replace(/\[source:([\w.-]+)\]/g, (_, id: string) => sources.some((source) => source.id === id) ? `[Source](#evidence-${id})` : "");
  return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{
    a: ({ href, children }) => {
      const id = href?.startsWith("#evidence-") ? href.slice(10) : undefined;
      const source = sources.find((item) => item.id === id);
      return source && openSource ? <button type="button" className="citation" title={`${source.filename}, page ${source.page}`} onClick={() => openSource(source.id)}>p. {source.page}</button> : <span>{source ? `(p. ${source.page})` : children}</span>;
    },
    img: ({ alt }) => <span>{alt}</span>,
  }}>{inline}</ReactMarkdown></div>;
}

export async function api<T>(payload: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/workflow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The request could not be completed. Try again.");
  return data;
}
