import type { Answer, AppliedCorrection, Calculation, Check, Computation, Evaluation, RawClaim, RawEvaluation, Source } from "./contracts";

const amountPattern = /^(\$|€|£|₹)?(-?\d+(?:,\d{3})*(?:\.\d+)?)(%|[KMB])?$/i;

export function claimText(markdown: string) {
  return markdown
    .replace(/(\*\*|__)([^\n]+?)\1/g, "$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\[source:[\w.-]+\]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?;])/g, "$1")
    .trim();
}

function operand(value: Computation["left"], sources: Source[]) {
  const source = sources.find(({ id }) => id === value.sourceId);
  const match = amountPattern.exec(value.token);
  if (!match || !value.quote || !source?.text.includes(value.quote) || !value.unit.trim() || !value.period.trim()) return null;
  // Keep the period and numeric token in the same evidence sentence when present.
  const escaped = value.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const boundary = new RegExp(`(?:^|[^\\p{L}\\p{N}.,$€£₹%-])${escaped}(?![\\p{L}\\p{N}%]|[.,]\\d)`, "u");
  const sentences = value.quote.split(/(?<=[.!?])\s+|\n/);
  if (!sentences.some((sentence) => sentence.toLowerCase().includes(value.period.toLowerCase()) && boundary.test(sentence))) return null;
  const quantity = Number(match[2].replaceAll(",", ""));
  return { quantity, unit: `${value.unit.trim().toLowerCase()}|${match[1] ?? ""}|${match[3]?.toUpperCase() ?? ""}`, period: value.period.trim().toLowerCase() };
}

export function calculate(input: Computation, sources: Source[], claim: string): Calculation | null {
  const left = operand(input.left, sources);
  const right = operand(input.right, sources);
  const resultMatch = amountPattern.exec(input.claimed);
  const escapedClaimed = input.claimed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const claimedInText = new RegExp(`(?:^|[^\\p{L}\\p{N}.,$€£₹%-])${escapedClaimed}(?![\\p{L}\\p{N}%]|[.,]\\d)`, "u");
  if (!left || !right || left.unit !== right.unit || !resultMatch || !claimedInText.test(claim)) return null;
  const percent = resultMatch[3] === "%";
  let expected: number;
  let formula: string;
  const a = input.left.token;
  const b = input.right.token;
  switch (input.operation) {
    case "growth":
      if (right.quantity <= 0 || left.period === right.period || !percent || resultMatch[1]) return null;
      expected = (left.quantity - right.quantity) / right.quantity * 100;
      formula = `((${a} − ${b}) ÷ ${b}) × 100`;
      break;
    case "ratio":
      if (right.quantity === 0 || left.period !== right.period || resultMatch[1] || (resultMatch[3] && !percent)) return null;
      expected = left.quantity / right.quantity * (percent ? 100 : 1);
      formula = `${a} ÷ ${b}${percent ? " × 100" : ""}`;
      break;
    case "sum":
    case "difference": {
      const suffix = input.left.token.match(amountPattern);
      if (suffix?.[1] !== resultMatch[1] || suffix?.[3]?.toUpperCase() !== resultMatch[3]?.toUpperCase()) return null;
      expected = input.operation === "sum" ? left.quantity + right.quantity : left.quantity - right.quantity;
      formula = `${a} ${input.operation === "sum" ? "+" : "−"} ${b}`;
      break;
    }
  }
  if (!Number.isFinite(expected)) return null;
  const claimed = Number(resultMatch[2].replaceAll(",", ""));
  const decimalPlaces = resultMatch[2].split(".")[1]?.length ?? 0;
  const tolerance = 0.5 * 10 ** -decimalPlaces;
  const result = `${resultMatch[1] ?? ""}${Number(expected.toFixed(8))}${resultMatch[3] ?? ""}`;
  return { operation: input.operation, formula, stated: input.claimed, result, expected, claimed, matches: Math.abs(expected - claimed) < tolerance };
}

export function validateClaim(raw: RawClaim, answer: Answer, sources: Source[], index: number): Check {
  const check = checkClaim(raw, answer, sources, index);
  // Only a claim that could not be checked asks the user for more input.
  const missingInput = check.verdict === "insufficient_evidence" ? raw.missingInput?.trim() || null : null;
  return { ...check, missingInput };
}

function checkClaim(raw: RawClaim, answer: Answer, sources: Source[], index: number): Check {
  const check = { ...raw, id: `claim-${index + 1}`, calculation: null as Calculation | null };
  const known = raw.sourceIds.every((id) => sources.some((source) => source.id === id));
  const excerptMatches = Boolean(raw.excerpt && sources.some((source) => raw.sourceIds.includes(source.id) && source.text.includes(raw.excerpt!)));
  const factual = raw.verdict !== "not_applicable";
  const evidenceVerdict = raw.verdict === "supported" || raw.verdict === "contradicted";
  if (factual && (!sources.length || !known || (raw.excerpt && !excerptMatches) || (evidenceVerdict && !excerptMatches))) {
    return { ...check, verdict: "insufficient_evidence", sourceIds: [], excerpt: null, correction: null,
      explanation: !sources.length ? "No source material was available for this factual claim." : "The cited passage could not be validated against the retrieved material." };
  }
  check.sourceIds = raw.excerpt ? raw.sourceIds.filter((id) => sources.some((source) => source.id === id && source.text.includes(raw.excerpt!))) : [];
  if (raw.calculation && factual) {
    const calculation = calculate(raw.calculation, sources, raw.claim);
    if (!calculation || !excerptMatches) return { ...check, verdict: "insufficient_evidence", explanation: "The operands, periods, units, or quoted evidence could not be validated.", correction: null };
    check.calculation = calculation;
    check.verdict = calculation.matches ? "supported" : "contradicted";
    check.sourceIds = [...new Set([...raw.sourceIds, raw.calculation.left.sourceId, raw.calculation.right.sourceId])];
    check.explanation = calculation.matches ? "The reported operands reproduce the stated result." : `The reported operands yield ${calculation.result}.`;
    const anchor = answer.markdown.includes(raw.claim) ? raw.claim : raw.correction?.original;
    if (!calculation.matches && anchor && anchor.split(raw.calculation.claimed).length === 2) {
      check.correction = { original: anchor, replacement: anchor.replace(raw.calculation.claimed, calculation.result) };
    }
  }
  if (!check.correction || !["contradicted", "insufficient_evidence"].includes(check.verdict)) return { ...check, correction: null };
  const { original, replacement } = check.correction;
  const replacementVerified = check.verdict === "insufficient_evidence"
    ? replacement === "The supplied material does not establish this claim."
    : Boolean(check.calculation || check.excerpt?.includes(replacement));
  if (!original.trim() || !replacement.trim() || original === replacement || !claimText(original).includes(claimText(raw.claim)) || answer.markdown.split(original).length !== 2 || !replacementVerified) {
    check.correction = null;
  }
  return check;
}

export function normalizeEvaluation(raw: RawEvaluation, answer: Answer, sources: Source[], criteria: readonly string[], meta: Pick<Evaluation, "latencyMs" | "model" | "usage">): Evaluation {
  const rubric = criteria.flatMap((criterion) => {
    const item = raw.rubric.find((result) => result.criterion === criterion);
    return item ? [{ ...item, score: Number(item.score) }] : [];
  });
  const missingRubric = rubric.length !== criteria.length;
  const answerText = claimText(answer.markdown);
  const claims = raw.claims.filter(({ claim }) => {
    const candidate = claimText(claim);
    return candidate && answerText.includes(candidate);
  });
  const ungroundedClaims = claims.length !== raw.claims.length;
  return {
    ...meta, answerId: answer.id, status: missingRubric || (ungroundedClaims && !claims.length) ? "incomplete" : "complete", rubric,
    checks: claims.slice(0, 12).map((claim, index) => validateClaim(claim, answer, sources, index)),
    limitations: [...(missingRubric ? ["Some rubric criteria were missing from the evaluator output."] : []), ...(ungroundedClaims ? [`Excluded ${raw.claims.length - claims.length} extracted claim(s) that could not be matched to the answer.`] : []), ...(!sources.length ? ["Role fit can be reviewed. Factual claims have no attached evidence."] : []), ...raw.limitations.slice(0, 6), ...(meta.model ? ["Model judgments may share errors with the answer generator."] : [])],
  };
}

export function revise(answer: Answer, checks: Check[]) {
  let markdown = answer.markdown;
  const changedClaims: string[] = [];
  for (const check of checks) {
    const correction = check.correction;
    if (!correction || markdown.split(correction.original).length !== 2) continue;
    const start = markdown.indexOf(correction.original);
    const end = start + correction.original.length;
    const trailing = markdown.slice(end);
    const citations = check.sourceIds.map((id) => ` [source:${id}]`).join("");
    markdown = markdown.slice(0, start) + correction.replacement + citations + trailing.replace(/^(?:[ \t]*\[source:[\w.-]+\])+/, "");
    changedClaims.push(check.id);
  }
  const sourceIds = changedClaims.length ? [...new Set([...markdown.matchAll(/\[source:([\w.-]+)\]/g)].map((match) => match[1]))] : answer.sourceIds;
  return { answer: { ...answer, markdown, sourceIds, revised: answer.revised || changedClaims.length > 0 }, changedClaims };
}

const operationLabels: Record<Calculation["operation"], string> = { growth: "Growth", ratio: "Ratio", sum: "Total", difference: "Difference" };

export function correctionLabel(check: Check) {
  return check.calculation ? `${operationLabels[check.calculation.operation]} corrected from ${check.calculation.stated} to ${check.calculation.result}` : "Corrected to match the cited source";
}

/**
 * The single targeted revision pass: applies only corrections for claims that failed against the evidence
 * (a recalculated figure or a verbatim source quote). Claims that could not be checked stay unresolved and visible.
 */
export function autoCorrect(answer: Answer, checks: Check[]) {
  const failed = checks.filter((check) => check.verdict === "contradicted" && check.correction);
  const { answer: revised, changedClaims } = revise(answer, failed);
  const corrections: AppliedCorrection[] = failed.filter(({ id }) => changedClaims.includes(id)).map((check) => ({
    checkId: check.id, label: correctionLabel(check), original: claimText(check.correction!.original), replacement: claimText(check.correction!.replacement),
  }));
  return { answer: revised, changedClaims, corrections };
}

export type ReviewSummary = { passed: number; failed: number; unchecked: number; corrected: number; verified: boolean; weakCriteria: number };

/** An answer is labelled verified only when every material check passed after correction. */
export function summarizeReview(evaluation: Evaluation, corrections: AppliedCorrection[] = []): ReviewSummary {
  const factual = evaluation.checks.filter(({ verdict }) => verdict !== "not_applicable");
  const count = (verdict: Check["verdict"]) => factual.filter((check) => check.verdict === verdict).length;
  const weakCriteria = evaluation.rubric.filter(({ score }) => score === 0).length;
  const summary = { passed: count("supported"), failed: count("contradicted"), unchecked: count("insufficient_evidence"), corrected: corrections.length, weakCriteria };
  return { ...summary, verified: evaluation.status === "complete" && factual.length > 0 && !summary.failed && !summary.unchecked && !weakCriteria };
}
