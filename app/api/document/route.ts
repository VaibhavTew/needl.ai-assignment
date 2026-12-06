import { failure, readLimited } from "@/lib/http";
import { pdfLimit, readPdf } from "@/lib/pdf";
import { WorkflowError } from "@/lib/provider";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) throw new WorkflowError("Choose a PDF file.", 415);
    const bytes = await readLimited(request, pdfLimit + 8192);
    const form = await new Response(bytes, { headers: { "content-type": request.headers.get("content-type")! } }).formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new WorkflowError("Choose a PDF file.", 400);
    if (file.size > pdfLimit) throw new WorkflowError("PDFs have a 4 MB limit. Paste the relevant text instead.", 413);
    return Response.json(await readPdf(new Uint8Array(await file.arrayBuffer()), file.name));
  } catch (error) { return failure(error); }
}
