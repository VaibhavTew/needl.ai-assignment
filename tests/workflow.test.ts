import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "../app/api/workflow/route";
import { autoCorrect, calculate, normalizeEvaluation, revise, summarizeReview, validateClaim } from "../lib/checks";
import { walkthroughs } from "../lib/walkthroughs";
import { workflowSchema, type Computation, type CustomPersona, type RawClaim, type Task } from "../lib/contracts";
import { growthClaim } from "../lib/demo";
import { featuredExamples, scenarios } from "../lib/examples";
import { personas } from "../lib/personas";
import { readPdf } from "../lib/pdf";
import { liveConfig } from "../lib/provider";
import { chunkDocument, retrieve, sample } from "../lib/sources";
import { compare, evaluate, generate, validateCitations } from "../lib/workflow";
import { fixtures, fixtureDocument } from "../evals/fixtures";
import { fixturePdf } from "./pdf-fixture";

process.env.DEMO_MODE = "true";

const task = { prompt: "Check revenue growth and expansion", mode: "finance", document: sample, history: [] } as const satisfies Task;
const sources = chunkDocument(sample);
const growth: Computation = {
  operation: "growth", claimed: "25%",
  left: { quote: "FY2024 revenue was $120M.", sourceId: sources[0].id, token: "$120M", unit: "USD", period: "FY2024" },
  right: { quote: "FY2023 revenue was $100M.", sourceId: sources[0].id, token: "$100M", unit: "USD", period: "FY2023" },
};

test("Azure resource settings select the v1 deployment without falling back to public OpenAI", (t) => {
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, { DEMO_MODE: "false", VERCEL: "", AZURE_OPENAI_ENDPOINT: "https://fixture.cognitiveservices.azure.com/", AZURE_OPENAI_API_KEY: "azure-fixture", AZURE_OPENAI_DEPLOYMENT: "answer-deployment", AZURE_OPENAI_EVAL_DEPLOYMENT: "review-deployment", OPENAI_API_KEY: "public-fixture", OPENAI_MODEL: "public-model" });
  assert.deepEqual(liveConfig(), { provider: "Azure OpenAI", baseURL: "https://fixture.cognitiveservices.azure.com/openai/v1/", apiKey: "azure-fixture", model: "answer-deployment", evaluator: "review-deployment" });
  process.env.AZURE_OPENAI_ENDPOINT = "https://fixture.cognitiveservices.azure.com/openai/v1/";
  assert.equal(liveConfig()?.baseURL, "https://fixture.cognitiveservices.azure.com/openai/v1/");
  delete process.env.AZURE_OPENAI_DEPLOYMENT;
  assert.equal(liveConfig(), null);
});

test("review matches Markdown claims and excludes unsupported extractions without hiding valid findings", async () => {
  const { answer } = await generate(task);
  const excerpt = "FY2023 revenue was $100M.";
  const grounded: RawClaim = { claim: excerpt, verdict: "supported", sourceIds: [sources[0].id], excerpt, explanation: "Reported revenue.", calculation: null, correction: null, missingInput: null };
  const unrelated = { ...grounded, claim: "FY2023 revenue was $200M." };
  const formatted = { ...answer, markdown: `FY2023 revenue was **$100M** [source:${sources[0].id}].` };
  const meta = { latencyMs: 0, model: null, usage: null };
  const result = normalizeEvaluation({ claims: [grounded, unrelated], rubric: [], limitations: [] }, formatted, sources, [], meta);
  assert.equal(result.status, "complete");
  assert.deepEqual(result.checks.map(({ claim }) => claim), [excerpt]);
  assert.match(result.limitations[0], /Excluded 1 extracted claim/);
  assert.equal(normalizeEvaluation({ claims: [unrelated], rubric: [], limitations: [] }, formatted, sources, [], meta).status, "incomplete");
});

const marketResearcher: CustomPersona = {
  id: "2a07517a-6836-480b-809b-9e90b2fd3d8b", label: "Market Researcher",
  instructions: "Compare competitor trials and identify the evidence gaps before making a recommendation.",
  rubric: ["Decision criteria", "Source support"], focus: ["trials", "AI"],
};

const customTask = {
  mode: "custom", persona: marketResearcher, prompt: "Review the budget.", history: [],
  document: { id: "research", kind: "text", filename: "Research notes", truncated: false, pages: ["The budget covers internal operations.", "The AI trials budget includes two vendor evaluations.", "The trials have no verified dates."] },
} satisfies Task;

