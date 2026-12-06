import { WorkflowError } from "./provider";

export async function readLimited(request: Request, limit: number) {
  const size = Number(request.headers.get("content-length"));
  if (size > limit) throw new WorkflowError("The request exceeds the size limit.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new WorkflowError("The request body is missing.", 400);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel();
        throw new WorkflowError("The request exceeds the size limit.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return body;
}

export function failure(error: unknown) {
  if (error instanceof WorkflowError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return Response.json({ error: "The request could not be read." }, { status: 400 });
  return Response.json({ error: "The request could not be completed. You can retry." }, { status: 500 });
}
