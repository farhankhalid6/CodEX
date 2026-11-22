import { z } from "zod";
import { authenticateRoomRequest } from "@/lib/api-auth";
import { clientIp, fail, hashIp, json, parseJson } from "@/lib/http";
import { getRoomBySlug } from "@/lib/room-queries";
import { MAX_RUN_CHARS, allowRun, prepareSource, runtimeFor, truncate } from "@/lib/run-code";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const runSchema = z.object({
  roomId: z.string().min(1).max(200),
  language: z.string().min(1).max(40),
  code: z.string().min(1).max(MAX_RUN_CHARS),
  stdin: z.string().max(10_000).optional(),
});

interface WandboxResponse {
  status?: string;
  signal?: string;
  compiler_output?: string;
  compiler_error?: string;
  compiler_message?: string;
  program_output?: string;
  program_error?: string;
  program_message?: string;
  message?: string;
}

export async function POST(request: Request) {
  const parsed = await parseJson(request, runSchema);
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  const runtime = runtimeFor(input.language);

  if (!runtime) {
    return fail(`Running ${input.language} is not supported in the console yet`, 400);
  }

  const room = await getRoomBySlug(input.roomId);
  if (!room) return fail("Room not found", 404);

  const actor = await authenticateRoomRequest(request, room);
  if (!actor) return fail("Not allowed", 403);

  if (!allowRun(`${actor.sub}:${hashIp(clientIp(request))}`)) {
    return fail("Too many runs. Wait a minute and try again.", 429);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  const prepared = prepareSource(input.language, input.code);

  try {
    const response = await fetch("https://wandbox.org/api/compile.json", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "CodEX-console/1.0",
      },
      body: JSON.stringify({
        compiler: runtime.id,
        code: prepared.code,
        stdin: input.stdin ?? "",
      }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => ({}))) as WandboxResponse;

    if (!response.ok) {
      return fail(
        data.message ??
          (response.status === 429
            ? "The shared code runner is busy. Try again in a few seconds."
            : `The code runner rejected the request (${response.status})`),
        response.status === 429 ? 429 : 502,
      );
    }

    const stdout = truncate(data.program_output ?? "");
    const stderr = truncate(data.program_error ?? "");
    const exitCode = Number.parseInt(data.status ?? "", 10);
    const compileOutput = truncate(
      data.compiler_error ||
        (exitCode !== 0 && !data.program_output && data.compiler_message
          ? data.compiler_message
          : ""),
    );

    return json({
      ok: true,
      stdout,
      stderr,
      output: truncate(data.program_message || [stdout, stderr].filter(Boolean).join("\n")),
      exitCode: Number.isFinite(exitCode) ? exitCode : null,
      signal: data.signal || null,
      compileOutput,
      language: runtime.label,
      version: runtime.version,
      note: prepared.note,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return fail(
      aborted ? "The code runner timed out" : "Could not reach the code runner",
      aborted ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
  }
}