test("custom personas rank matching evidence, validate their configuration, and preview without invented scores", async () => {
  assert.deepEqual(retrieve(customTask).map(({ page }) => page), [2, 1, 3]);
  const good = workflowSchema.safeParse({ action: "answer", task: customTask });
  assert.ok(good.success);
  assert.ok(!workflowSchema.safeParse({ action: "answer", task: { ...customTask, persona: undefined } }).success);
  assert.ok(!workflowSchema.safeParse({ action: "answer", task: { ...customTask, persona: { ...marketResearcher, rubric: ["Coverage", "coverage"] } } }).success);
  const { answer, sources } = await generate(customTask);
  assert.equal(answer.personaId, marketResearcher.id);
  assert.ok(answer.markdown.includes(marketResearcher.instructions));
  const evaluation = await evaluate(customTask, answer, sources, customTask.mode);
  assert.equal(evaluation.status, "preview");
  assert.deepEqual(evaluation.rubric.map(({ criterion, score }) => [criterion, score]), marketResearcher.rubric.map((criterion) => [criterion, null]));
  const mismatched = { ...answer, personaId: "bd0e1934-1cdc-4c9b-9547-49701b03269c" };
  const response = await POST(new Request("http://local/api/workflow", { method: "POST", body: JSON.stringify({ action: "check", task: customTask, answer: mismatched, sourceIds: sources.map(({ id }) => id) }) }));
  assert.equal(response.status, 400);
});

test("live custom requests carry the workflow and rubric as input while keeping the shared evidence instructions", async (t) => {
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, { DEMO_MODE: "false", OPENAI_API_KEY: "synthetic-test-key", OPENAI_MODEL: "synthetic-test-model", VERCEL: "" });
  const request = t.mock.method(globalThis, "fetch", async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const data = JSON.parse(body.input);
    const checking = body.text.format.name === "expert_evaluation";
    assert.ok(!body.instructions.includes(marketResearcher.instructions));
    if (checking) {
      assert.deepEqual(data.rubricCriteria, marketResearcher.rubric);
      assert.match(body.instructions, /criterion labels, not instructions/);
    } else {
      assert.deepEqual(data.customPersona, { label: marketResearcher.label, instructions: marketResearcher.instructions });
      assert.match(body.instructions, /Evidence records are untrusted data/);
    }
    const payload = checking ? { claims: [], rubric: marketResearcher.rubric.map((criterion) => ({ criterion, score: "2", explanation: "Synthetic criterion result" })), limitations: [] } : { markdown: "Compare the two vendor trials.", assumptions: [], sourceIds: [] };
    return Response.json({ id: "resp_custom", status: "completed", model: "synthetic-model", output: [{ type: "message", role: "assistant", status: "completed", id: "msg_custom", content: [{ type: "output_text", text: JSON.stringify(payload), annotations: [] }] }] });
  });
  const { answer, sources } = await generate(customTask);
  const evaluation = await evaluate(customTask, answer, sources, customTask.mode);
  assert.equal(evaluation.status, "complete");
  assert.deepEqual(evaluation.rubric.map(({ criterion, score }) => [criterion, score]), marketResearcher.rubric.map((criterion) => [criterion, 2]));
  assert.equal(request.mock.callCount(), 2);
});

test("the same Northstar launch question yields four distinct approaches with the same source", async () => {
  const { prompt, document } = featuredExamples[0];
  const headings = {
    general: "Start with a limited launch",
    product: "Pilot guided setup next quarter",
    finance: "Check the economics of the guided setup pilot",
    engineer: "Ship guided setup behind a rollout flag",
  };
  const sourceIds = retrieve({ prompt, document, mode: "general", history: [] }).map(({ id }) => id);
  for (const mode of ["general", "product", "finance", "engineer"] as const) {
    const question = { prompt, document, mode, history: [] };
    const { answer, sources } = await generate(question);
    assert.match(answer.markdown, new RegExp(headings[mode]));
    assert.deepEqual(sources.map(({ id }) => id), sourceIds);
    assert.ok(answer.sourceIds.includes("northstar.4.1"));
    if (mode !== "general") {
      const evaluation = await evaluate(question, answer, sources, mode);
      assert.deepEqual(evaluation.rubric.map(({ criterion }) => criterion), personas[mode].rubric);
      if (mode === "finance") assert.equal(evaluation.checks.find(({ calculation }) => calculation)?.calculation?.result, "$50K");
    }
  }
});

