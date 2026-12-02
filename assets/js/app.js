import { OpenAIClient } from "./rag.js";
import { AGENTS, STAGES, runStage } from "./pipelines.js";
import { renderMarkdown } from "./markdown.js";

const $ = (id) => document.getElementById(id);
const els = {
  key: $("api-key"),
  messages: $("messages"),
  form: $("form"),
  question: $("question"),
  send: $("send"),
  sample: $("sample"),
};

const KEY_STORAGE = "multiagentrag.apikey";
const STAGE = STAGES[STAGES.length - 1]; // pipeline completo (etapa 5)
const DEBATE_ROUNDS = 1; // 1 ronda = 8 chamadas por pergunta (3 rondas = 12)

let documents = null;
let busy = false;

/* ---------- Mensagens ---------- */

function addMessage(role, html, { plain = false } = {}) {
  const msg = document.createElement("div");
  msg.className = `msg ${role === "error" ? "bot error" : role}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble prose";
  if (plain) bubble.textContent = html;
  else bubble.innerHTML = html;
  msg.append(bubble);
  els.messages.append(msg);
  scrollToEnd();
  return { msg, bubble };
}

function addProgress() {
  const { msg, bubble } = addMessage(
    "bot",
    `<div class="progress"><span class="spinner"></span><span class="progress-text">A preparar…</span></div>`
  );
  const text = bubble.querySelector(".progress-text");
  return { msg, bubble, set: (t) => (text.textContent = t + "…") };
}

function scrollToEnd() {
  els.messages.scrollTop = els.messages.scrollHeight;
}

/* ---------- Dados ---------- */

async function loadDocuments() {
  if (documents) return documents;
  const entries = await Promise.all(
    AGENTS.map(async (a) => {
      const res = await fetch(`data/${a.file}`);
      if (!res.ok) throw new Error(`Não foi possível carregar data/${a.file}`);
      return [a.file, await res.text()];
    })
  );
  documents = Object.fromEntries(entries);
  return documents;
}

/* ---------- Envio ---------- */

function setBusy(value) {
  busy = value;
  els.send.disabled = value;
  els.question.disabled = value;
}

function friendlyError(err) {
  if (/401/.test(err.message)) return `${err.message}. Verifique se a chave está correta.`;
  if (/Failed to fetch|NetworkError/i.test(err.message))
    return "Não foi possível contactar a OpenAI. Verifique a ligação à Internet.";
  return err.message;
}

async function ask(question) {
  const apiKey = els.key.value.trim();
  if (!apiKey) {
    addMessage("error", "Introduza primeiro a chave da API OpenAI no campo do topo.", { plain: true });
    els.key.focus();
    return;
  }
  sessionStorage.setItem(KEY_STORAGE, apiKey);

  addMessage("user", question, { plain: true });
  setBusy(true);
  const progress = addProgress();

  try {
    const docs = await loadDocuments();
    const client = new OpenAIClient(apiKey);
    let finalText = "";
    await runStage({
      stage: STAGE,
      client,
      documents: docs,
      question,
      debateRounds: DEBATE_ROUNDS,
      emit: (e) => {
        if (e.type === "step") progress.set(e.text);
        else if (e.type === "final") finalText = e.text;
      },
    });
    progress.msg.remove();
    addMessage("bot", renderMarkdown(finalText));
  } catch (err) {
    console.error(err);
    progress.msg.remove();
    addMessage("error", friendlyError(err), { plain: true });
  } finally {
    setBusy(false);
    els.question.focus();
  }
}

function submit() {
  const question = els.question.value.trim();
  if (!question || busy) return;
  els.question.value = "";
  autosize();
  ask(question);
}

function autosize() {
  els.question.style.height = "auto";
  els.question.style.height = `${Math.min(els.question.scrollHeight, 160)}px`;
}

/* ---------- Inicialização ---------- */

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  submit();
});
els.question.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    submit();
  }
});
els.question.addEventListener("input", autosize);
els.sample.addEventListener("click", () => {
  els.question.value = els.sample.textContent;
  submit();
});

els.key.value = sessionStorage.getItem(KEY_STORAGE) || "";
els.question.focus();
