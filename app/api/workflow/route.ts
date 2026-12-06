import { workflowSchema } from "@/lib/contracts";
import { compare, evaluate, generate } from "@/lib/workflow";
import { retrieve } from "@/lib/sources";
import { sampleDocument } from "@/lib/examples";
import { failure, readLimited } from "@/lib/http";
import { WorkflowError } from "@/lib/provider";

export const runtime = "nodejs";
export const maxDuration = 45;

export async function POST(request: Request) {
  try {
    const parsed = workflowSchema.safeParse(JSON.parse(new TextDecoder().decode(await readLimited(request, 512 * 1024))));
    if (!parsed.success) throw new WorkflowError("Select a valid lens and provide a question and source within the stated limits.", 400);
    const input = parsed.data;
    const submitted = input.task.document;
    const document = submitted?.kind === "sample" ? sampleDocument(submitted.id) : submitted;
    if (submitted && !document) throw new WorkflowError("This example source is unavailable. Choose another example or attach your own source.", 400);
    const task = { ...input.task, document: document ?? null };
    const sources = retrieve(task);
    if (input.action === "answer") return Response.json(await generate(task, sources));
    const matched = "sourceIds" in input ? sources.filter(({ id }) => input.sourceIds.includes(id)) : sources;
    if ("sourceIds" in input && matched.length !== new Set(input.sourceIds).size) throw new WorkflowError("The original retrieved passages are unavailable. Generate a fresh answer to use new sources.", 400);
    if (input.action === "check") {
      if (task.mode === "general" || input.answer.mode !== task.mode || (task.mode === "custom" && input.answer.personaId !== task.persona.id)) throw new WorkflowError("This answer requires its original professional lens for review.", 400);
      return Response.json(await evaluate(task, input.answer, matched, task.mode));
    }
    const comparisonTask = { ...task, mode: input.task.mode };
    if (input.variant === "D" && input.answer.mode !== comparisonTask.mode) throw new WorkflowError("The original structured answer must use the selected professional lens.", 400);
    return Response.json(await compare(comparisonTask, input.variant, "answer" in input ? input.answer : undefined, matched));
  } catch (error) { return failure(error); }
}