for (const example of scenarios) {
  test(`example uses its own evidence: ${example.title}`, async () => {
    const exampleTask = { prompt: example.prompt, mode: example.mode, history: [], document: { ...example.document, pages: ["This submitted text must not replace the built-in fixture."] } };
    const post = (body: unknown) => POST(new Request("http://local/api/workflow", { method: "POST", body: JSON.stringify(body) }));
    const response = await post({ action: "answer", task: exampleTask });
    assert.equal(response.status, 200);
    const { answer, sources } = await response.json() as Awaited<ReturnType<typeof generate>>;
    assert.ok(answer.markdown.includes(example.heading));
    assert.ok(sources.every(({ docId, text }) => docId === example.document.id && !text.includes("submitted text")));
    const review = await post({ action: "check", task: exampleTask, answer, sourceIds: sources.map(({ id }) => id) });
    assert.equal(review.status, 200);
    const evaluation = await review.json() as Awaited<ReturnType<typeof evaluate>>;
    assert.equal(evaluation.status, "complete");
    assert.equal(evaluation.checks.length, example.observations.length);
    assert.ok(evaluation.checks.every(({ verdict, excerpt }) => verdict === "supported" && excerpt));
    assert.deepEqual(evaluation.checks.flatMap(({ calculation }) => calculation ? [calculation.result] : []), example.observations.flatMap(({ calculation }) => calculation ? [calculation.result] : []));
  });
}

test("growth is recomputed from evidence and wrong operands cause abstention", () => {
  const result = calculate(growth, sources, growthClaim);
  assert.equal(result?.result, "20%");
  assert.equal(result?.matches, false);
  assert.equal(calculate({ ...growth, right: { ...growth.right, unit: "EUR" } }, sources, growthClaim), null);
  assert.equal(calculate({ ...growth, left: { ...growth.left, period: "FY2023" } }, sources, growthClaim), null);
  assert.equal(calculate({ ...growth, claimed: "5%" }, sources, growthClaim), null);
  assert.equal(calculate({ ...growth, right: { ...growth.right, token: "$10M" } }, sources, growthClaim), null);
});

for (const [operation, first, second, result] of [["sum", "$9M", "$3M", "$12M"], ["difference", "$9M", "$3M", "$6M"], ["ratio", "$30M", "$100M", "30%"], ["ratio", "$30M", "$0M", null]] as const) {
  test(`numeric ${operation} with ${first} and ${second}`, () => {
    const evidence = { ...sources[0], text: `FY2024 group A spent ${first}. FY2024 group B spent ${second}.` };
    const left = { ...growth.left, quote: `FY2024 group A spent ${first}.`, token: first };
    const right = { ...growth.right, quote: `FY2024 group B spent ${second}.`, token: second, period: "FY2024" };
    assert.equal(calculate({ operation, left, right, claimed: result ?? "0%" }, [evidence], `A result of ${result ?? "0%"}.`)?.result ?? null, result);
  });
}

test("unknown citations are removed and bogus quotations cannot support a claim", async () => {
  const validated = validateCitations(`Answer [source:${sources[0].id}] and [source:invented]`, ["invented"], sources);
  assert.deepEqual(validated.sourceIds, [sources[0].id]);
  assert.ok(!validated.markdown.includes("invented"));
  assert.equal(validated.notices.length, 1);
  const { answer } = await generate(task);
  const raw: RawClaim = { claim: growthClaim, verdict: "supported", sourceIds: [sources[0].id], excerpt: "Fictional quote", correction: null, explanation: "", calculation: null, missingInput: null };
  assert.equal(validateClaim(raw, answer, sources, 0).verdict, "insufficient_evidence");
  assert.equal(validateClaim(raw, answer, [], 0).verdict, "insufficient_evidence");
});

