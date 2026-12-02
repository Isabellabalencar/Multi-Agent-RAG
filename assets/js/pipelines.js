/**
 * Definição das 5 etapas do projeto. Cada etapa reproduz o Program.cs da
 * pasta correspondente em dotnet/, emitindo eventos para a interface.
 *
 * Eventos: step | agent | round | final
 */
import { KnowledgeBase, RagAgent, review, formatResults } from "./rag.js";

export const AGENTS = [
  {
    id: "financial",
    name: "Financial Agent",
    label: "Financeiro",
    file: "financial.txt",
    instructions: "Avalia custos e receitas.",
  },
  {
    id: "legal",
    name: "Legal Agent",
    label: "Jurídico",
    file: "legal.txt",
    instructions: "Avalia requisitos e riscos jurídicos.",
  },
  {
    id: "strategic",
    name: "Strategic Agent",
    label: "Estratégico",
    file: "strategic.txt",
    instructions: "Avalia oportunidades e estratégia.",
  },
  {
    id: "technology",
    name: "Technology Agent",
    label: "Tecnologia",
    file: "technology.txt",
    instructions: "Avalia infraestrutura, alojamento e segurança.",
  },
];

const FIN = "Financial Agent";
const LEG = "Legal Agent";
const STR = "Strategic Agent";
const TECH = "Technology Agent";

const DEBATE_ROUNDS = 3;

/** Corre um agente emitindo o estado para a interface. */
async function runAgent(ctx, agent, extra = "", revised = false) {
  ctx.emit({ type: "agent", name: agent.name, state: "running", revised });
  const result = await agent.analyze(ctx.question, extra);
  ctx.emit({ type: "agent", name: agent.name, state: "done", result, revised });
  return result;
}

/** Debate: o agente estratégico propõe, o crítico contesta, N rondas. */
async function debate(ctx, proposer, proposal, evidence, labelOfPrevious) {
  const rounds = ctx.debateRounds;
  for (let round = 1; round <= rounds; round++) {
    ctx.emit({ type: "step", text: `Debate: ronda ${round} de ${rounds}` });
    const criticism = await review(
      ctx.client, ctx.question, evidence, proposal.analysis
    );
    proposal = await proposer.analyze(
      ctx.question,
      `${labelOfPrevious}:\n${proposal.analysis}\n` +
        `Revisão crítica:\n${criticism}\n${evidence}`
    );
    ctx.emit({ type: "round", round, criticism, proposal: proposal.analysis });
  }
  return proposal;
}

async function finalReview(ctx, evidence, proposal) {
  ctx.emit({ type: "step", text: "A elaborar a recomendação final" });
  const text = await review(ctx.client, ctx.question, evidence, proposal);
  ctx.emit({ type: "final", text });
  return text;
}

