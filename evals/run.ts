import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { basename } from "node:path";
import { variants, type Comparison, type Variant } from "../lib/contracts";
import { personas } from "../lib/personas";
import { liveConfig } from "../lib/provider";
import { generationPrompt, evaluationPrompt, promptVersion } from "../lib/prompts/v4";
import { retrieve } from "../lib/sources";
import { compare } from "../lib/workflow";
import { datasetVersion, fixtureDocument, fixtures, type Target } from "./fixtures";

type Row = { fixture: string; variant: Variant; timestamp: string; result?: Comparison; error?: string; metrics?: ReturnType<typeof grade> };
const csv = (value: unknown) => `"${String(value ?? "N/A").replaceAll('"', '""')}"`;
const reviewerCell = (value: string) => csv(/^[\s\uFEFF]*[=+\-@]/.test(value) ? `'${value}` : value);
const ratio = (numerator: number, denominator: number) => denominator ? numerator / denominator : null;
const interruptedLatencyMs = 45_000;

function medianLatency(results: Comparison[]) {
  if (!results.length) return null;
  const latencies = results.map(({ elapsedMs }) => elapsedMs).sort((first, second) => first - second);
  const middle = Math.floor(latencies.length / 2);
  return latencies.length % 2 ? latencies[middle] : (latencies[middle - 1] + latencies[middle]) / 2;
}

function grade(result: Comparison, targets: Target[]) {
  // Adjudicate only targets covered by the synthetic reference set. Anything else is unlabelled.
  const used = new Set<string>();
  let correct = 0, supported = 0, falseSupport = 0, citationCorrect = 0, citationTotal = 0, arithmeticCorrect = 0, arithmeticTotal = 0;
  for (const target of targets) {
    const needle = new RegExp(target.pattern, "i");
    const check = result.evaluation.checks.find((item) => !used.has(item.id) && needle.test(item.claim));
    if (!check) continue;
    used.add(check.id);
    if (check.verdict === target.verdict) correct++;
    if (check.verdict === "supported") { supported++; if (target.verdict !== "supported") falseSupport++; }
    if (target.quote) {
      citationTotal++;
      if (check.excerpt?.toLowerCase().includes(target.quote.toLowerCase()) && check.sourceIds.some((id) => result.sources.find((source) => source.id === id)?.text.includes(check.excerpt!))) citationCorrect++;
    }
    if (target.calculation) { arithmeticTotal++; if (check.calculation?.result === target.calculation) arithmeticCorrect++; }
  }
  return { targets: targets.length, matched: used.size, correct, supported, falseSupport, citationCorrect, citationTotal, arithmeticCorrect, arithmeticTotal, unlabelled: result.evaluation.checks.length - used.size };
}

