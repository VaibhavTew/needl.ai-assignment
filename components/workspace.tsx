"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { ArrowUp, BookOpen, Check as CheckIcon, ChevronDown, CircleHelp, Columns2, FileText, MessageSquare, PanelLeftClose, PanelLeftOpen, PanelRightOpen, Pencil, Plus, Square, SquarePen, Trash2, UserRound, X } from "lucide-react";
import type { Answer, Check, CustomPersona, Document, Evaluation, Source, Task } from "@/lib/contracts";
import { composerModes, personas } from "@/lib/personas";
import { walkthroughs, type Walkthrough } from "@/lib/walkthroughs";
import { chunkDocument } from "@/lib/sources";
import { autoCorrect, revise } from "@/lib/checks";
import { Attachment } from "./attachment";
import { ExamplesLibrary } from "./examples-library";
import { GuidedTour, tourStorageKey } from "./guided-tour";
import { PersonaEditor } from "./persona-editor";
import { personaStorageKey, readPersonas } from "./persona-library";
import { ResponseCard } from "./response-card";
import { Review } from "./review";
import { ExampleReady, ExpertIntro, StarterExamples } from "./start-guide";
import { api, lensIcons, Modal } from "./ui";
import { chatHistory, chatTitle, defaultLens, freshChat, hasContent, lensKey, readChatSession, restoreResponse, roleLabel, storageKey, type Chat, type ChatSession, type LensSelection, type Turn, type TurnResponse } from "./chat-session";

const initial: ChatSession = { activeId: "initial", chats: [freshChat("initial")] };
const compactReviewQuery = "(max-width: 990px)";

