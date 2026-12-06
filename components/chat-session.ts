import type { Answer, Check, Document, Evaluation, Source, Task } from "@/lib/contracts";
import { expertModes, modes, type AnswerMode, type Mode, type WalkthroughMode } from "@/lib/personas";
import { sampleDocument } from "@/lib/examples";

export type Turn = {
  id: string; task: Task; answer?: Answer; original?: Answer; sources: Source[]; error?: string;
  state?: Evaluation["status"] | "checking" | "stale";
  evaluation?: Evaluation; decisions?: Record<Check["id"], "accepted" | "retained">;
};

export type Chat = { id: string; mode: WalkthroughMode | "custom"; personaId?: string; document: Document | null; turns: Turn[]; draft: string; exampleLens: Mode | null };
export type ChatSession = { activeId: string; chats: Chat[] };
export const storageKey = "expert-mode-chats-v2";

export function freshChat(id: string): Chat { return { id, mode: "finance", document: null, turns: [], draft: "", exampleLens: null }; }
export function hasContent(chat: Chat) { return Boolean(chat.turns.length || chat.document || chat.draft.trim()); }
export function chatTitle(chat: Chat) {
  const title = (chat.turns[0]?.task.prompt ?? (chat.draft.trim() || chat.document?.filename || "New chat")).replace(/\s+/g, " ");
  if (title.length <= 68) return title;
  const cutoff = title.lastIndexOf(" ", 68);
  return `${title.slice(0, cutoff > 38 ? cutoff : 68)}…`;
}

export function restoreTurn(turn: Turn): Turn {
  if (turn.state === "checking") return { ...turn, state: "incomplete" };
  return turn.answer || turn.error ? turn : { ...turn, error: "The response was interrupted. You can retry." };
}

function restoreChat(chat: Omit<Chat, "mode"> & { mode: AnswerMode }): Chat {
  const mode = chat.mode === "custom" && chat.personaId ? "custom" : expertModes.find((choice) => choice === chat.mode);
  return { ...chat, mode: mode ?? "finance", exampleLens: mode ? chat.exampleLens : null,
    document: chat.document?.kind === "sample" ? sampleDocument(chat.document.id) ?? null : chat.document, turns: chat.turns.map(restoreTurn) };
}

export function readChatSession(): ChatSession | null {
  const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as ChatSession | null;
  if (Array.isArray(saved?.chats) && saved.chats.some(({ id }) => id === saved.activeId)) {
    return { ...saved, chats: saved.chats.map(restoreChat) };
  }
  const legacy = JSON.parse(sessionStorage.getItem("expert-mode-session-v1") ?? "null") as (Pick<Chat, "document" | "turns"> & { mode: Mode }) | null;
  if (legacy && modes.includes(legacy.mode) && Array.isArray(legacy.turns)) {
    return { activeId: "initial", chats: [restoreChat({ ...freshChat("initial"), ...legacy })] };
  }
  return null;
}
