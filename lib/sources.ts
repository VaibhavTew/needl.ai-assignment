import type { Document, Source, Task } from "./contracts";

export const sample: Document = {
  id: "northstar", filename: "Northstar board briefing", kind: "sample", truncated: false,
  pages: [
    "Northstar Software · Fictional board briefing\n\nFY2023 revenue was $100M. FY2024 revenue was $120M. The FY2024 EBITDA margin was 18%. All figures are in USD. The board has not published a FY2025 outlook.",
    "Operating update\n\nThe team is prioritizing domestic onboarding improvements. The biggest reported friction is account setup for small business customers. The briefing does not report an international expansion plan, a launch date, or overseas operating results.",
    "Draft board update · statements to verify\n\nDraft claim: revenue grew 25% year over year. Draft claim: Northstar is expanding internationally. These are draft statements for review, not reported results or approved plans.",
    "Guided setup pilot · fictional launch decision\n\nIn the Q1 pilot, 64% of small business accounts completed guided setup within 24 hours, compared with 52% on the standard flow. The pilot covered 200 accounts and did not measure paid conversion.\n\nFirst-year incremental gross contribution is projected at $60K. First-year support costs are estimated at $10K. First-year build costs are estimated at $40K. The projection depends on conversion improvements that the Q1 pilot did not measure. All figures are in USD.",
  ],
};

export function chunkDocument(document: Document): Source[] {
  return document.pages.flatMap((page, pageIndex) => {
    const chunks: Source[] = [];
    let remaining = page.trim();
    while (remaining) {
      const boundary = remaining.length > 1700 ? remaining.lastIndexOf(" ", 1700) : remaining.length;
      const end = boundary > 900 || remaining.length <= 1700 ? boundary : 1700;
      const chunkId = chunks.length + 1;
      chunks.push({ id: `${document.id}.${pageIndex + 1}.${chunkId}`, docId: document.id, filename: document.filename, page: pageIndex + 1, chunkId, text: remaining.slice(0, end).trim() });
      remaining = remaining.slice(end).trimStart();
    }
    return chunks;
  });
}

const stopWords = new Set(["about", "using", "should", "would", "their", "which", "what", "does", "with", "from", "this", "that", "have", "could", "next", "based"]);
function words(text: string, minimumLength = 3) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length >= minimumLength && !stopWords.has(word)));
}

export function retrieve(task: Task): Source[] {
  if (!task.document) return [];
  const cues = words(`${task.prompt} ${task.history.filter((entry) => entry.role === "user").slice(-2).map((entry) => entry.content).join(" ")}`);
  const focus = task.mode === "custom" ? [...words(task.persona.focus.join(" "), 2)] : [];
  return chunkDocument(task.document).map((source, index) => {
    const terms = words(source.text);
    const focusTerms = focus.length ? words(source.text, 2) : terms;
    return { source, index, rank: [...cues].filter((term) => terms.has(term)).length, focusRank: focus.filter((term) => focusTerms.has(term)).length };
  }).sort((a, b) => b.rank - a.rank || b.focusRank - a.focusRank || a.index - b.index).slice(0, 6).map(({ source }) => source);
}
