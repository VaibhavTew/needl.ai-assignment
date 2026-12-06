import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";

type ProviderConfig = { provider: "Azure OpenAI" | "OpenAI"; apiKey: string; model: string; evaluator: string; baseURL?: string };

function azureBaseURL(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return;
    const path = url.pathname.replace(/\/+$/, "");
    if (path && path !== "/openai/v1") return;
    return `${url.origin}/openai/v1/`;
  } catch { return; }
}

export function liveConfig(): ProviderConfig | null {
  if (process.env.DEMO_MODE === "true" || (process.env.VERCEL && process.env.PRIVATE_LIVE_DEPLOYMENT !== "true")) return null;
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim();
  const azureKey = process.env.AZURE_OPENAI_API_KEY?.trim();
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT?.trim();
  if (endpoint || azureKey || deployment) {
    const baseURL = endpoint ? azureBaseURL(endpoint) : undefined;
    if (!baseURL || !azureKey || !deployment) return null;
    return { provider: "Azure OpenAI", apiKey: azureKey, model: deployment, evaluator: process.env.AZURE_OPENAI_EVAL_DEPLOYMENT?.trim() || deployment, baseURL };
  }
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_MODEL?.trim();
  if (!apiKey || !model) return null;
  return { provider: "OpenAI", apiKey, model, evaluator: process.env.OPENAI_EVAL_MODEL?.trim() || model, baseURL: process.env.OPENAI_BASE_URL?.trim() || undefined };
}

export function liveEnabled() { return Boolean(liveConfig()); }

export class WorkflowError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export async function structured<T extends z.ZodType>(schema: T, name: string, instructions: string, input: unknown, evaluation = false) {
  const config = liveConfig();
  if (!config) throw new WorkflowError("Live analysis is unavailable. Check the server configuration.", 503);
  const model = evaluation ? config.evaluator : config.model;
  const client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseURL, timeout: 12000, maxRetries: 0 });
  try {
    const response = await client.responses.parse({ model, instructions, input: JSON.stringify(input), store: false, max_output_tokens: evaluation ? 4500 : 3200, text: { format: zodTextFormat(schema, name) } });
    const usage = response.usage ? { input: response.usage.input_tokens, output: response.usage.output_tokens } : null;
    if (response.status !== "completed" || !response.output_parsed) {
      const refused = response.output.some((item) => item.type === "message" && item.content.some((content) => content.type === "refusal"));
      throw new WorkflowError(refused ? "The model declined this request." : "The model returned an incomplete structured response.");
    }
    return { data: schema.parse(response.output_parsed), usage, model: response.model };
  } catch (error) {
    if (error instanceof WorkflowError) throw error;
    if (error instanceof OpenAI.APIConnectionTimeoutError) throw new WorkflowError("The model request timed out. You can retry.", 504);
    if (error instanceof OpenAI.RateLimitError) throw new WorkflowError("The provider rate limit was reached. Wait a moment and retry.", 429);
    if (error instanceof OpenAI.AuthenticationError || error instanceof OpenAI.PermissionDeniedError || error instanceof OpenAI.NotFoundError) throw new WorkflowError("The configured provider could not authorize the request or access the model.", 503);
    throw new WorkflowError("The provider returned an unavailable or invalid response. You can retry.");
  }
}
