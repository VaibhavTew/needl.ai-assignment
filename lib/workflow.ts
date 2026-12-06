import { randomUUID } from "node:crypto";
import { answerSchema, generatedSchema, rawEvaluationSchema, type Answer, type Comparison, type Evaluation, type Source, type Task, type Variant } from "./contracts";
import { autoCorrect, normalizeEvaluation } from "./checks";
import { demoAnswer, demoEvaluation } from "./demo";
import { personas, type Expert } from "./personas";
import { liveEnabled, structured, WorkflowError } from "./provider";
import { generationPrompt, evaluationPrompt } from "./prompts/v4";
import { retrieve } from "./sources";

export function validateCitations(markdown: string, sourceIds: string[], sources: Source[]) {
  const valid = new Set(sources.map(({ id }) => id));
  let removed = 0;
  const inline = new Set<string>();
  const text = markdown.replace(/\[source:([^\]\r\n]+)\]/g, (_, rawId: string) => {
    const id = rawId.trim();
    if (valid.has(id)) { inline.add(id); return `[source:${id}]`; }
    removed += 1;
    return "";
  });
  const actual = [...new Set([...sourceIds.filter((id) => valid.has(id)), ...inline])];
  const notices = removed || sourceIds.some((id) => !valid.has(id)) ? ["One or more unknown source references were removed."] : [];
  return { markdown: text.trim(), sourceIds: actual, notices };
}

export async function generate(task: Task, sources = retrieve(task), variant: Exclude<Variant, "D"> = "C") {
  const start = performance.now();
  const customPersona = task.mode === "custom" ? { label: task.persona.label, instructions: task.persona.instructions } : undefined;
  const result = liveEnabled()
    ? await structured(generatedSchema, "expert_answer", generationPrompt(task.mode, variant), { question: task.prompt, conversation: task.history, evidence: sources, customPersona })
    : { data: demoAnswer(task, sources, variant), usage: null, model: null };
  const citation = validateCitations(result.data.markdown, result.data.sourceIds, sources);
  const answer = answerSchema.safeParse({
    ...result.data, ...citation, id: randomUUID(), mode: variant === "A" ? "general" : task.mode, revised: false,
    personaId: task.mode === "custom" ? task.persona.id : undefined,
    model: result.model, usage: result.usage, latencyMs: Math.round(performance.now() - start),
  });
  if (!answer.success) throw new WorkflowError("The generated answer did not pass validation. You can retry.");
  return { answer: answer.data, sources };
}

export async function evaluate(task: Task, answer: Answer, sources: Source[], mode: Expert | "custom"): Promise<Evaluation> {
  const start = performance.now();
  try {
    const persona = mode === "custom" ? (task.mode === "custom" ? task.persona : undefined) : personas[mode];
    if (!persona) throw new WorkflowError("The original persona is required for review.", 400);
    if (!liveEnabled()) {
      if (mode === "custom") return {
        answerId: answer.id, status: "preview", checks: [], rubric: persona.rubric.map((criterion) => ({ criterion, score: null, explanation: "Available when live analysis is configured." })),
        limitations: [], model: null, usage: null, latencyMs: Math.round(performance.now() - start),
      };
      return normalizeEvaluation(demoEvaluation(answer, sources, mode), answer, sources, persona.rubric, { model: null, usage: null, latencyMs: Math.round(performance.now() - start) });
    }
    const result = await structured(rawEvaluationSchema, "expert_evaluation", evaluationPrompt(mode), { question: task.prompt, conversation: task.history, answer: answer.markdown, evidence: sources, rubricCriteria: mode === "custom" ? persona.rubric : undefined }, true);
    return normalizeEvaluation(result.data, answer, sources, persona.rubric, { model: result.model, usage: result.usage, latencyMs: Math.round(performance.now() - start) });
  } catch (error) {
    return { answerId: answer.id, status: "incomplete", checks: [], rubric: [], limitations: [error instanceof WorkflowError ? error.message : "Review could not be completed. You can try again."], latencyMs: Math.round(performance.now() - start), usage: null, model: null };
  }
}

export async function compare(task: Task & { mode: Expert }, variant: Variant, original?: Answer, suppliedSources?: Source[]): Promise<Comparison> {
  const start = performance.now();
  const sources = suppliedSources ?? retrieve(task);
  const initial = original ?? (await generate(task, sources, variant === "D" ? "C" : variant)).answer;
  const evaluation = await evaluate(task, initial, sources, task.mode);
  const stage = [{ model: initial.model, usage: initial.usage, latencyMs: initial.latencyMs }, { model: evaluation.model, usage: evaluation.usage, latencyMs: evaluation.latencyMs }];
  // D is Expert Mode as shipped in the chat: the same single targeted revision pass, then one recheck.
  const revised = variant === "D" ? autoCorrect(initial, evaluation.checks) : { answer: initial, changedClaims: [] };
  const final = revised.changedClaims.length ? await evaluate(task, revised.answer, sources, task.mode) : evaluation;
  if (final !== evaluation) stage.push({ model: final.model, usage: final.usage, latencyMs: final.latencyMs });
  return { ...revised, variant, sources, evaluation: final, stage, elapsedMs: Math.round(performance.now() - start + (original ? original.latencyMs : 0)) };
}
