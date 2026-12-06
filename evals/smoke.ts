import { POST } from "../app/api/workflow/route";
import type { Answer, Evaluation, Source, Task } from "../lib/contracts";
import { personas, type WalkthroughMode } from "../lib/personas";
import { liveConfig } from "../lib/provider";
import { walkthroughs } from "../lib/walkthroughs";

async function request<T>(payload: unknown) {
  const response = await POST(new Request("http://localhost/api/workflow", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }));
  const data = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}. ${data.error ?? "Workflow request failed."}`);
  return data as T;
}

async function verify(task: Task & { mode: WalkthroughMode }) {
  const { label, rubric } = personas[task.mode];
  const { answer, sources } = await request<{ answer: Answer; sources: Source[] }>({ action: "answer", task });
  if (!answer.model || answer.mode !== task.mode || !answer.sourceIds.length) throw new Error(`${label} did not return a grounded live answer under the selected lens.`);
  console.log(`${label}: answer from ${answer.model}, ${answer.sourceIds.length} cited passage(s), ${answer.latencyMs} ms.`);
  const evaluation = await request<Evaluation>({ action: "check", task, answer, sourceIds: sources.map(({ id }) => id) });
  if (evaluation.status !== "complete" || !evaluation.model || !evaluation.rubric.length) throw new Error(`${label} review was ${evaluation.status}. ${evaluation.limitations[0] ?? "No live rubric was returned."}`);
  if (evaluation.rubric.map(({ criterion }) => criterion).join("|") !== rubric.join("|") || !evaluation.checks.some(({ verdict, excerpt }) => verdict === "supported" && excerpt)) {
    throw new Error(`${label} did not return the expected rubric and cited findings.`);
  }
  console.log(`${label}: ${evaluation.rubric.length} rubric checks, ${evaluation.checks.length} claim findings, ${evaluation.latencyMs} ms.`);
  for (const item of evaluation.rubric.slice(0, 2)) console.log(`  ${item.criterion} ${item.score}/2. ${item.explanation}`);
}

async function main() {
  const config = liveConfig();
  if (!config) throw new Error("Live analysis is disabled or missing a complete provider configuration. See .env.example.");
  console.log(`Running live smoke checks on ${config.provider} with fictional source documents.`);
  for (const { prompt, mode, document } of walkthroughs) await verify({ prompt, mode, document, history: [] });
  console.log("Live smoke checks passed.");
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Live smoke check failed."); process.exitCode = 1; });
