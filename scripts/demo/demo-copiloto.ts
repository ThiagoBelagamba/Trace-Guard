/**
 * pnpm demo:copiloto [traceId] — "O agente investiga um ataque já registrado"
 *
 * Um cliente MCP (como faria um agente de IA) conversa com o TraceGuard, escolhe o bloqueio
 * RASP mais recente e pede a investigação. O diagnóstico devolvido (com o LLM, se configurado)
 * é comparado lado a lado com o Motor Causal determinístico: o LLM reescreve a redação,
 * mas veredito, severidade e causa raiz ficam travados.
 */
import { synthesizeTraceInsight } from "../../apps/backend/src/traces/insight.ts";
import type { RaspEvent, TraceInsight } from "../../packages/shared/src/index.ts";
import { DemoError, preflight } from "./lib/api.ts";
import { runDemo, type DemoContext } from "./lib/run.ts";
import {
  compareLockedFields,
  LLM_START_HINT,
  parseInvestigateResult,
  pickTarget,
  sourceKind,
  sourceLabel,
} from "./logic/copiloto.ts";

const WIDTH = 88;

function wrap(text: string, indent = ""): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && (line + " " + word).length > WIDTH - indent.length) {
      lines.push(indent + line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(indent + line);
  return lines;
}

async function demo({ env, api, narrator, args }: DemoContext): Promise<void> {
  narrator.title(
    "TraceGuard · Copiloto Forense via MCP",
    "Um agente de IA investiga um ataque já registrado — o LLM redige, o Motor Causal decide"
  );

  await preflight([{ name: "Backend TraceGuard", url: `${env.apiUrl}/health`, hint: "Suba o backend com: pnpm dev" }]);

  // 1. Handshake MCP
  narrator.step("Agente conecta ao servidor MCP do TraceGuard (JSON-RPC 2.0 em POST /api/v1/mcp)");
  const init = await api.mcp<{ protocolVersion: string; serverInfo: { name: string; version?: string } }>(
    "initialize",
    { protocolVersion: "2025-06-18", clientInfo: { name: "demo-banca", version: "1.0.0" }, capabilities: {} }
  );
  narrator.ok(`Servidor ${init.serverInfo.name} · protocolo ${init.protocolVersion}`);

  const { tools } = await api.mcp<{ tools: Array<{ name: string }> }>("tools/list");
  narrator.info(`Ferramentas expostas ao agente: ${tools.map((t) => t.name).join(", ")}`);

  // 2. Escolha do alvo
  narrator.step("Agente pergunta: quais ameaças o RASP registrou?");
  const threats = await api.mcp<{ content: Array<{ text: string }> }>("tools/call", {
    name: "list_security_threats",
    arguments: { limit: 20 },
  });
  const { events } = JSON.parse(threats.content[0]?.text ?? "{}") as { events?: RaspEvent[] };
  const target = pickTarget(events ?? [], args[0]);
  if (!target) {
    throw new DemoError("Nenhum evento RASP registrado ainda", "Rode antes: pnpm demo:rasp (ou passe um traceId: pnpm demo:copiloto <traceId>)");
  }
  const chosen = (events ?? []).find((e) => e.traceId === target);
  narrator.info(`${(events ?? []).length} eventos recentes`);
  narrator.ok(
    args[0]
      ? `Alvo informado: ${target}`
      : `Alvo: ${chosen?.action === "blocked" ? "bloqueio" : "evento"} mais recente — ${chosen?.threatType ?? "?"} em ${chosen?.method ?? ""} ${chosen?.path ?? ""} (${chosen?.clientIp ?? "?"})`
  );

  // 3. Investigação
  narrator.step("Agente chama investigate_trace");
  narrator.info("Com LLM local a resposta pode levar de 10 a 30 s…");
  const started = Date.now();
  const raw = await api.mcp<unknown>("tools/call", { name: "investigate_trace", arguments: { traceId: target } });
  const elapsedS = ((Date.now() - started) / 1000).toFixed(1);
  const { trace, insight } = parseInvestigateResult(raw);
  const kind = sourceKind(insight);
  narrator.ok(`Diagnóstico recebido em ${elapsedS} s · fonte: ${sourceLabel(insight)}`);

  // 4. Comparação
  const heuristic: TraceInsight = synthesizeTraceInsight(trace);
  const locked = compareLockedFields(heuristic, insight);

  narrator.step("Travado pelo Motor Causal — o LLM não pode mudar");
  for (const field of locked) {
    if (field.equal) narrator.ok(`${field.label.padEnd(25)} ${field.heuristic}`);
    else narrator.warn(`${field.label.padEnd(25)} heurístico: ${field.heuristic} · devolvido: ${field.llm}`);
  }
  const allEqual = locked.every((f) => f.equal);
  narrator.info(
    allEqual
      ? "Idêntico nas duas versões: o veredito é do Motor Causal, não do modelo."
      : "Divergência detectada nos campos acima (o trace mudou entre as duas leituras?)."
  );

  narrator.step(kind === "llm" ? "Redação — Heurístico × LLM" : "Redação do diagnóstico");
  const block = (title: string, source: TraceInsight) => {
    narrator.info(`── ${title} ──`);
    for (const l of wrap(`Título: ${source.headline}`)) narrator.info(l);
    for (const l of wrap(`Narrativa: ${source.narrative}`)) narrator.info(l);
    narrator.info("Recomendações:");
    for (const r of source.recommendations) for (const l of wrap(`• ${r}`, "  ")) narrator.info(l);
  };
  block("Heurístico (Motor Causal)", heuristic);
  if (kind === "llm") {
    narrator.info("");
    block(`LLM (${insight.model ?? "?"})`, insight);
  } else if (kind === "fallback") {
    narrator.warn(`O LLM falhou (${sourceLabel(insight)}); o produto caiu para o determinístico — o diagnóstico nunca fica sem resposta.`);
  } else {
    narrator.warn("Backend sem LLM configurado: só o diagnóstico determinístico está disponível.");
    narrator.info(`Para a comparação, reinicie o backend com: ${LLM_START_HINT}`);
  }

  narrator.summary([
    ["Fonte da redação", sourceLabel(insight)],
    ["Tempo de resposta", `${elapsedS} s`],
    ["Campos travados idênticos", `${locked.filter((f) => f.equal).length}/${locked.length}`],
  ]);
  narrator.traces([{ label: "Trace investigado", traceId: target }]);
  narrator.look("abra este trace e o Copiloto Forense mostra o mesmo diagnóstico");
}

runDemo(demo);
