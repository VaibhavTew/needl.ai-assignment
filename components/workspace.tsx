"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { ArrowUp, BookOpen, Check as CheckIcon, ChevronDown, CircleHelp, Copy, FileText, LoaderCircle, MessageSquare, PanelLeftClose, PanelLeftOpen, PanelRightOpen, Pencil, Plus, RotateCcw, ShieldCheck, Square, SquarePen, Trash2, UserRound, X } from "lucide-react";
import type { Answer, Check, CustomPersona, Document, Evaluation, Source, Task } from "@/lib/contracts";
import { expertModes, personas } from "@/lib/personas";
import { walkthroughs, type Walkthrough } from "@/lib/walkthroughs";
import { chunkDocument } from "@/lib/sources";
import { revise } from "@/lib/checks";
import { Attachment } from "./attachment";
import { ExamplesLibrary } from "./examples-library";
import { GuidedTour, tourStorageKey } from "./guided-tour";
import { PersonaEditor } from "./persona-editor";
import { personaStorageKey, readPersonas } from "./persona-library";
import { Review } from "./review";
import { ExampleReady, ExpertIntro, StarterExamples } from "./start-guide";
import { api, lensIcons, Markdown, Mark, Modal } from "./ui";
import { WorkflowPreview } from "./workflow-preview";
import { chatTitle, freshChat, hasContent, readChatSession, restoreTurn, storageKey, type Chat, type ChatSession, type Turn } from "./chat-session";

const initial: ChatSession = { activeId: "initial", chats: [freshChat("initial")] };
const compactReviewQuery = "(max-width: 990px)";