export const STAGES = [
  {
    id: 1,
    folder: "01_Workshop",
    title: "Workshop",
    summary: "Três agentes em paralelo e um revisor crítico.",
    agents: ["financial", "legal", "strategic"],
    flow: ["Agentes em paralelo", "Revisão crítica"],
    async run(ctx) {
      ctx.emit({ type: "step", text: "Agentes a analisar em paralelo" });
      const results = await Promise.all(
        ctx.agents.map((a) => runAgent(ctx, a))
      );
      const evidence = formatResults(results);
      return finalReview(ctx, evidence, evidence);
    },
  },
  {
    id: 2,
    folder: "02_Novo_Agente",
    title: "Novo agente",
    summary: "Junta o Technology Agent aos restantes.",
    agents: ["financial", "legal", "strategic", "technology"],
    flow: ["4 agentes em paralelo", "Revisão crítica"],
    async run(ctx) {
      ctx.emit({ type: "step", text: "Agentes a analisar em paralelo" });
      const results = await Promise.all(
        ctx.agents.map((a) => runAgent(ctx, a))
      );
      const evidence = formatResults(results);
      return finalReview(ctx, evidence, evidence);
    },
  },
  {
    id: 3,
    folder: "03_Comunicacao",
    title: "Comunicação",
    summary: "O agente financeiro recebe a análise jurídica antes de responder.",
    agents: ["financial", "legal", "strategic", "technology"],
    flow: ["Jurídico, Estratégico e Tecnologia", "Financeiro (com contexto jurídico)", "Revisão crítica"],
    async run(ctx) {
      ctx.emit({ type: "step", text: "Agentes independentes a analisar em paralelo" });
      const independent = await Promise.all(
        ctx.agents.filter((a) => a.name !== FIN).map((a) => runAgent(ctx, a))
      );
      const legal = independent.find((r) => r.agent === LEG);

      ctx.emit({ type: "step", text: "Financeiro a analisar com o contexto jurídico" });
      const financial = await runAgent(
        ctx, ctx.byName(FIN), formatResults([legal])
      );

      const evidence = formatResults([...independent, financial]);
      return finalReview(ctx, evidence, evidence);
    },
  },
  {
    id: 4,
    folder: "04_Debate",
    title: "Debate",
    summary: "O agente estratégico propõe e o crítico contesta durante 3 rondas.",
    agents: ["financial", "legal", "strategic", "technology"],
    flow: ["Análises com dependência", "3 rondas de debate", "Revisão crítica"],
    async run(ctx) {
      ctx.emit({ type: "step", text: "Agentes independentes a analisar em paralelo" });
      const independent = await Promise.all(
        ctx.agents.filter((a) => a.name !== FIN).map((a) => runAgent(ctx, a))
      );
      const legal = independent.find((r) => r.agent === LEG);

      ctx.emit({ type: "step", text: "Financeiro a analisar com o contexto jurídico" });
      const financial = await runAgent(
        ctx, ctx.byName(FIN), formatResults([legal])
      );

      let results = [...independent, financial];
      const debateEvidence = formatResults(results);
      const proposer = ctx.byName(STR);
      let proposal = results.find((r) => r.agent === STR);

      proposal = await debate(
        ctx, proposer, proposal, debateEvidence, "Proposta anterior"
      );

      results = results.map((r) => (r.agent === STR ? proposal : r));
      const evidence = formatResults(results);
      return finalReview(ctx, evidence, evidence);
    },
  },
  {
    id: 5,
    folder: "05_Desafio_Final",
    title: "Desafio final",
    summary: "Dependências jurídicas e técnicas, finanças revistas e debate.",
    agents: ["financial", "legal", "strategic", "technology"],
    flow: ["Análise inicial", "Finanças revistas", "3 rondas de debate", "Revisão final"],
    async run(ctx) {
      ctx.emit({ type: "step", text: "Análise inicial dos 4 agentes em paralelo" });
      const initial = await Promise.all(
        ctx.agents.map((a) => runAgent(ctx, a))
      );

      const dependencies = formatResults(
        initial.filter((r) => r.agent === LEG || r.agent === TECH)
      );
      ctx.emit({
        type: "step",
        text: "Financeiro a rever a análise com contexto jurídico e técnico",
      });
      const revisedFinance = await runAgent(
        ctx, ctx.byName(FIN), dependencies, true
      );

      const results = initial.map((r) => (r.agent === FIN ? revisedFinance : r));
      const evidence = formatResults(results);
      let proposal = results.find((r) => r.agent === STR);

      proposal = await debate(
        ctx, ctx.byName(STR), proposal, evidence, "Proposta anterior"
      );

      return finalReview(ctx, evidence, proposal.analysis);
    },
  },
];

/**
 * Cria agentes e bases de conhecimento e executa uma etapa.
 * @param {object} opts
 * @param {object} opts.stage      Entrada de STAGES.
 * @param {object} opts.client     OpenAIClient.
 * @param {object} opts.documents  { "financial.txt": "texto", ... }
 * @param {string} opts.question   Pergunta do utilizador.
 * @param {(e: object) => void} opts.emit  Callback de eventos.
 * @param {number} [opts.debateRounds=3]   Rondas de debate (etapas 4 e 5); menos rondas, menos custo.
 */
export async function runStage({
  stage,
  client,
  documents,
  question,
  emit,
  debateRounds = DEBATE_ROUNDS,
}) {
  emit({ type: "step", text: "A indexar as bases de conhecimento" });
  const agents = await Promise.all(
    AGENTS.filter((a) => stage.agents.includes(a.id)).map(async (cfg) => {
      const kb = new KnowledgeBase(client);
      await kb.load(cfg.file, documents[cfg.file]);
      return new RagAgent(cfg.name, cfg.instructions, kb, client);
    })
  );
  const ctx = {
    client,
    question,
    emit,
    debateRounds,
    agents,
    byName: (name) => agents.find((a) => a.name === name),
  };
  return stage.run(ctx);
}