async function main() {
  const config = liveConfig();
  if (!config) throw new Error("Live evaluation requires a configured Azure OpenAI deployment or OpenAI model with demo mode disabled. See .env.example.");
  const started = new Date().toISOString();
  const identity = {
    kind: "live", synthetic: true, datasetVersion, promptVersion,
    fixtureHash: createHash("sha256").update(JSON.stringify(fixtures)).digest("hex"),
    promptHash: createHash("sha256").update(JSON.stringify((["product", "finance", "engineer"] as const).flatMap((lens) => [
      generationPrompt(lens, "A"), generationPrompt(lens, "B"), generationPrompt(lens, "C"), evaluationPrompt(lens),
    ]))).digest("hex"),
    provider: config.provider, requestedModel: config.model, requestedEvaluator: config.evaluator,
  };
  const [option, retryFrom, ...extra] = process.argv.slice(2);
  if (option !== undefined && (option !== "--retry-from" || !retryFrom || extra.length)) {
    throw new Error("Usage: npm run eval:live -- [--retry-from <previous-live-run.json>]");
  }
  const previous: { manifest: Record<string, unknown>; rows: Row[] } | undefined = retryFrom
    ? JSON.parse(await readFile(retryFrom, "utf8"))
    : undefined;
  const resultsByFixture = new Map<string, Row[]>();
  if (previous) {
    if (Object.entries(identity).some(([key, value]) => previous.manifest?.[key] !== value)) {
      throw new Error("The previous live run must use the same fixtures, prompts, provider, and deployments.");
    }
    for (const fixture of fixtures) {
      const rows = previous.rows.filter((row) => row.fixture === fixture.id);
      if (rows.length !== variants.length || variants.some((variant) => rows.filter((row) => row.variant === variant).length !== 1)) {
        throw new Error(`Previous results for ${fixture.id} must include every workflow once.`);
      }
      resultsByFixture.set(fixture.id, rows);
    }
  }
  const cases = fixtures.filter(({ id }) => !previous || resultsByFixture.get(id)?.some(({ error, result }) =>
    error || !result || result.evaluation.status === "incomplete" || result.elapsedMs > interruptedLatencyMs,
  ));
  if (!cases.length) {
    console.log("The previous live run has no failed, incomplete, or interrupted cases to retry.");
    return;
  }
  async function runFixture(fixture: typeof fixtures[number]) {
    const rows: Row[] = [];
    const task = { prompt: fixture.prompt, mode: fixture.mode, history: fixture.history ?? [], document: fixtureDocument(fixture) };
    const sources = retrieve(task);
    let baseline: Comparison | undefined;
    for (const variant of variants) {
      const timestamp = new Date().toISOString();
      try {
        if (variant === "D" && !baseline) throw new Error("Structured baseline failed before D could run.");
        const result = await compare(task, variant, variant === "D" ? baseline?.answer : undefined, sources);
        if (variant === "C") baseline = result;
        rows.push({ fixture: fixture.id, variant, timestamp, result, metrics: result.evaluation.status === "complete" ? grade(result, fixture.targets) : undefined, error: result.evaluation.status === "incomplete" ? result.evaluation.limitations[0] : undefined });
      } catch (error) {
        rows.push({ fixture: fixture.id, variant, timestamp, error: error instanceof Error ? error.message : "Run failed" });
      }
      process.stdout.write(`${fixture.id} ${variant} ${rows.at(-1)?.error ? "incomplete" : "complete"}\n`);
    }
    return rows;
  }
  console.log(`Running ${cases.length} fictional cases through four workflows on ${config.provider}.`);
  // Run each fixture in workflow order and cap parallel provider requests.
  for (let start = 0; start < cases.length; start += 3) {
    const batch = await Promise.all(cases.slice(start, start + 3).map(async (fixture) => [fixture.id, await runFixture(fixture)] as const));
    for (const [id, rows] of batch) resultsByFixture.set(id, rows);
  }
  const rows = fixtures.flatMap(({ id }) => resultsByFixture.get(id) ?? []);
  const summary = variants.map((variant) => {
    const entries = rows.filter((row) => row.variant === variant);
    const sum = (key: keyof NonNullable<Row["metrics"]>) => entries.reduce((total, row) => total + (row.metrics?.[key] ?? 0), 0);
    const delivered = entries.flatMap(({ result }) => result ? [result] : []);
    const tokenStages = delivered.flatMap(({ stage }) => stage.filter(({ usage }) => usage));
    return {
      variant, fixtureCount: entries.length, incompleteOrFailed: entries.filter(({ error }) => error).length,
      claimClassificationAccuracy: ratio(sum("correct"), sum("matched")), claimCoverage: ratio(sum("matched"), sum("targets")),
      supportedClaimPrecision: ratio(sum("supported") - sum("falseSupport"), sum("supported")), falseSupport: sum("falseSupport"),
      citationCorrectness: ratio(sum("citationCorrect"), sum("citationTotal")), arithmeticAccuracy: ratio(sum("arithmeticCorrect"), sum("arithmeticTotal")),
      matchedClaims: sum("matched"), eligibleTargets: sum("targets"), predictedSupported: sum("supported"), citationTrials: sum("citationTotal"), arithmeticTrials: sum("arithmeticTotal"), unlabelledClaims: sum("unlabelled"),
      personaRelevance: null, taskCompletion: null, meanLatencyMs: ratio(delivered.reduce((total, result) => total + result.elapsedMs, 0), delivered.length),
      medianLatencyMs: medianLatency(delivered),
      inputTokens: tokenStages.length ? tokenStages.reduce((total, item) => total + item.usage!.input, 0) : null,
      outputTokens: tokenStages.length ? tokenStages.reduce((total, item) => total + item.usage!.output, 0) : null,
      stagesWithUsage: tokenStages.length, totalStages: delivered.reduce((total, result) => total + result.stage.length, 0),
    };
  });
  const manifest = {
    ...identity, started, finished: new Date().toISOString(),
    ...(retryFrom && { retry: { from: basename(retryFrom), fixtureIds: cases.map(({ id }) => id), interruptedLatencyMs } }),
  };
  await mkdir("eval-results", { recursive: true });
  const output = `eval-results/live-${started.replaceAll(":", "-")}`;
  const fields = ["fixture", "variant", "timestamp", "generation_model", "evaluation_model", "elapsed_ms", "stage_usage", "status", "error", "matched_claims", "correct_verdicts", "false_support"];
  const records = rows.map(({ fixture, variant, timestamp, result, error, metrics }) => [fixture, variant, timestamp, result?.answer.model, result?.evaluation.model, result?.elapsedMs, result && JSON.stringify(result.stage), error ? "incomplete" : "complete", error, metrics?.matched, metrics?.correct, metrics?.falseSupport].map(csv).join(","));
  const blind = fixtures.flatMap((fixture) => {
    const pair = rows.filter((row) => row.fixture === fixture.id && (row.variant === "B" || row.variant === "D"));
    if (pair.length !== 2 || pair.some(({ result }) => !result)) return [];
    const ordered = randomInt(2) ? pair.toReversed() : pair;
    return ordered.map(({ variant, result }) => ({ id: randomUUID(), variant, fixture, markdown: result!.answer.markdown }));
  });
  const blindHeader = "response_id,case_id,intended_role,prior_chat,question,source_material,answer,role_fit_0_to_2,task_completion_0_to_2,notes";
  const blindRows = blind.map(({ id, fixture, markdown }) => {
    const history = (fixture.history ?? []).map(({ role, content }) => `${role}: ${content}`).join("\n\n");
    return [id, fixture.id, personas[fixture.mode].label, history, fixture.prompt, (fixture.pages ?? []).join("\n\n"), markdown, "", "", ""].map(reviewerCell).join(",");
  });
  const exports = [writeFile(`${output}.json`, JSON.stringify({ manifest, summary, rows }, null, 2)), writeFile(`${output}.csv`, [fields.join(","), ...records].join("\n"))];
  if (blind.length) exports.push(
    writeFile(`${output}-blind-review.csv`, [blindHeader, ...blindRows].join("\n")),
    writeFile(`${output}-blind-key.json`, JSON.stringify(blind.map(({ id, variant, fixture }) => ({ id, variant, fixture: fixture.id })), null, 2)),
  );
  await Promise.all(exports);
  console.table(summary);
  console.log(`Saved ${output}.json and ${output}.csv`);
  if (rows.every(({ result }) => !result)) process.exitCode = 1;
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Live evaluation failed."); process.exitCode = 1; });
