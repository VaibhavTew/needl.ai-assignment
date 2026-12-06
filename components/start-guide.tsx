import { ArrowRight, CircleCheck, Columns2, Layers3, Paperclip, ShieldCheck } from "lucide-react";
import { walkthroughs, type Walkthrough } from "@/lib/walkthroughs";
import { personas } from "@/lib/personas";
import { lensIcons, Mark } from "./ui";

const steps = [
  { icon: Layers3, title: "Choose a persona", detail: "Financial Analyst, UI/UX Designer or your own. Each brings its own rubric." },
  { icon: Paperclip, title: "Ask with your sources", detail: "Attach a report or paste notes so claims can be matched to evidence." },
  { icon: ShieldCheck, title: "Get a checked answer", detail: "Figures recalculated, errors corrected, and anything unchecked flagged." },
];

export function exampleRole(example: Walkthrough) {
  return example.lenses.length > 1 ? `Compare ${example.lenses.length} lenses` : personas[example.mode].label;
}

export function ExpertIntro() {
  return <section className="chat-welcome" aria-labelledby="welcome-title">
    <div className="welcome-mark" aria-hidden="true"><Mark size={25} /></div>
    <h1 id="welcome-title">Expert Mode</h1>
    <p className="welcome-lead">Professional answers that are checked before you act on them.</p>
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
        const Icon = example.lenses.length > 1 ? Columns2 : lensIcons[example.mode];
        return <button className="starter-card" key={example.id} data-tour={index === 0 ? "starter-example" : undefined} onClick={() => select(example)}>
          <span className="starter-role"><Icon size={15} />{exampleRole(example)}</span>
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
