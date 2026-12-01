// Fixture de teste: runDemo que faz chamadas HTTP (keep-alive) e então falha com DemoError.
import { DemoError } from "../api.ts";
import { runDemo } from "../run.ts";

runDemo(async ({ api }) => {
  await api.get("/a");
  await api.get("/b");
  throw new DemoError("falha proposital", "dica");
});