function subscribeToReviewWidth(update: () => void) {
  const query = window.matchMedia(compactReviewQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

export function Workspace({ live }: { live: boolean }) {
  const [chatSession, setChatSession] = useState<ChatSession>(initial);
  const [ready, setReady] = useState(false);
  const [menu, setMenu] = useState(false);
  const [left, setLeft] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [panel, setPanel] = useState(false);
  const [tab, setTab] = useState<"evidence" | "quality">("evidence");
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [responseId, setResponseId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"attachment" | "examples" | "persona" | "clear" | "delete" | "about" | null>(null);
  const [customPersonas, setCustomPersonas] = useState<CustomPersona[]>([]);
  const [editingPersona, setEditingPersona] = useState<CustomPersona | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [generating, setGenerating] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const compactReview = useSyncExternalStore(subscribeToReviewWidth, () => window.matchMedia(compactReviewQuery).matches, () => false);
  const messageBox = useRef<HTMLTextAreaElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const lensButton = useRef<HTMLButtonElement>(null);
  const stream = useRef<HTMLDivElement>(null);
  const reviewer = useRef<HTMLDivElement>(null);
  const reviewTrigger = useRef<HTMLElement | null>(null);
  const historyNav = useRef<HTMLElement>(null);
  const navTrigger = useRef<HTMLButtonElement>(null);
  const requests = useRef(new Map<string, { controller: AbortController; pending: Set<string> }>());
  const checks = useRef(new Map<string, { controller: AbortController; chatId: string }>());
  const chat = chatSession.chats.find(({ id }) => id === chatSession.activeId) ?? chatSession.chats[0];
  const { id: chatId, document, turns, draft, exampleLens } = chat;
  const availableLenses = chat.lenses.filter((lens) => lens.mode !== "custom" || customPersonas.some(({ id }) => id === lens.personaId));
  const lenses = availableLenses.length ? availableLenses : [defaultLens];
  const lensKeys = new Set(lenses.map(lensKey));
  const primary = lenses[0];
  const primaryLabel = primary.mode === "custom" ? customPersonas.find(({ id }) => id === primary.personaId)!.label : personas[primary.mode].label;
  const label = lenses.length > 1 ? `${lenses.length} lenses` : primaryLabel;
  const sample = (walkthroughs.find((example) => lenses.some(({ mode }) => mode === example.mode)) ?? walkthroughs[0]).document;
  const busy = generating.includes(chatId);
  const responses = turns.flatMap((turn) => turn.responses);
  const selected = responses.find(({ id }) => id === responseId) ?? responses.at(-1);
  const evidenceTurn = responseId ? selected : undefined;
  const panelSources = tab === "evidence" && !evidenceTurn?.answer ? document ? chunkDocument(document) : [] : selected?.sources ?? [];
  const latestAnswer = turns.at(-1)?.responses.find(({ answer }) => answer)?.answer?.id;
  const latestExpertResponse = responses.findLast(({ answer }) => answer && answer.mode !== "general");
  const Lens = lenses.length > 1 ? Columns2 : primary.mode === "custom" ? UserRound : lensIcons[primary.mode];
  const activeChats = chatSession.chats.filter((item) => item.turns.length || (item.id !== chatId && hasContent(item)));
  const hasReview = Boolean(document || responses.some(({ answer, sources }) => answer && (answer.mode !== "general" || sources.length)));
  const exampleReady = !turns.length && Boolean(exampleLens && draft.trim() && document);
  const browseExamples = () => setDialog("examples");

  function closeTour() {
    setTourOpen(false);
    try { localStorage.setItem(tourStorageKey, "seen"); } catch { /* The guide still closes if storage is unavailable. */ }
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = readChatSession();
        if (saved) setChatSession(saved);
      } catch { /* Browser storage is optional. */ }
      try { setCustomPersonas(readPersonas()); } catch { /* The editor reports storage errors when saving. */ }
      try { setTourOpen(localStorage.getItem(tourStorageKey) !== "seen"); } catch { setTourOpen(true); }
      setReady(true);
    });
    function syncPersonas(event: StorageEvent) {
      if (event.key !== personaStorageKey && event.key !== null) return;
      try { setCustomPersonas(readPersonas()); } catch { /* Keep the last readable library. */ }
    }
    window.addEventListener("storage", syncPersonas);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("storage", syncPersonas); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(chatSession));
      sessionStorage.removeItem("expert-mode-session-v1");
    } catch { /* Keep the in-memory session available. */ }
  }, [ready, chatSession]);
  useEffect(() => {
    if (!menu) return;
    function click(event: PointerEvent) { if (!popover.current?.contains(event.target as Node)) setMenu(false); }
    function keys(event: KeyboardEvent) { if (event.key === "Escape") { setMenu(false); lensButton.current?.focus(); } }
    window.addEventListener("pointerdown", click); window.addEventListener("keydown", keys);
    return () => { window.removeEventListener("pointerdown", click); window.removeEventListener("keydown", keys); };
  }, [menu]);
  useEffect(() => {
    const bottom = stream.current;
    if (!bottom) return;
    const parent = bottom.parentElement;
    const latest = bottom.previousElementSibling;
    if (parent && latest) parent.scrollTop = turns.length === 1
      ? 0
      : parent.scrollTop + latest.getBoundingClientRect().top - parent.getBoundingClientRect().top;
  }, [chatId, turns.length, latestAnswer]);

  useEffect(() => {
    if (left) historyNav.current?.querySelector<HTMLButtonElement>(".new-chat")?.focus();
    if (panel && compactReview) reviewer.current?.querySelector<HTMLButtonElement>(".icon-button")?.focus();
  }, [left, panel, compactReview]);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 680px)");
    function resize() { if (!query.matches) setLeft(false); }
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);

  function updateChat(id: string, update: (current: Chat) => Chat) {
    setChatSession((previous) => ({ ...previous, chats: previous.chats.map((item) => item.id === id ? update(item) : item) }));
  }

  function updateResponses(update: (response: TurnResponse) => TurnResponse) {
    updateChat(chatId, (previous) => ({ ...previous, turns: previous.turns.map((turn) => ({ ...turn, responses: turn.responses.map(update) })) }));
  }
  function updateResponse(id: string, update: (response: TurnResponse) => TurnResponse) {
    updateResponses((response) => response.id === id ? update(response) : response);
  }
  function reveal(next: "evidence" | "quality") {
    if (!panel) reviewTrigger.current = window.document.activeElement as HTMLElement | null;
    setTab(next); setPanel(true);
  }
  function closeReview() { setPanel(false); requestAnimationFrame(() => reviewTrigger.current?.focus()); }
  function reviewResponse(response: TurnResponse, next: "evidence" | "quality") {
    setResponseId(response.id); setSourceId(null); reveal(next);
  }
  function openSource(id: string | null) { setSourceId(id); reveal("evidence"); }

  /**
   * Verify → Correct → Deliver. The first complete check may trigger one targeted revision of failed claims,
   * followed by a single recheck. Rechecks after a user edit never revise again.
   */
  async function runCheck(id: string, task: Task, answer: Answer, sources: Source[], allowRevision = true) {
    checks.current.get(id)?.controller.abort();
    const controller = new AbortController(); checks.current.set(id, { controller, chatId });
    updateResponse(id, (response) => ({ ...response, state: "checking", evaluation: undefined }));
    const check = (current: Answer) => api<Evaluation>({ action: "check", task, answer: current, sourceIds: sources.map(({ id }) => id) }, controller.signal);
    try {
      const evaluation = await check(answer);
      if (controller.signal.aborted) return;
      const corrected = allowRevision && evaluation.status === "complete" ? autoCorrect(answer, evaluation.checks) : null;
      if (!corrected?.corrections.length) {
        updateResponse(id, (response) => ({ ...response, state: evaluation.status, evaluation, decisions: {} }));
        return;
      }
      updateResponse(id, (response) => ({ ...response, answer: corrected.answer, original: response.original ?? answer, corrections: corrected.corrections, state: "checking", evaluation: undefined, decisions: {} }));
      setAnnouncement(`${corrected.corrections.map(({ label }) => label).join(". ")}. Rechecking the corrected answer.`);
      const recheck = await check(corrected.answer);
      if (!controller.signal.aborted) updateResponse(id, (response) => ({ ...response, state: recheck.status, evaluation: recheck, decisions: {} }));
    } catch {
      if (!controller.signal.aborted) updateResponse(id, (response) => ({ ...response, state: "incomplete" }));
    } finally { if (checks.current.get(id)?.controller === controller) checks.current.delete(id); }
  }

  async function runAnswers(batch: TurnResponse[]) {
    if (requests.current.has(chatId)) return;
    const controller = new AbortController();
    const pending = new Set(batch.map(({ id }) => id));
    requests.current.set(chatId, { controller, pending });
    setGenerating((ids) => [...ids, chatId]);
    updateResponses((response) => batch.some(({ id }) => id === response.id) ? { ...response, error: undefined } : response);
    try {
      await Promise.all(batch.map(async ({ id, task }) => {
        try {
          const { answer, sources } = await api<{ answer: Answer; sources: Source[] }>({ action: "answer", task }, controller.signal);
          if (controller.signal.aborted) return;
          updateResponse(id, (response) => ({ ...response, answer, sources, original: undefined, corrections: undefined, state: answer.mode === "general" ? undefined : "checking" }));
          if (answer.mode !== "general") void runCheck(id, task, answer, sources);
        } catch (error) {
          if (!controller.signal.aborted) updateResponse(id, (response) => ({ ...response, error: error instanceof Error ? error.message : "The answer could not be generated." }));
        } finally { pending.delete(id); }
      }));
    } finally {
      if (requests.current.get(chatId)?.controller === controller) {
        requests.current.delete(chatId);
        setGenerating((ids) => ids.filter((id) => id !== chatId));
      }
    }
  }

  function send() {
    if (!draft.trim() || requests.current.has(chatId) || !ready) return;
    if (tourOpen) closeTour();
    const context = { prompt: draft.trim(), history: chatHistory(turns), document };
    const batch = lenses.map((lens): TurnResponse => {
      const task: Task = lens.mode === "custom"
        ? { ...context, mode: "custom", persona: customPersonas.find(({ id }) => id === lens.personaId)! }
        : { ...context, mode: lens.mode };
      return { id: crypto.randomUUID(), task, sources: [] };
    });
    const turn: Turn = { id: crypto.randomUUID(), prompt: context.prompt, responses: batch };
    updateChat(chatId, (previous) => ({ ...previous, turns: [...previous.turns, turn], draft: "", exampleLens: null }));
    if (exampleReady && !compactReview && batch.length === 1 && batch[0].task.mode !== "general") reviewResponse(batch[0], "quality");
    setMenu(false); void runAnswers(batch);
  }

  function toggleLens(selection: LensSelection) {
    const key = lensKey(selection);
    if (lenses.length === 1 && lensKeys.has(key)) {
      setAnnouncement("Select another lens before removing this one.");
      return;
    }
    const next = lensKeys.has(key) ? lenses.filter((lens) => lensKey(lens) !== key) : [...lenses, selection];
    updateChat(chatId, (previous) => ({ ...previous, lenses: next }));
  }

  function closeLensPicker() {
    setMenu(false);
    requestAnimationFrame(() => lensButton.current?.focus());
  }

  function openPersonaEditor(persona: CustomPersona | null) {
    setMenu(false);
    if (tourOpen) closeTour();
    setEditingPersona(persona);
    setDialog("persona");
  }

  function closePersonaEditor() {
    setDialog(null);
    requestAnimationFrame(() => lensButton.current?.focus());
  }

  function savePersona(persona: CustomPersona) {
    try {
      const library = readPersonas();
      if (editingPersona && !library.some(({ id }) => id === persona.id)) return "This persona was deleted in another tab. Reopen the editor to create it again.";
      const name = persona.label.toLowerCase();
      if (composerModes.some((choice) => personas[choice].label.toLowerCase() === name) || library.some(({ id, label }) => id !== persona.id && label.toLowerCase() === name)) return "A persona with that name already exists.";
      const next = editingPersona ? library.map((item) => item.id === persona.id ? persona : item) : [...library, persona];
      localStorage.setItem(personaStorageKey, JSON.stringify(next));
      setCustomPersonas(next);
      const lens: LensSelection = { mode: "custom", personaId: persona.id };
      const selection = lenses.length === 1 ? [lens] : lensKeys.has(lensKey(lens)) ? lenses : [...lenses, lens];
      updateChat(chatId, (previous) => ({ ...previous, lenses: selection }));
      closePersonaEditor();
      setAnnouncement(`${persona.label} saved and selected.`);
      return null;
    } catch { return "This browser could not save the persona. Check that local storage is available."; }
  }

  function removePersona(id: string) {
    try {
      const next = readPersonas().filter((item) => item.id !== id);
      localStorage.setItem(personaStorageKey, JSON.stringify(next));
      setCustomPersonas(next);
      setChatSession((previous) => ({ ...previous, chats: previous.chats.map((item) => {
        const remaining = item.lenses.filter((lens) => lens.mode !== "custom" || lens.personaId !== id);
        return { ...item, lenses: remaining.length ? remaining : [defaultLens] };
      }) }));
      closePersonaEditor();
      setAnnouncement("Persona deleted from this browser.");
      return null;
    } catch { return "This browser could not remove the persona. Try again."; }
  }

  function cancelWork(id: string) {
    requests.current.get(id)?.controller.abort();
    requests.current.delete(id);
    setGenerating((ids) => ids.filter((item) => item !== id));
    for (const [key, check] of checks.current) {
      if (check.chatId === id) { check.controller.abort(); checks.current.delete(key); }
    }
  }

  function stopResponse() {
    const running = requests.current.get(chatId);
    if (!running) return;
    running.controller.abort();
    requests.current.delete(chatId);
    setGenerating((ids) => ids.filter((id) => id !== chatId));
    const stopped = new Set(running.pending);
    updateResponses((response) => stopped.has(response.id) ? { ...response, error: "Response stopped. You can try again." } : response);
  }

  function changeDocument(next: Document | null) {
    const replacing = document && next?.id !== document.id;
    if (replacing) cancelWork(chatId);
    updateChat(chatId, (previous) => ({ ...previous, document: next, exampleLens: replacing ? null : previous.exampleLens, turns: replacing ? previous.turns.map((turn) => ({
      ...turn,
      responses: turn.responses.map((response) => response.task.document?.id === document.id ? {
        ...response, sources: [], evaluation: undefined, decisions: undefined, task: { ...response.task, document: null },
        state: response.answer && response.answer.mode !== "general" ? "incomplete" : undefined,
        error: response.answer ? undefined : "The source was removed before this answer completed. Retry without the source.",
      } : restoreResponse(response)),
    })) : previous.turns }));
    setDialog(null); setSourceId(null); setTab("evidence");
    if (next) { setResponseId(null); setAnnouncement(`${next.filename} attached.`); }
    else setAnnouncement("Source removed from this chat.");
  }
  function prepare(example: Walkthrough) {
    if (tourOpen) closeTour();
    const sameDraft = !turns.length && draft === example.prompt && document?.id === example.document.id;
    const newExampleChat = hasContent(chat) && !sameDraft;
    const selection: LensSelection[] = example.lenses.map((mode) => ({ mode }));
    const fillDraft = (item: Chat) => ({ ...item, lenses: selection, draft: example.prompt, exampleLens: example.mode, document: example.document });
    if (newExampleChat) {
      const next = fillDraft(freshChat(crypto.randomUUID()));
      setChatSession((previous) => ({ activeId: next.id, chats: [next, ...previous.chats] }));
    } else updateChat(chatId, fillDraft);
    dismissChatViews();
    const lensNames = example.lenses.map((mode) => personas[mode].label).join(", ");
    setAnnouncement(`${example.title} loaded with ${lensNames} and a sample document.`);
    requestAnimationFrame(() => sendButton.current?.focus({ preventScroll: true }));
  }
  function dismissChatViews() {
    setResponseId(null); setSourceId(null); setPanel(false); setMenu(false); setLeft(false); setDialog(null); setCopied(null);
  }
  function openChat(id: string) {
    setChatSession((previous) => ({ ...previous, activeId: id }));
    dismissChatViews();
  }
  function newChat() {
    const next = freshChat(crypto.randomUUID());
    setChatSession((previous) => ({ activeId: next.id, chats: [next, ...previous.chats.filter(hasContent)] }));
    dismissChatViews();
    setAnnouncement("New chat started with Financial Analyst.");
    requestAnimationFrame(() => messageBox.current?.focus());
  }
  function deleteChat() {
    if (!deleteId) return;
    cancelWork(deleteId);
    const next = freshChat(crypto.randomUUID());
    setChatSession((previous) => {
      const remaining = previous.chats.filter(({ id }) => id !== deleteId);
      const activeId = previous.activeId === deleteId ? remaining[0]?.id ?? next.id : previous.activeId;
      return { activeId, chats: remaining.length ? remaining : [next] };
    });
    dismissChatViews();
    setDeleteId(null);
    setAnnouncement("Chat deleted.");
  }
  function clearChats() {
    for (const { id } of chatSession.chats) cancelWork(id);
    setChatSession(initial);
    dismissChatViews();
    setAnnouncement("Session chats and attachments cleared.");
    requestAnimationFrame(() => messageBox.current?.focus());
  }
  function toggleSidebar() {
    if (window.matchMedia("(max-width: 680px)").matches) setLeft(true);
    else {
      setCollapsed(false);
      requestAnimationFrame(() => historyNav.current?.querySelector<HTMLButtonElement>(".new-chat")?.focus());
    }
  }
  function hideSidebar() {
    if (left) setLeft(false);
    else setCollapsed(true);
    requestAnimationFrame(() => navTrigger.current?.focus());
  }
  async function copyAnswer(answer: Answer) {
    try {
      await navigator.clipboard.writeText(answer.markdown.replace(/\s*\[source:[\w.-]+\]/g, ""));
      setCopied(answer.id); setAnnouncement("Answer copied.");
    } catch { setAnnouncement("Clipboard unavailable. You can select and copy the answer text."); }
  }
  function decide(check: Check, decision: "accepted" | "retained") {
    if (!selected?.answer || selected.state === "checking" || selected.decisions?.[check.id]) return;
    const current = selected.answer;
    if (decision === "retained") {
      updateResponse(selected.id, (response) => ({ ...response, decisions: { ...response.decisions, [check.id]: decision } })); return;
    }
    const result = revise(current, [check]);
    if (!result.changedClaims.length) { setAnnouncement("The original wording changed. Recheck the answer first."); return; }
    updateResponse(selected.id, (response) => ({ ...response, answer: result.answer, original: response.original ?? current, state: "stale", decisions: { ...response.decisions, [check.id]: decision } }));
    setAnnouncement("Correction applied. You can recheck the revised answer.");
  }

  const confirmation = dialog === "clear" ? "Clear this session?" : "Delete this chat?";
  return <div className={`workspace ${panel ? "with-review" : ""} ${collapsed ? "sidebar-collapsed" : ""}`} onKeyDown={(event) => {
    if (event.key !== "Escape" || dialog || menu) return;
    if (left) hideSidebar();
    else if (panel) closeReview();
  }}>
    <a className="skip-link" href="#chat-input" tabIndex={left || (panel && compactReview) ? -1 : undefined}>Skip to message composer</a>
    {left && <button className="drawer-backdrop sidebar-backdrop" onClick={hideSidebar} aria-label="Dismiss chat history" />}
    <nav ref={historyNav} className={`sidebar ${left ? "drawer-visible" : ""}`} aria-label="Chat history" inert={panel && compactReview}>
      <div className="brand">
        <span className="brand-mark"><Image src="/openai-blossom.svg" alt="ChatGPT logo" width={36} height={36} unoptimized /></span>
        <div><strong>ChatGPT</strong><small>Expert Mode</small></div>
        <button className="icon-button sidebar-close" onClick={hideSidebar} aria-label="Close chat history"><PanelLeftClose size={17} /></button>
      </div>
      <div className="sidebar-body">
        <button className="new-chat" onClick={newChat}><SquarePen size={16} /><span>New chat</span></button>
        <button className="browse-examples" onClick={browseExamples}><BookOpen size={16} /><span>Examples</span></button>
        {activeChats.length > 0 && <div className="nav-section">
          <h2>RECENT CHATS</h2>
          {activeChats.map((item) => <div key={item.id} className={`chat-row ${item.id === chatId ? "current-chat" : ""}`}>
            <button className="history-item" onClick={() => openChat(item.id)} aria-current={item.id === chatId ? "page" : undefined} title={chatTitle(item)}><MessageSquare size={14} /><span>{chatTitle(item)}</span></button>
            <button className="icon-button history-delete" aria-label={`Delete chat: ${chatTitle(item)}`} title="Delete chat" onClick={() => { setDeleteId(item.id); setDialog("delete"); }}><Trash2 size={13} /></button>
          </div>)}
        </div>}
      </div>
      <div className="sidebar-footer">
        <button className="sidebar-status" onClick={() => setDialog("about")}><span className="status-icon"><i /></span><span><strong>{live ? "Live analysis" : "Offline demo"}</strong><small>{live ? "Configured model" : "Scripted responses"}</small></span><CircleHelp size={15} /></button>
      </div>
    </nav>
    <main className="main" inert={left || (panel && compactReview)}>
      <header className="main-header">
        <div className="breadcrumbs">
          <button ref={navTrigger} className="icon-button nav-toggle" onClick={toggleSidebar} aria-label="Open chat history"><PanelLeftOpen size={19} /></button>
          <button className="icon-button quick-new" onClick={newChat} aria-label="Start new chat" title="New chat"><SquarePen size={17} /></button>
          <span className="chat-heading">{turns.length ? chatTitle(chat) : "New chat"}</span>
        </div>
        <div className="header-actions">
          {hasReview && <button className={`scope ${panel ? "active" : ""}`} aria-expanded={panel} onClick={() => {
            if (panel) { closeReview(); return; }
            const target = responses.findLast(({ answer, sources }) => answer && (answer.mode !== "general" || sources.length));
            if (target) reviewResponse(target, target.answer?.mode === "general" ? "evidence" : "quality");
            else { setResponseId(null); setSourceId(null); reveal("evidence"); }
          }}><PanelRightOpen size={15} /><span>Review</span></button>}
          <button className="icon-button" aria-label="Take a tour" title="Take a tour" onClick={() => setTourOpen(true)}><CircleHelp size={17} /></button>
          <span className="mobile-demo">{live ? "Live" : "Demo"}<i /></span>
        </div>
      </header>
      <div className={`chat-body ${turns.length ? "has-turns" : "start-chat"}${exampleReady ? " has-example" : ""}`}>
        {turns.length ? <div className={`conversation${turns.some((turn) => turn.responses.length > 1) ? " has-parallel-responses" : ""}`} aria-label="Conversation">
          {turns.map((turn) => {
            const parallel = turn.responses.length > 1;
            return <div className={parallel ? "turn comparison-turn" : "turn"} key={turn.id}>
              <div className="user-message"><span className="sr-only">You</span><p>{turn.prompt}</p></div>
              <div className={parallel ? "parallel-responses" : undefined}>
                {turn.responses.map((response) => <ResponseCard
                  key={response.id} response={response} parallel={parallel} live={live} busy={busy}
                  copied={copied === response.answer?.id} tourTarget={response.id === latestExpertResponse?.id}
                  review={(next) => reviewResponse(response, next)}
                  openSource={(id) => { setResponseId(response.id); openSource(id); }}
                  copy={copyAnswer} retry={() => void runAnswers([response])}
                />)}
              </div>
            </div>;
          })}
          <div ref={stream} />
        </div> : exampleReady ? <ExampleReady label={primaryLabel} multiple={lenses.length > 1} browse={browseExamples} /> : <ExpertIntro />}
        <div className="composer-wrap">
          <form className="composer" onSubmit={(event) => { event.preventDefault(); send(); }}>
            {document && <div className="composer-source">
              <FileText size={14} />
              <button type="button" onClick={() => { setResponseId(null); setSourceId(null); reveal("evidence"); }}>{document.filename}</button>
              <button type="button" className="mini-remove" aria-label="Remove attached source" onClick={() => changeDocument(null)}><X size={14} /></button>
            </div>}
            <label className="sr-only" htmlFor="chat-input">Message</label>
            <textarea id="chat-input" ref={messageBox} placeholder={turns.length ? "Message…" : "Ask your own question…"} rows={1} maxLength={4000} value={draft}
              onChange={(event) => { const value = event.target.value; updateChat(chatId, (previous) => ({ ...previous, draft: value, exampleLens: value.trim() ? previous.exampleLens : null })); }}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} />
            <div className="composer-tools">
              <div className="composer-left">
                <button type="button" className="icon-button attach-button" data-tour="attach-source" onClick={() => setDialog("attachment")} aria-label="Add a source" title="Add a source"><Plus size={19} /></button>
                <div ref={popover} className="lens-control">
                  <button type="button" className={`lens-button ${lenses.length === 1 ? primary.mode : ""}`} data-tour="lens-picker" aria-label={`Expert Mode lens: ${label}`} aria-expanded={menu} aria-controls={menu ? "lens-menu" : undefined} ref={lensButton} onClick={() => setMenu(!menu)}>
                    <Lens size={15} /><span>{label}</span><ChevronDown size={13} />
                  </button>
                  {menu && <div className="lens-menu" id="lens-menu" role="group" aria-label="Answer lenses">
                    <div className="lens-options">
                      <span className="lens-menu-label">ANSWER LENS</span>
                      <p className="lens-menu-hint">Select multiple lenses to compare answers.</p>
                      {composerModes.map((choice) => {
                        const Icon = lensIcons[choice];
                        const selected = lensKeys.has(choice);
                        return <button className="lens-option" key={choice} type="button" aria-pressed={selected} onClick={() => toggleLens({ mode: choice })}><span className={`tile-icon ${choice}`}><Icon size={16} /></span><span><strong>{personas[choice].label}</strong><small>{personas[choice].summary}</small></span><span className="selected-lens" aria-hidden="true">{selected && <CheckIcon size={12} />}</span></button>;
                      })}
                      {customPersonas.length > 0 && <span className="lens-menu-label persona-menu-label">YOUR PERSONAS</span>}
                      {customPersonas.map((item) => {
                        const lens: LensSelection = { mode: "custom", personaId: item.id };
                        const selected = lensKeys.has(lensKey(lens));
                        return <div className="custom-lens-row" key={item.id}>
                          <button className="lens-option" type="button" aria-pressed={selected} onClick={() => toggleLens(lens)}><span className="tile-icon"><UserRound size={16} /></span><span className="custom-lens-name"><strong>{item.label}</strong></span><span className="selected-lens" aria-hidden="true">{selected && <CheckIcon size={12} />}</span></button>
                          <button type="button" className="icon-button" aria-label={`Edit ${item.label}`} title={`Edit ${item.label}`} onClick={() => openPersonaEditor(item)}><Pencil size={14} /></button>
                        </div>;
                      })}
                    </div>
                    <div className="lens-menu-actions"><button type="button" className="new-persona" onClick={() => openPersonaEditor(null)}><Plus size={16} />Create persona</button><button type="button" className="primary-button" onClick={closeLensPicker}>Done</button></div>
                  </div>}
                </div>
              </div>
              <div className="composer-right">
                {busy ? <button type="button" className="send stop" onClick={stopResponse} aria-label="Stop response"><Square size={15} fill="currentColor" /></button> : <button ref={sendButton} type="submit" className={`send${exampleReady ? " send-example" : ""}`} disabled={!ready || !draft.trim()} aria-label="Send message">{exampleReady && <span>Send</span>}<ArrowUp size={19} strokeWidth={2.5} /></button>}
              </div>
            </div>
          </form>
          {turns.length > 0 && <p className="composer-foot">{live ? "Reviews use attached sources." : "Independent prototype · scripted responses"}</p>}
        </div>
        {!turns.length && !exampleReady && <StarterExamples select={prepare} />}
      </div>
    </main>
    {panel && <button className="drawer-backdrop review-backdrop" onClick={closeReview} aria-label="Dismiss review panel" />}
    {panel && <div ref={reviewer} className="review-wrap" role={compactReview ? "dialog" : undefined} aria-modal={compactReview || undefined} aria-label={compactReview ? "Answer review" : undefined}><Review tab={tab} onTab={setTab} close={closeReview} document={document} sources={panelSources} activeSource={sourceId} openSource={openSource} loadSample={() => changeDocument(sample)} sampleName={sample.filename} remove={() => changeDocument(null)} live={live} lens={selected?.answer?.mode} lensLabel={selected ? roleLabel(selected.task) : undefined} pendingAnswer={Boolean(selected && !selected.answer && !selected.error)} answerId={(tab === "evidence" ? evidenceTurn : selected)?.answer?.id} state={selected?.state} evaluation={selected?.evaluation} corrections={selected?.corrections} decisions={selected?.decisions} decide={decide} recheck={() => { if (selected?.answer) void runCheck(selected.id, selected.task, selected.answer, selected.sources, !selected.original && !selected.corrections?.length); }} /></div>}
    <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
    {tourOpen && !dialog && !menu && !left && !(panel && compactReview) && <GuidedTour examplesVisible={!turns.length && !exampleReady} checksVisible={Boolean(latestExpertResponse)} close={closeTour} />}
    {dialog === "attachment" && <Attachment close={() => setDialog(null)} add={changeDocument} sample={sample} live={live} />}
    {dialog === "examples" && <ExamplesLibrary close={() => setDialog(null)} select={prepare} />}
    {dialog === "persona" && <PersonaEditor persona={editingPersona} live={live} close={closePersonaEditor} save={savePersona} remove={removePersona} />}
    {dialog === "about" && <Modal title="About this prototype" close={() => setDialog(null)}>
      <div className="dialog-head"><h2>About this prototype</h2><button className="icon-button" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={18} /></button></div>
      <div className="dialog-content">
        <p className="dialog-note">Expert Mode is an independent concept prototype. Chats and attachments are stored in this browser tab’s session.</p>
        <p className="dialog-note">{live ? "Live analysis sends relevant passages and chat context to the configured model provider. Please omit confidential material." : "The offline demo uses scripted sample answers and fixture checks. It can preview pasted or uploaded text. Live analysis is required for open-ended questions."}</p>
        <div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog("clear")} disabled={!chatSession.chats.some(hasContent)}>Clear session</button><button className="primary-button" onClick={() => setDialog(null)}>Done</button></div>
      </div>
    </Modal>}
    {(dialog === "delete" || dialog === "clear") && <Modal title={confirmation} close={() => setDialog(null)}>
      <div className="dialog-head"><h2>{confirmation}</h2><button className="icon-button" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={18} /></button></div>
      <div className="dialog-content">
        <p className="dialog-note">{dialog === "clear" ? "This removes all chats, attachments, and review findings from this browser session." : "This removes the conversation, its attachment, and review findings from this browser session."}</p>
        <div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog(null)}>Cancel</button><button className="primary-button" onClick={dialog === "clear" ? clearChats : deleteChat}>{dialog === "clear" ? "Clear session" : "Delete chat"}</button></div>
      </div>
    </Modal>}
  </div>;
}
