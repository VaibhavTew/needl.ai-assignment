"use client";

import { ArrowRight, MousePointer2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export const tourStorageKey = "expert-mode-tour-v2";

const role = { target: "lens-picker", title: "Choose a role", detail: "Pick General Chat, Financial Analyst, UI/UX Designer, or create your own persona. Select multiple lenses to compare answers to one question." };
const source = { target: "attach-source", title: "Give the answer a source", detail: "Use + to add a PDF, paste notes, or attach a sample. Expert Mode matches each claim to a passage and recalculates figures." };
const example = { target: "starter-example", title: "Try it with a sample", detail: "The business case shows a wrong growth figure caught and corrected. The checkout example compares General Chat, Financial Analyst and UI/UX Designer." };
const checks = { target: "answer-checks", title: "Inspect the answer", detail: "Open the review to see what passed, what was corrected, what couldn’t be checked, and the role’s rubric." };

type Position = { left: number; top: number; anchor?: { left: number; top: number; width: number; height: number } };

export function GuidedTour({ examplesVisible, checksVisible, close }: { examplesVisible: boolean; checksVisible: boolean; close: () => void }) {
  const steps = [role, source, ...(examplesVisible ? [example] : []), ...(checksVisible ? [checks] : [])];
  const [index, setIndex] = useState(0);
  const step = steps[Math.min(index, steps.length - 1)];
  const lastStep = index >= steps.length - 1;
  const card = useRef<HTMLElement>(null);
  const [position, setPosition] = useState<Position>();

  useEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    const tourCard = card.current;
    if (!tourCard) return;
    if (target) {
      const bounds = target.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) target.scrollIntoView({ block: "nearest" });
    }
    function place() {
      const bounds = target?.getBoundingClientRect();
      const width = tourCard!.offsetWidth;
      const height = tourCard!.offsetHeight;
      const gutter = 12;
      const visible = bounds && bounds.width > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
      const left = Math.max(gutter, Math.min(visible ? bounds.left : window.innerWidth - width - gutter, window.innerWidth - width - gutter));
      const above = visible && bounds.top > height + 24;
      const preferredTop = visible ? above ? bounds.top - height - 14 : bounds.bottom + 14 : window.innerHeight - height - gutter;
      const top = Math.max(gutter, Math.min(preferredTop, window.innerHeight - height - gutter));
      const anchor = visible ? { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height } : undefined;
      setPosition({ left, top, anchor });
    }
    const frame = requestAnimationFrame(place);
    const observer = new ResizeObserver(place);
    observer.observe(tourCard);
    if (target) observer.observe(target);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [step.target]);

  useEffect(() => {
    function escape(event: KeyboardEvent) { if (event.key === "Escape") close(); }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close]);

  return <>
    {position?.anchor && <div className="tour-anchor" style={position.anchor} aria-hidden="true"><MousePointer2 className="tour-cursor" size={23} fill="currentColor" /></div>}
    <section ref={card} className="tour-card" aria-label="Guided tour" style={position ? { left: position.left, top: position.top } : { visibility: "hidden" }}>
      <div className="tour-header"><span>Quick tour <span aria-hidden="true">·</span> {Math.min(index + 1, steps.length)} of {steps.length}</span><button className="icon-button" aria-label="Close tour" onClick={close}><X size={16} /></button></div>
      <div aria-live="polite"><h2>{step.title}</h2><p>{step.detail}</p></div>
      <div className="tour-actions">
        <button className="text-button" onClick={close}>Skip tour</button>
        <div>{index > 0 && <button className="secondary-button" onClick={() => setIndex((current) => current - 1)}>Back</button>}
          <button className="primary-button" onClick={() => lastStep ? close() : setIndex((current) => current + 1)}>{lastStep ? "Done" : "Next"} <ArrowRight size={14} /></button>
        </div>
      </div>
    </section>
  </>;
}
