import { describe, expect, it } from "vitest";
import { createCleanup } from "./run.ts";

describe("createCleanup", () => {
  it("executa em ordem inversa e continua quando uma etapa falha", async () => {
    const order: number[] = [];
    const cleanup = createCleanup();
    cleanup.add(() => order.push(1));
    cleanup.add(() => {
      order.push(2);
      throw new Error("falhou");
    });
    cleanup.add(async () => {
      order.push(3);
    });

    await cleanup.run();
    expect(order).toEqual([3, 2, 1]);
  });

  it("não executa nada de novo numa segunda chamada", async () => {
    let count = 0;
    const cleanup = createCleanup();
    cleanup.add(() => count++);
    await cleanup.run();
    await cleanup.run();
    expect(count).toBe(1);
  });
});

describe("runDemo (processo real)", () => {
  it("sai com código 1 quando falha depois de chamadas HTTP", async () => {
    const { createServer } = await import("node:http");
    const { execFile } = await import("node:child_process");
    const { createRequire } = await import("node:module");
    const { fileURLToPath } = await import("node:url");

    const server = createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as import("node:net").AddressInfo;

    const tsxCli = createRequire(import.meta.url).resolve("tsx/cli");
    const fixture = fileURLToPath(new URL("./fixtures/fail-after-fetch.ts", import.meta.url));
    const code = await new Promise<number | null>((resolve) => {
      const child = execFile(process.execPath, [tsxCli, fixture], {
        env: { ...process.env, TRACEGUARD_API_URL: `http://127.0.0.1:${port}`, NO_COLOR: "1" },
      });
      child.on("exit", (exitCode) => resolve(exitCode));
    });
    await new Promise<void>((resolve) => server.close(() => resolve()));

    expect(code).toBe(1);
  }, 30_000);
});