function roleLabel(task: Task) { return task.mode === "custom" ? task.persona.label : personas[task.mode].label; }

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
  const [turnId, setTurnId] = useState<string | null>(null);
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
  const requests = useRef(new Map<string, { controller: AbortController; turnId: string }>());
  const checks = useRef(new Map<string, { controller: AbortController; chatId: string }>());
  const chat = chatSession.chats.find(({ id }) => id === chatSession.activeId) ?? chatSession.chats[0];
  const { id: chatId, document, turns, draft, exampleLens } = chat;
  const custom = chat.mode === "custom" ? customPersonas.find(({ id }) => id === chat.personaId) : undefined;
  const builtInMode = chat.mode === "custom" ? "finance" : chat.mode;
  const mode = custom ? "custom" : builtInMode;
  const label = custom?.label ?? personas[builtInMode].label;
  const sample = walkthroughs.find((example) => example.mode === builtInMode)!.document;
  const busy = generating.includes(chatId);
  const selected = turns.find(({ id }) => id === turnId) ?? turns.at(-1);
  const evidenceTurn = turnId ? selected : undefined;
  const panelSources = tab === "evidence" && !evidenceTurn?.answer ? document ? chunkDocument(document) : [] : selected?.sources ?? [];
  const latestAnswer = turns.at(-1)?.answer?.id;
  const latestExpertTurn = turns.findLast((turn) => turn.answer && turn.answer.mode !== "general");
  const Lens = custom ? UserRound : lensIcons[builtInMode];
  const activeChats = chatSession.chats.filter((item) => item.turns.length || (item.id !== chatId && hasContent(item)));
  const hasReview = Boolean(document || turns.some(({ answer, sources }) => answer && (answer.mode !== "general" || sources.length)));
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

  function updateTurn(id: string, update: (turn: Turn) => Turn) {
    updateChat(chatId, (previous) => ({ ...previous, turns: previous.turns.map((turn) => turn.id === id ? update(turn) : turn) }));
  }
  function reveal(next: "evidence" | "quality") {
    if (!panel) reviewTrigger.current = window.document.activeElement as HTMLElement | null;
    setTab(next); setPanel(true);
  }
  function closeReview() { setPanel(false); requestAnimationFrame(() => reviewTrigger.current?.focus()); }
  function reviewTurn(turn: Turn, next: "evidence" | "quality") {
    setTurnId(turn.id); setSourceId(null); reveal(next);
  }
  function openSource(id: string | null) { setSourceId(id); reveal("evidence"); }

  async function runCheck(id: string, task: Task, answer: Answer, sources: Source[]) {
    checks.current.get(id)?.controller.abort();
    const controller = new AbortController(); checks.current.set(id, { controller, chatId });
    updateTurn(id, (turn) => ({ ...turn, state: "checking", evaluation: undefined }));
    try {
      const evaluation = await api<Evaluation>({ action: "check", task, answer, sourceIds: sources.map(({ id }) => id) }, controller.signal);
      if (!controller.signal.aborted) updateTurn(id, (turn) => ({ ...turn, state: evaluation.status, evaluation, decisions: {} }));
    } catch {
      if (!controller.signal.aborted) updateTurn(id, (turn) => ({ ...turn, state: "incomplete" }));
    } finally { if (checks.current.get(id)?.controller === controller) checks.current.delete(id); }
  }

  async function runAnswer(turn: Turn) {
    if (requests.current.has(chatId)) return;
    const controller = new AbortController();
    requests.current.set(chatId, { controller, turnId: turn.id });
    setGenerating((ids) => [...ids, chatId]);
    updateTurn(turn.id, (item) => ({ ...item, error: undefined }));
    try {
      const { answer, sources } = await api<{ answer: Answer; sources: Source[] }>({ action: "answer", task: turn.task }, controller.signal);
      if (controller.signal.aborted) return;
      updateTurn(turn.id, (item) => ({ ...item, answer, sources, state: answer.mode === "general" ? undefined : "checking" }));
      if (answer.mode !== "general") void runCheck(turn.id, turn.task, answer, sources);
    } catch (error) {
      if (!controller.signal.aborted) updateTurn(turn.id, (item) => ({ ...item, error: error instanceof Error ? error.message : "The answer could not be generated." }));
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
    const history: Task["history"] = turns.flatMap(({ task, answer }) => answer ? [{ role: "user" as const, content: task.prompt }, { role: "assistant" as const, content: answer.markdown.slice(0, 4000) }] : []).slice(-12);
    const context = { prompt: draft.trim(), history, document };
    const task: Task = custom ? { ...context, mode: "custom", persona: custom } : { ...context, mode: builtInMode };
    const turn: Turn = { id: crypto.randomUUID(), task, sources: [] };
    updateChat(chatId, (previous) => ({ ...previous, turns: [...previous.turns, turn], draft: "", exampleLens: null }));
    if (exampleReady && !compactReview) reviewTurn(turn, "quality");
    setMenu(false); void runAnswer(turn);
  }

  function pickLens(selection: Pick<Chat, "mode" | "personaId">) {
    updateChat(chatId, (previous) => ({ ...previous, ...selection }));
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
      if (expertModes.some((choice) => personas[choice].label.toLowerCase() === name) || library.some(({ id, label }) => id !== persona.id && label.toLowerCase() === name)) return "A persona with that name already exists.";
      const next = editingPersona ? library.map((item) => item.id === persona.id ? persona : item) : [...library, persona];
      localStorage.setItem(personaStorageKey, JSON.stringify(next));
      setCustomPersonas(next);
      pickLens({ mode: "custom", personaId: persona.id });
      setDialog(null);
      setAnnouncement(`${persona.label} saved and selected.`);
      return null;
    } catch { return "This browser could not save the persona. Check that local storage is available."; }
  }

  function removePersona(id: string) {
    try {
      const next = readPersonas().filter((item) => item.id !== id);
      localStorage.setItem(personaStorageKey, JSON.stringify(next));
      setCustomPersonas(next);
      setChatSession((previous) => ({ ...previous, chats: previous.chats.map((item) => item.personaId === id ? { ...item, mode: "finance", personaId: undefined } : item) }));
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
    updateTurn(running.turnId, (turn) => ({ ...turn, error: "Response stopped. You can try again." }));
  }

  function changeDocument(next: Document | null) {
    const replacing = document && next?.id !== document.id;
    if (replacing) cancelWork(chatId);
    updateChat(chatId, (previous) => ({ ...previous, document: next, exampleLens: replacing ? null : previous.exampleLens, turns: replacing ? previous.turns.map((turn) => turn.task.document?.id === document.id ? {
      ...turn, sources: [], evaluation: undefined, decisions: undefined, task: { ...turn.task, document: null },
      state: turn.answer && turn.answer.mode !== "general" ? "incomplete" : undefined,
      error: turn.answer ? undefined : "The source was removed before this answer completed. Retry without the source.",
    } : restoreTurn(turn)) : previous.turns }));
    setDialog(null); setSourceId(null); setTab("evidence");
    if (next) { setTurnId(null); setAnnouncement(`${next.filename} attached.`); }
    else setAnnouncement("Source removed from this chat.");
  }
  function prepare(example: Walkthrough) {
    if (tourOpen) closeTour();
    const sameDraft = !turns.length && draft === example.prompt && document?.id === example.document.id;
    const newExampleChat = hasContent(chat) && !sameDraft;
    const fillDraft = (item: Chat) => ({ ...item, mode: example.mode, personaId: undefined, draft: example.prompt, exampleLens: example.mode, document: example.document });
    if (newExampleChat) {
      const next = fillDraft(freshChat(crypto.randomUUID()));
      setChatSession((previous) => ({ activeId: next.id, chats: [next, ...previous.chats] }));
    } else updateChat(chatId, fillDraft);
    dismissChatViews();
    setAnnouncement(`${example.title} loaded with the ${personas[example.mode].label} role and sample document.`);
    requestAnimationFrame(() => sendButton.current?.focus({ preventScroll: true }));
  }
  function dismissChatViews() {
    setTurnId(null); setSourceId(null); setPanel(false); setMenu(false); setLeft(false); setDialog(null); setCopied(null);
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
      updateTurn(selected.id, (turn) => ({ ...turn, decisions: { ...turn.decisions, [check.id]: decision } })); return;
    }
    const result = revise(current, [check]);
    if (!result.changedClaims.length) { setAnnouncement("The original wording changed. Recheck the answer first."); return; }
    updateTurn(selected.id, (turn) => ({ ...turn, answer: result.answer, original: turn.original ?? current, state: "stale", decisions: { ...turn.decisions, [check.id]: decision } }));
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
            const target = [...turns].reverse().find(({ answer, sources }) => answer && (answer.mode !== "general" || sources.length));
            if (target) reviewTurn(target, target.answer?.mode === "general" ? "evidence" : "quality");
            else { setTurnId(null); setSourceId(null); reveal("evidence"); }
          }}><PanelRightOpen size={15} /><span>Review</span></button>}
          <button className="icon-button" aria-label="Take a tour" title="Take a tour" onClick={() => setTourOpen(true)}><CircleHelp size={17} /></button>
          <span className="mobile-demo">{live ? "Live" : "Demo"}<i /></span>
        </div>
      </header>
      <div className={`chat-body ${turns.length ? "has-turns" : "start-chat"}${exampleReady ? " has-example" : ""}`}>
        {turns.length ? <div className="conversation" aria-label="Conversation">
          {turns.map((turn) => {
            const Icon = turn.task.mode === "custom" ? UserRound : lensIcons[turn.task.mode];
            const attentionCount = turn.evaluation?.checks.filter(({ verdict }) => verdict === "contradicted" || verdict === "insufficient_evidence").length ?? 0;
            return <div className="turn" key={turn.id}>
              <div className="user-message"><span className="sr-only">You</span><p>{turn.task.prompt}</p></div>
              <article className="answer">
                <div className="answer-head">
                  <span className={`tile-icon ${turn.task.mode}`}>{turn.task.mode === "general" ? <Mark size={16} /> : <Icon size={16} />}</span>
                  <strong>{roleLabel(turn.task)}</strong>
                  {!live && <span className="answer-tag">Demo</span>}
                  {turn.answer?.revised && <span className="answer-tag revised">Revised</span>}
                </div>
                <WorkflowPreview turn={turn} />
                {turn.answer ? <>
                  <Markdown value={turn.answer.markdown} sources={turn.sources} openSource={(id) => { setTurnId(turn.id); openSource(id); }} />
                  {turn.answer.assumptions.length > 0 && <details className="answer-detail"><summary>Assumptions</summary><ul>{turn.answer.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul></details>}
                  {turn.original && <details className="answer-detail"><summary>Original answer</summary><Markdown value={turn.original.markdown} sources={turn.sources} /></details>}
                  {turn.answer.notices.map((notice) => <p className="review-note" key={notice}>{notice}</p>)}
                  <div className="answer-actions">
                    {turn.task.mode !== "general" && <button className="answer-review" data-tour={turn.id === latestExpertTurn?.id ? "answer-checks" : undefined} onClick={() => reviewTurn(turn, "quality")}>
                      {turn.state === "checking" ? <LoaderCircle size={14} className="spin" /> : <ShieldCheck size={15} />}
                      {turn.state === "checking" ? "Checking answer…" : turn.state === "preview" ? "View checklist" : turn.state === "incomplete" ? "Check incomplete" : turn.state === "stale" ? "Review revision" : "View checks"}
                      {turn.state === "complete" && attentionCount > 0 && <span>{attentionCount} to review</span>}
                    </button>}
                    {turn.sources.length > 0 && <button onClick={() => reviewTurn(turn, "evidence")} aria-label="View sources"><FileText size={14} />Sources</button>}
                    <button className="copy-answer" onClick={() => { if (turn.answer) void copyAnswer(turn.answer); }} aria-label={copied === turn.answer.id ? "Copied answer" : "Copy answer"} title="Copy answer">
                      {copied === turn.answer.id ? <CheckIcon size={15} /> : <Copy size={14} />}
                    </button>
                  </div>
                </> : turn.error ? <div className="answer-error" role="alert"><p>{turn.error}</p><button className="text-button" disabled={busy} onClick={() => void runAnswer(turn)}><RotateCcw size={14} />Retry answer</button></div> : <p className="answer-loading" role="status"><LoaderCircle size={16} className="spin" />Preparing an answer…</p>}
              </article>
            </div>;
          })}
          <div ref={stream} />
        </div> : exampleReady ? <ExampleReady label={label} browse={browseExamples} /> : <ExpertIntro />}
        <div className="composer-wrap">
          <form className="composer" onSubmit={(event) => { event.preventDefault(); send(); }}>
            {document && <div className="composer-source">
              <FileText size={14} />
              <button type="button" onClick={() => { setTurnId(null); setSourceId(null); reveal("evidence"); }}>{document.filename}</button>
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
                  <button type="button" className={`lens-button ${mode}`} data-tour="lens-picker" aria-label={`Expert Mode lens: ${label}`} aria-expanded={menu} aria-controls={menu ? "lens-menu" : undefined} ref={lensButton} onClick={() => setMenu(!menu)}>
                    <Lens size={15} /><span>{label}</span><ChevronDown size={13} />
                  </button>
                  {menu && <div className="lens-menu" id="lens-menu" aria-label="Professional lenses">
                    <div className="lens-options">
                      <span className="lens-menu-label">ANSWER LENS</span>
                      {expertModes.map((choice) => { const Icon = lensIcons[choice]; return <button className="lens-option" key={choice} type="button" aria-pressed={mode === choice} onClick={() => pickLens({ mode: choice, personaId: undefined })}><span className={`tile-icon ${choice}`}><Icon size={16} /></span><span><strong>{personas[choice].label}</strong><small>{personas[choice].summary}</small></span>{mode === choice && <CheckIcon size={15} className="selected-lens" />}</button>; })}
                      {customPersonas.length > 0 && <span className="lens-menu-label persona-menu-label">YOUR PERSONAS</span>}
                      {customPersonas.map((item) => <div className="custom-lens-row" key={item.id}>
                        <button className="lens-option" type="button" aria-pressed={custom?.id === item.id} onClick={() => pickLens({ mode: "custom", personaId: item.id })}><span className="tile-icon"><UserRound size={16} /></span><span className="custom-lens-name"><strong>{item.label}</strong></span>{custom?.id === item.id && <CheckIcon size={15} className="selected-lens" />}</button>
                        <button type="button" className="icon-button" aria-label={`Edit ${item.label}`} title={`Edit ${item.label}`} onClick={() => openPersonaEditor(item)}><Pencil size={14} /></button>
                      </div>)}
                    </div>
                    <button type="button" className="new-persona" onClick={() => openPersonaEditor(null)}><Plus size={16} />Create persona</button>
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
    {panel && <div ref={reviewer} className="review-wrap" role={compactReview ? "dialog" : undefined} aria-modal={compactReview || undefined} aria-label={compactReview ? "Answer review" : undefined}><Review tab={tab} onTab={setTab} close={closeReview} document={document} sources={panelSources} activeSource={sourceId} openSource={openSource} loadSample={() => changeDocument(sample)} sampleName={sample.filename} remove={() => changeDocument(null)} live={live} lens={selected?.answer?.mode} lensLabel={selected ? roleLabel(selected.task) : undefined} pendingAnswer={Boolean(selected && !selected.answer && !selected.error)} answerId={(tab === "evidence" ? evidenceTurn : selected)?.answer?.id} state={selected?.state} evaluation={selected?.evaluation} decisions={selected?.decisions} decide={decide} recheck={() => { if (selected?.answer) void runCheck(selected.id, selected.task, selected.answer, selected.sources); }} /></div>}
    <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
    {tourOpen && !dialog && !menu && !left && !(panel && compactReview) && <GuidedTour examplesVisible={!turns.length && !exampleReady} checksVisible={Boolean(latestExpertTurn)} close={closeTour} />}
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
