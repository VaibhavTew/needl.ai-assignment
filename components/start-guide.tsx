import { ArrowRight, CircleCheck, Columns2, Layers3, Paperclip, ShieldCheck } from "lucide-react";
import { walkthroughs, type Walkthrough } from "@/lib/walkthroughs";
import { personas } from "@/lib/personas";
import { lensIcons, Mark } from "./ui";

const steps = [
  { icon: Layers3, title: "Choose your lenses", detail: "Pick one lens or compare answers from several." },
  { icon: Paperclip, title: "Add evidence", detail: "Attach a report or paste website notes." },
  { icon: ShieldCheck, title: "Check the answer", detail: "See what supports it and how well it fits the task." },
];

export function ExpertIntro() {
  return <section className="chat-welcome" aria-labelledby="welcome-title">
    <div className="welcome-mark" aria-hidden="true"><Mark size={25} /></div>
    <h1 id="welcome-title">Expert Mode</h1>
    <p className="welcome-lead">Ask an expert and see how the answer holds up.</p>
    <ol className="onboarding-steps" aria-label="How Expert Mode works">
      {steps.map(({ icon: Icon, title, detail }) => <li key={title}>
        <Icon size={17} />
        <div><strong>{title}</strong><p>{detail}</p></div>
      </li>)}
    </ol>
  </section>;
}

export function StarterExamples({ select }: { select: (example: Walkthrough) => void }) {
  return <section className="starter-examples" aria-labelledby="starter-title">
    <div className="starter-heading">
      <div><h2 id="starter-title">Try an example</h2><p>Each comes with a fictional source, ready to use.</p></div>
    </div>
    <div className="starter-grid">
      {walkthroughs.map((example, index) => {
        const Icon = example.generalAnswer ? Columns2 : lensIcons[example.mode];
        return <button className="starter-card" key={example.id} data-tour={index === 0 ? "starter-example" : undefined} onClick={() => select(example)}>
          <span className="starter-role"><Icon size={15} />{example.generalAnswer ? "General Chat + " : ""}{personas[example.mode].label}</span>
          <strong>{example.title}</strong>
          <span className="starter-description">{example.description}</span>
          <span className="starter-action">Use example <ArrowRight size={14} /></span>
        </button>;
      })}
    </div>
  </section>;
}

export function ExampleReady({ label, multiple, browse }: { label: string; multiple: boolean; browse: () => void }) {
  return <section className="example-ready" aria-labelledby="ready-title">
    <span className="tile-icon"><CircleCheck size={18} /></span>
    <div>
      <h1 id="ready-title">Example ready to send</h1>
      <p>{multiple ? "Send the question to compare answers from your selected lenses using the attached fictional material." : `${label} will use the attached fictional material to answer your question.`}</p>
    </div>
    <button className="example-link" onClick={browse}>Switch example <ArrowRight size={14} /></button>
  </section>;
}
