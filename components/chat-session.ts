import type { Answer, AppliedCorrection, Check, Document, Evaluation, Source, Task } from "@/lib/contracts";
import { composerModes, modes, personas, type AnswerMode, type Mode } from "@/lib/personas";
import { sampleDocument } from "@/lib/examples";

export type TurnResponse = {
  id: string; task: Task; answer?: Answer; original?: Answer; sources: Source[]; error?: string;
  state?: Evaluation["status"] | "checking" | "stale";
  evaluation?: Evaluation; decisions?: Record<Check["id"], "accepted" | "retained">;
  /** Corrections made by the automatic revision pass before the answer was rechecked. */
  corrections?: AppliedCorrection[];
};
export type Turn = { id: string; prompt: string; responses: TurnResponse[] };
export type LensSelection = { mode: typeof composerModes[number] } | { mode: "custom"; personaId: string };

export type Chat = { id: string; lenses: LensSelection[]; document: Document | null; turns: Turn[]; draft: string; exampleLens: Mode | null };
export type ChatSession = { activeId: string; chats: Chat[] };
export const storageKey = "expert-mode-chats-v2";
export const defaultLens: LensSelection = { mode: "finance" };

export function lensKey(lens: LensSelection) { return lens.mode === "custom" ? `custom:${lens.personaId}` : lens.mode; }
export function roleLabel(task: Task) { return task.mode === "custom" ? task.persona.label : personas[task.mode].label; }
export function freshChat(id: string): Chat { return { id, lenses: [defaultLens], document: null, turns: [], draft: "", exampleLens: null }; }
export function hasContent(chat: Chat) { return Boolean(chat.turns.length || chat.document || chat.draft.trim()); }
export function chatTitle(chat: Chat) {
  const title = (chat.turns[0]?.prompt ?? (chat.draft.trim() || chat.document?.filename || "New chat")).replace(/\s+/g, " ");
  if (title.length <= 68) return title;
  const cutoff = title.lastIndexOf(" ", 68);
  return `${title.slice(0, cutoff > 38 ? cutoff : 68)}…`;
}

export function restoreResponse(response: TurnResponse): TurnResponse {
  if (response.state === "checking") return { ...response, state: "incomplete" };
  return response.answer || response.error ? response : { ...response, error: "The response was interrupted. You can retry." };
}

export function chatHistory(turns: Turn[]): Task["history"] {
  return turns.flatMap(({ prompt, responses }) => {
    const excerpts = responses.flatMap(({ task, answer }) => {
      if (!answer) return [];
      return [responses.length === 1 ? answer.markdown : `${roleLabel(task)}\n${answer.markdown}`];
    });
    if (!excerpts.length) return [];
    const separator = "\n\n";
    const budget = 4000 - separator.length * (excerpts.length - 1);
    const limit = Math.max(1, Math.floor(budget / excerpts.length));
    const content = excerpts.map((excerpt) => excerpt.slice(0, limit)).join(separator).slice(0, 4000);
    return [{ role: "user" as const, content: prompt }, { role: "assistant" as const, content }];
  }).slice(-12);
}

type SavedChat = Omit<Chat, "lenses" | "turns"> & { lenses?: LensSelection[]; mode?: AnswerMode; personaId?: string; turns: (Turn | TurnResponse)[] };

function restoreChat({ mode, personaId, lenses, turns, ...chat }: SavedChat): Chat {
  const builtIn = composerModes.find((choice) => choice === mode);
  const previousLens: LensSelection | undefined = mode === "custom" && personaId ? { mode, personaId } : builtIn ? { mode: builtIn } : undefined;
  return { ...chat, lenses: lenses?.length ? lenses : [previousLens ?? defaultLens], exampleLens: lenses?.length || previousLens ? chat.exampleLens : null,
    document: chat.document?.kind === "sample" ? sampleDocument(chat.document.id) ?? null : chat.document,
    turns: turns.map((turn) => "responses" in turn ? { ...turn, responses: turn.responses.map(restoreResponse) }
      : { id: turn.id, prompt: turn.task.prompt, responses: [restoreResponse(turn)] }),
  };
}

export function readChatSession(): ChatSession | null {
  const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as { activeId: string; chats: SavedChat[] } | null;
  if (Array.isArray(saved?.chats) && saved.chats.some(({ id }) => id === saved.activeId)) {
    return { ...saved, chats: saved.chats.map(restoreChat) };
  }
  const legacy = JSON.parse(sessionStorage.getItem("expert-mode-session-v1") ?? "null") as (Pick<SavedChat, "document" | "turns"> & { mode: Mode }) | null;
  if (legacy && modes.includes(legacy.mode) && Array.isArray(legacy.turns)) {
    return { activeId: "initial", chats: [restoreChat({ id: "initial", draft: "", exampleLens: null, ...legacy })] };
  }
  return null;
}
