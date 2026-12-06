import { getDocumentProxy } from "unpdf";
import { randomUUID } from "node:crypto";
import type { Document } from "./contracts";
import { WorkflowError } from "./provider";

export const pdfLimit = 4 * 1024 * 1024;

export async function readPdf(bytes: Uint8Array, filename: string): Promise<Document> {
  if (!filename.toLowerCase().endsWith(".pdf") || !new TextDecoder().decode(bytes.slice(0, 5)).startsWith("%PDF-")) throw new WorkflowError("Choose a valid PDF file or paste its text.", 415);
  if (bytes.byteLength > pdfLimit) throw new WorkflowError("PDFs have a 4 MB limit. Paste the relevant text instead.", 413);
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | undefined;
  try {
    pdf = await getDocumentProxy(bytes, { stopAtErrors: true, maxImageSize: 4_000_000 });
    const pages = [];
    let remaining = 30000;
    let truncated = pdf.numPages > 30;
    for (let page = 1; page <= Math.min(pdf.numPages, 30); page++) {
      const content = await (await pdf.getPage(page)).getTextContent();
      const text = content.items.flatMap((item) => "str" in item ? [item.str + (item.hasEOL ? "\n" : " ")] : []).join("").trim();
      if (text.length > remaining) truncated = true;
      pages.push(text.slice(0, remaining));
      remaining -= pages.at(-1)!.length;
      if (!remaining) {
        truncated ||= page < pdf.numPages;
        break;
      }
    }
    if (!pages.some(Boolean)) throw new WorkflowError("No readable text was found in the first 30 pages. Paste text from an OCR copy instead.", 422);
    return { id: randomUUID(), filename: filename.slice(0, 180), kind: "pdf", pages, truncated };
  } catch (error) {
    if (error instanceof WorkflowError) throw error;
    throw new WorkflowError("This PDF could not be read. Use an unlocked text PDF or paste the relevant text.", 422);
  } finally { await pdf?.loadingTask.destroy().catch(() => {}); }
}
