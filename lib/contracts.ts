import { z } from "zod";
import { modes } from "./personas";

export const modeSchema = z.enum(modes);
export const expertSchema = z.enum(["product", "finance", "engineer", "design"]);
const answerModeSchema = z.enum([...modes, "custom"]);
const unique = (values: string[]) => new Set(values.map((value) => value.toLowerCase())).size === values.length;
export const customPersonaSchema = z.object({
  id: z.uuid(),
  label: z.string().trim().min(2, "Enter a name with at least two characters.").max(48),
  instructions: z.string().trim().min(10, "Describe the workflow in at least ten characters.").max(2000),
  rubric: z.array(z.string().trim().min(2).max(80)).min(1, "Add at least one review criterion.").max(6, "Use up to six review criteria.").refine(unique, "Use distinct review criteria."),
  focus: z.array(z.string().trim().min(2).max(40)).max(8, "Use up to eight evidence terms.").refine(unique, "Use distinct evidence terms."),
});
export type CustomPersona = z.infer<typeof customPersonaSchema>;
export const documentSchema = z.object({
  id: z.string().regex(/^[\w-]{1,48}$/), filename: z.string().min(1).max(180),
  kind: z.enum(["sample", "text", "pdf"]), pages: z.array(z.string().max(30000)).min(1).max(30), truncated: z.boolean(),
}).refine((doc) => doc.pages.join("").length <= 30000 && doc.pages.some((page) => page.trim()), "Document requires text within the 30,000 character limit.");
export const usageSchema = z.object({ input: z.number().int().nonnegative(), output: z.number().int().nonnegative() });
export const generatedSchema = z.object({ markdown: z.string(), assumptions: z.array(z.string()), sourceIds: z.array(z.string()) });
export const answerSchema = generatedSchema.extend({
  markdown: z.string().min(1).max(18000), id: z.string().max(60), mode: answerModeSchema, personaId: z.uuid().optional(),
  latencyMs: z.number().nonnegative(), usage: usageSchema.nullable(), model: z.string().max(120).nullable(), revised: z.boolean(), notices: z.array(z.string()).max(15),
  sourceIds: z.array(z.string().max(80)).max(12), assumptions: z.array(z.string().max(1200)).max(12),
});

export const verdictSchema = z.enum(["supported", "contradicted", "insufficient_evidence", "not_applicable"]);
export const operandSchema = z.object({ sourceId: z.string(), quote: z.string(), token: z.string(), unit: z.string(), period: z.string() });
export const computationSchema = z.object({ operation: z.enum(["growth", "ratio", "sum", "difference"]), left: operandSchema, right: operandSchema, claimed: z.string() });
export const rawClaimSchema = z.object({
  claim: z.string(), verdict: verdictSchema, sourceIds: z.array(z.string()), excerpt: z.string().nullable(), explanation: z.string(),
  calculation: computationSchema.nullable(), correction: z.object({ original: z.string(), replacement: z.string() }).nullable(),
  missingInput: z.string().nullable(),
});
export const rawEvaluationSchema = z.object({
  claims: z.array(rawClaimSchema), rubric: z.array(z.object({ criterion: z.string(), score: z.enum(["0", "1", "2"]), explanation: z.string() })), limitations: z.array(z.string()),
});
export const sourceSchema = z.object({ id: z.string(), docId: z.string(), filename: z.string(), page: z.number(), chunkId: z.number(), text: z.string() });

const taskFields = z.object({
  prompt: z.string().trim().min(1).max(4000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(12),
  document: documentSchema.nullable(),
});
export const taskSchema = z.union([
  taskFields.extend({ mode: modeSchema }),
  taskFields.extend({ mode: z.literal("custom"), persona: customPersonaSchema }),
]);
const comparisonTaskSchema = taskFields.extend({ mode: expertSchema });
export const workflowSchema = z.union([
  z.object({ action: z.literal("answer"), task: taskSchema }),
  z.object({ action: z.literal("check"), task: taskSchema, answer: answerSchema, sourceIds: z.array(z.string().max(80)).max(8) }),
  z.object({ action: z.literal("compare"), task: comparisonTaskSchema, variant: z.enum(["A", "B", "C"]) }),
  z.object({ action: z.literal("compare"), task: comparisonTaskSchema, variant: z.literal("D"), answer: answerSchema, sourceIds: z.array(z.string().max(80)).max(8) }),
]);

export type Document = z.infer<typeof documentSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Task = z.infer<typeof taskSchema>;
export type Answer = z.infer<typeof answerSchema>;
export type Usage = z.infer<typeof usageSchema>;
export type RawClaim = z.infer<typeof rawClaimSchema>;
export type RawEvaluation = z.infer<typeof rawEvaluationSchema>;
export type Verdict = z.infer<typeof verdictSchema>;
export type Computation = z.infer<typeof computationSchema>;
export type Calculation = { operation: Computation["operation"]; formula: string; stated: string; result: string; matches: boolean; expected: number; claimed: number };
export type AppliedCorrection = { checkId: string; label: string; original: string; replacement: string };
export type Check = Omit<RawClaim, "calculation"> & { id: string; calculation: Calculation | null };
export type Evaluation = {
  answerId: string; status: "complete" | "incomplete" | "preview"; checks: Check[];
  rubric: { criterion: string; score: number | null; explanation: string }[]; limitations: string[];
  latencyMs: number; usage: Usage | null; model: string | null;
};
export const variants = ["A", "B", "C", "D"] as const;
export type Variant = typeof variants[number];
export type Comparison = {
  answer: Answer; sources: Source[]; evaluation: Evaluation; variant: Variant; elapsedMs: number;
  changedClaims: string[]; stage: { model: string | null; latencyMs: number; usage: Usage | null }[];
};
