import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { OpenAIClient, similarity } from "../assets/js/rag.js";
import { AGENTS, STAGES, runStage } from "../assets/js/pipelines.js";
import { renderMarkdown } from "../assets/js/markdown.js";

const documents = Object.fromEntries(
  AGENTS.map((a) => [a.file, readFileSync(new URL(`../data/${a.file}`, import.meta.url), "utf8")])
);

/** API simulada: embeddings determinísticos e respostas de chat identificáveis. */
function mockFetch() {
  const calls = { chat: 0, embeddings: 0 };
  const impl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.endsWith("/embeddings")) {
      calls.embeddings++;
      const v = new Array(16).fill(0);
      for (const ch of body.input) v[ch.charCodeAt(0) % 16] += 1;
      return Response.json({ data: [{ embedding: v }] });
    }
    calls.chat++;
    const system = body.messages[0].content;
    return Response.json({
      choices: [{ message: { content: `resposta de: ${system.slice(0, 22)}` } }],
    });
  };
  return { impl, calls };
}

async function run(stage) {
  const { impl, calls } = mockFetch();
  const client = new OpenAIClient("sk-test", impl);
  const events = [];
  await runStage({
    stage,
    client,
    documents,
    question: "Devemos lançar?",
    emit: (e) => events.push(e),
  });
  return { events, calls };
}

// Chamadas de chat esperadas por etapa (análises + críticas + revisões).
const EXPECTED_CHAT_CALLS = { 1: 4, 2: 5, 3: 5, 4: 11, 5: 12 };

for (const stage of STAGES) {
  test(`etapa ${stage.id} (${stage.title})`, async () => {
    const { events, calls } = await run(stage);

    assert.equal(calls.chat, EXPECTED_CHAT_CALLS[stage.id], "nº de chamadas de chat");

    const done = events.filter((e) => e.type === "agent" && e.state === "done");
    const doneNames = new Set(done.map((e) => e.name));
    for (const id of stage.agents) {
      const cfg = AGENTS.find((a) => a.id === id);
      assert.ok(doneNames.has(cfg.name), `${cfg.name} deveria concluir`);
    }

    assert.equal(events.filter((e) => e.type === "final").length, 1);
    assert.equal(events.at(-1).type, "final");

    const rounds = events.filter((e) => e.type === "round").length;
    assert.equal(rounds, stage.id >= 4 ? 3 : 0, "rondas de debate");
  });
}

test("etapa 5: o financeiro é revisto depois de jurídico e tecnologia", async () => {
  const { events } = await run(STAGES[4]);
  const idx = (pred) => events.findIndex(pred);
  const legalDone = idx((e) => e.type === "agent" && e.name === "Legal Agent" && e.state === "done");
  const techDone = idx((e) => e.type === "agent" && e.name === "Technology Agent" && e.state === "done");
  const revised = idx((e) => e.type === "agent" && e.name === "Financial Agent" && e.revised && e.state === "running");
  assert.ok(revised > legalDone && revised > techDone);
});

test("etapa 5 com 1 ronda de debate faz 8 chamadas de chat", async () => {
  const { impl, calls } = mockFetch();
  const client = new OpenAIClient("sk-test", impl);
  await runStage({
    stage: STAGES[4],
    client,
    documents,
    question: "Devemos lançar?",
    emit: () => {},
    debateRounds: 1,
  });
  assert.equal(calls.chat, 8);
});

test("etapa 3: o financeiro só corre depois do jurídico", async () => {
  const { events } = await run(STAGES[2]);
  const legalDone = events.findIndex((e) => e.type === "agent" && e.name === "Legal Agent" && e.state === "done");
  const finRunning = events.findIndex((e) => e.type === "agent" && e.name === "Financial Agent" && e.state === "running");
  assert.ok(finRunning > legalDone);
});

test("chave inválida devolve erro legível", async () => {
  const client = new OpenAIClient("sk-x", async () =>
    Response.json({ error: { message: "Incorrect API key" } }, { status: 401 })
  );
  await assert.rejects(client.chat([{ role: "user", content: "oi" }]), /OpenAI 401: Incorrect API key/);
});

test("similaridade do cosseno", () => {
  assert.equal(similarity([1, 0], [1, 0]), 1);
  assert.equal(similarity([1, 0], [0, 1]), 0);
  assert.equal(similarity([0, 0], [1, 1]), 0);
});

test("markdown escapa HTML e formata citações", () => {
  const html = renderMarkdown("**ok** <script>x</script> [legal.txt#chunk-2]\n- item");
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("<strong>ok</strong>"));
  assert.ok(html.includes('class="cite"'));
  assert.ok(html.includes("<li>item</li>"));
});
