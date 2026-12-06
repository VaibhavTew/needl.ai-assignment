"use client";

import { ArrowUpRight, Columns2, X } from "lucide-react";
import { walkthroughs, type Walkthrough } from "@/lib/walkthroughs";
import { exampleRole } from "./start-guide";
import { lensIcons, Modal } from "./ui";

export function ExamplesLibrary({ close, select }: { close: () => void; select: (example: Walkthrough) => void }) {
  return <Modal title="Expert Mode examples" close={close} wide>
    <div className="dialog-head">
      <div><h2>Expert Mode examples</h2><p>Pick a task to load its question, lenses, and sample document. You can edit before sending.</p></div>
      <button className="icon-button" aria-label="Close examples" onClick={close}><X size={18} /></button>
    </div>
    <div className="dialog-content example-library">
      {walkthroughs.map((example) => {
        const Icon = example.lenses.length > 1 ? Columns2 : lensIcons[example.mode];
        return <button className="example-library-item" key={example.id} onClick={() => select(example)}>
          <span className="starter-role"><Icon size={15} />{exampleRole(example)}</span><ArrowUpRight size={15} />
          <strong>{example.title}</strong><small>{example.description}</small>
        </button>;
      })}
    </div>
  </Modal>;
}
