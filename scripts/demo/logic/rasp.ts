import type { RaspEvent } from "../../../packages/shared/src/index.ts";

export type RaspActor = "cliente" | "googlebot" | "bot-python" | "scraper-disfarcado";

export const RASP_ACTORS: readonly RaspActor[] = ["cliente", "googlebot", "bot-python", "scraper-disfarcado"];

export interface SentRequest {
  actor: RaspActor;
  traceId: string;
  path: string;
  status: number;
}

export interface ActorTally {
  actor: RaspActor;
  requests: number;
  allowed: number;
  logged: number;
  blocked: number;
  threats: Record<string, number>;
}

/**
 * Placar por ator: 403 = bloqueado; 2xx com evento RASP no mesmo traceId = registrado
 * (suspeito, sem bloqueio); 2xx sem evento = permitido.
 */
export function tallyRasp(sent: SentRequest[], events: RaspEvent[]): ActorTally[] {
  const byTrace = new Map<string, RaspEvent[]>();
  for (const event of events) {
    const list = byTrace.get(event.traceId) ?? [];
    list.push(event);
    byTrace.set(event.traceId, list);
  }

  const tallies: ActorTally[] = [];
  for (const actor of RASP_ACTORS) {
    const mine = sent.filter((request) => request.actor === actor);
    if (mine.length === 0) continue;

    const tally: ActorTally = { actor, requests: mine.length, allowed: 0, logged: 0, blocked: 0, threats: {} };
    for (const request of mine) {
      const matched = byTrace.get(request.traceId) ?? [];
      for (const event of matched) {
        tally.threats[event.threatType] = (tally.threats[event.threatType] ?? 0) + 1;
      }
      if (request.status === 403) tally.blocked += 1;
      else if (matched.length > 0) tally.logged += 1;
      else tally.allowed += 1;
    }
    tallies.push(tally);
  }
  return tallies;
}

export function firstBlocked(sent: SentRequest[], actor: RaspActor): SentRequest | undefined {
  return sent.find((request) => request.actor === actor && request.status === 403);
}