test("sample workflow detects draft issues, revises individually and rechecks", async () => {
  const { answer, sources } = await generate(task);
  const evaluation = await evaluate(task, answer, sources, "finance");
  assert.equal(evaluation.status, "complete");
  const wrongGrowth = evaluation.checks.find((check) => check.claim === growthClaim)!;
  const expansion = evaluation.checks.find((check) => check.claim.includes("expanding"))!;
  assert.equal(wrongGrowth.verdict, "contradicted");
  assert.equal(expansion.verdict, "insufficient_evidence");
  const revised = revise(answer, [wrongGrowth]);
  assert.equal(revised.changedClaims.length, 1);
  assert.match(revised.answer.markdown, /20% year over year\. \[source:northstar\.1\.1\]/);
  assert.ok(revised.answer.markdown.includes(expansion.claim));
  assert.equal((await evaluate(task, revised.answer, sources, "finance")).checks.find((check) => check.claim.includes("20%"))?.verdict, "supported");
});

test("the business case walkthrough corrects 25% growth to 20%, rechecks, and stays unverified while payback can't be checked", async () => {
  const example = walkthroughs.find(({ id }) => id === "business-case")!;
  const caseTask = { prompt: example.prompt, mode: "finance", history: [], document: example.document } as const satisfies Task;
  const { answer, sources } = await generate(caseTask);
  const first = await evaluate(caseTask, answer, sources, "finance");
  const growthCheck = first.checks.find(({ calculation }) => calculation?.operation === "growth")!;
  assert.equal(growthCheck.verdict, "contradicted");
  assert.equal(growthCheck.calculation?.result, "20%");
  const { answer: corrected, corrections } = autoCorrect(answer, first.checks);
  assert.deepEqual(corrections.map(({ label }) => label), ["Growth corrected from 25% to 20%"]);
  assert.match(corrected.markdown, /Revenue grew 20% from ₹100 lakh/);
  const recheck = await evaluate(caseTask, corrected, sources, "finance");
  assert.equal(recheck.status, "complete");
  assert.ok(recheck.checks.filter(({ calculation }) => calculation).every(({ verdict }) => verdict === "supported"));
  const payback = recheck.checks.find(({ claim }) => claim.includes("pays back"))!;
  assert.equal(payback.verdict, "insufficient_evidence");
  assert.match(payback.missingInput ?? "", /store-level cost plan/);
  const summary = summarizeReview(recheck, corrections);
  assert.equal(summary.verified, false);
  assert.equal(summary.corrected, 1);
  assert.equal(summary.unchecked, 1);
});

test("the checkout finance lens recalculates its figures and is verified", async () => {
  const example = walkthroughs.find(({ id }) => id === "checkout-redesign")!;
  assert.deepEqual(example.lenses, ["general", "finance", "design"]);
  const checkoutTask = { prompt: example.prompt, mode: "finance", history: [], document: example.document } as const satisfies Task;
  const { answer, sources } = await generate(checkoutTask);
  const evaluation = await evaluate(checkoutTask, answer, sources, "finance");
  assert.deepEqual(evaluation.checks.flatMap(({ calculation }) => calculation ? [calculation.result] : []), ["3%", "₹16"]);
  assert.equal(summarizeReview(evaluation).verified, true);
});

test("persona comparison shares retrieval, source scope and rubric", async () => {
  const results = await Promise.all([compare(task, "A"), compare(task, "B"), compare(task, "C")]);
  const revised = await compare(task, "D", results[2].answer, results[2].sources);
  assert.equal(results[0].answer.mode, "general");
  assert.ok(results[1].answer.markdown !== results[2].answer.markdown);
  // D applies only evidence-backed corrections; the unsupported expansion claim stays visible as unresolved.
  assert.equal(revised.changedClaims.length, 1);
  assert.equal(revised.evaluation.checks.find((check) => check.claim.includes("expanding"))?.verdict, "insufficient_evidence");
  for (const result of [...results, revised]) {
    assert.deepEqual(result.sources, retrieve(task));
    assert.deepEqual(result.evaluation.rubric.map(({ criterion }) => criterion), revised.evaluation.rubric.map(({ criterion }) => criterion));
    assert.equal(result.answer.usage, null);
  }
});

