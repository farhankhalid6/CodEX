import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { executeRequest } from "./executor.js";
import { loadRuntimes } from "./runtimes.js";
import type { ExecuteRequest } from "./types.js";

const parsedPort = Number.parseInt(process.env.PORT ?? "3001", 10);
const PORT = Number.isFinite(parsedPort) ? parsedPort : 3001;
const TOKEN = process.env.RUNNER_API_TOKEN ?? "";
const MAX_BODY_BYTES = 1_000_000;
const MAX_ACTIVE = Math.max(1, Number.parseInt(process.env.RUNNER_MAX_ACTIVE ?? "4", 10));
const RATE_LIMIT = Math.max(1, Number.parseInt(process.env.RUNNER_RATE_LIMIT ?? "10", 10));
const RATE_WINDOW_MS = 60_000;
const startedAt = Date.now();

class HttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

const rateBuckets = new Map<string, number[]>();
let active = 0;

function send(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(payload);
}

function authorized(req: IncomingMessage): boolean {
  if (!TOKEN) return true;
  return req.headers.authorization === `Bearer ${TOKEN}`;
}

function clientKey(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? "unknown";
}

function allowRate(key: string): boolean {
  const now = Date.now();
  if (rateBuckets.size > 5_000) rateBuckets.clear();

  const recent = (rateBuckets.get(key) ?? []).filter((stamp) => now - stamp < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    rateBuckets.set(key, recent);
    return false;
  }

  recent.push(now);
  rateBuckets.set(key, recent);
  return true;
}

async function readBody(req: IncomingMessage): Promise<ExecuteRequest> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new HttpError("Request body is too large.", 413);
    chunks.push(buffer);
  }

  if (chunks.length === 0) return {};

  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError("Request body must be valid JSON.", 400);
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpError("Request body must be a JSON object.", 400);
  }

  return data as ExecuteRequest;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname === "/health") {
      send(res, 200, {
        ok: true,
        service: "codeshare-runner",
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1_000),
        active,
        maxActive: MAX_ACTIVE,
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/runtimes") {
      send(res, 200, await loadRuntimes());
      return;
    }

    if (req.method === "POST" && url.pathname === "/execute") {
      if (!authorized(req)) {
        req.resume();
        send(res, 401, { message: "Unauthorized runner request." });
        return;
      }

      if (active >= MAX_ACTIVE || !allowRate(clientKey(req))) {
        req.resume();
        send(res, 429, { message: "The runner is busy. Try again shortly." });
        return;
      }

      active += 1;
      try {
        const body = await readBody(req);
        const outcome = await executeRequest(body);
        send(res, outcome.status, outcome.body);
      } finally {
        active -= 1;
      }
      return;
    }

    req.resume();
    send(res, 404, { message: "Not found." });
  } catch (error) {
    if (error instanceof HttpError) {
      send(res, error.status, { message: error.message });
      return;
    }
    send(res, 500, { message: "Runner request failed." });
  }
});

function shutdown(): void {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

server.listen(PORT, () => {
  console.log(`codeshare-runner listening on ${PORT}`);
});