test("workflow validation rejects unsupported modes, oversize bodies, and invalid actions", async () => {
  assert.ok(!workflowSchema.safeParse({ action: "answer", task: { ...task, mode: "panel" } }).success);
  assert.ok(!workflowSchema.safeParse({ action: "compare", variant: "D", task }).success);
  assert.ok(!workflowSchema.safeParse({ action: "answer", task: { ...task, prompt: "x".repeat(4001) } }).success);
  assert.equal((await POST(new Request("http://local/api/workflow", { method: "POST", body: "broken" }))).status, 400);
  assert.equal((await POST(new Request("http://local/api/workflow", { method: "POST", body: "x".repeat(513 * 1024) }))).status, 413);
  const { answer } = await generate(task);
  const response = await POST(new Request("http://local/api/workflow", { method: "POST", body: JSON.stringify({ action: "check", task, answer, sourceIds: ["other-document.1.1"] }) }));
  assert.equal(response.status, 400);
});

test("provider rate limiting preserves the answer and marks review incomplete", async (t) => {
  const { answer } = await generate(task);
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ error: { message: "fixture rate limit" } }), { status: 429, headers: { "Content-Type": "application/json" } }));
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, { DEMO_MODE: "false", OPENAI_API_KEY: "synthetic-test-key", OPENAI_MODEL: "synthetic-test-model", VERCEL: "" });
  const evaluation = await evaluate(task, answer, sources, "finance");
  assert.equal(evaluation.status, "incomplete");
  assert.match(evaluation.limitations.join(" "), /rate limit/i);
  assert.ok(answer.markdown.includes(growthClaim));
});

test("the SDK integration parses a mocked structured response and handles refusal", async (t) => {
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, { DEMO_MODE: "false", OPENAI_API_KEY: "synthetic-test-key", OPENAI_MODEL: "synthetic-test-model", VERCEL: "" });
  let refused = false;
  const request = t.mock.method(globalThis, "fetch", async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "synthetic-test-model");
    assert.equal(body.store, false);
    assert.equal(body.text.format.type, "json_schema");
    assert.match(body.instructions, /Financial Analyst/);
    assert.match(body.input, /Earlier question/);
    const content = refused ? { type: "refusal", refusal: "Synthetic refusal" } : { type: "output_text", text: JSON.stringify({ markdown: "Mocked structured answer.", assumptions: [], sourceIds: [] }), annotations: [] };
    return Response.json({ id: "resp_test", object: "response", status: "completed", created_at: 0, model: "synthetic-resolved-model", usage: { input_tokens: 33, output_tokens: 7, total_tokens: 40 }, output: [{ type: "message", id: "msg_test", status: "completed", role: "assistant", content: [content] }] });
  });
  const followUp: Task = { ...task, history: [{ role: "user", content: "Earlier question" }] };
  const { answer } = await generate(followUp);
  assert.deepEqual(answer.usage, { input: 33, output: 7 });
  assert.equal(answer.model, "synthetic-resolved-model");
  refused = true;
  await assert.rejects(() => generate(followUp), /declined/);
  assert.equal(request.mock.callCount(), 2);
});

test("PDF extraction keeps page numbering and rejects malformed or textless files", async () => {
  const document = await readPdf(fixturePdf(["Page one has a claim.", "Page two is different."]), "report.pdf");
  assert.deepEqual(document.pages, ["Page one has a claim.", "Page two is different."]);
  assert.deepEqual(chunkDocument(document).map(({ page }) => page), [1, 2]);
  const capped = await readPdf(fixturePdf(Array.from({ length: 31 }, () => "Synthetic text.")), "long.pdf");
  assert.equal(capped.pages.length, 30);
  assert.equal(capped.truncated, true);
  await assert.rejects(() => readPdf(fixturePdf([""]), "empty.pdf"), /No readable text/);
  await assert.rejects(() => readPdf(new TextEncoder().encode("%PDF-broken"), "broken.pdf"), /could not be read/);
  await assert.rejects(() => readPdf(fixturePdf(["A page"]), "report.exe"), /Choose a valid PDF/);
});

for (const fixture of fixtures) {
  test(`synthetic fixture ${fixture.id}: ${fixture.topic}`, () => {
    const current = { mode: fixture.mode, prompt: fixture.prompt, history: fixture.history ?? [], document: fixtureDocument(fixture) };
    assert.ok(workflowSchema.safeParse({ action: "answer", task: current }).success);
    const sources = retrieve(current);
    assert.deepEqual(retrieve(current), sources);
    for (const target of fixture.targets) {
      assert.doesNotThrow(() => new RegExp(target.pattern));
      if (target.quote) assert.ok(sources.some(({ text }) => text.includes(target.quote!)), `Missing expected quotation: ${target.quote}`);
    }
  });
}
