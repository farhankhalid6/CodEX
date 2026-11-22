import { z } from "zod";
import { authenticateRoomRequest } from "@/lib/api-auth";
import { clientIp, fail, hashIp, json, parseJson } from "@/lib/http";
import { getRoomBySlug } from "@/lib/room-queries";
import { runnerLanguageFor } from "@/lib/runtime-catalog";
import { MAX_RUN_CHARS, RunnerError, allowRun, runSource } from "@/lib/run-code";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const runSchema = z.object({
  roomId: z.string().min(1).max(200),
  language: z.string().min(1).max(40),
  code: z.string().min(1).max(MAX_RUN_CHARS),
  stdin: z.string().max(10_000).optional(),
  packages: z.array(z.string().min(1).max(80)).max(12).optional(),
});

export async function POST(request: Request) {
  const parsed = await parseJson(request, runSchema);
  if (!parsed.ok) return parsed.response;

  const input = parsed.data;
  const language = runnerLanguageFor(input.language);

  if (!language) {
    return fail(`Running ${input.language} is not supported in the console yet`, 400);
  }

  const room = await getRoomBySlug(input.roomId);
  if (!room) return fail("Room not found", 404);

  const actor = await authenticateRoomRequest(request, room);
  if (!actor) return fail("Not allowed", 403);

  if (!allowRun(`${actor.sub}:${hashIp(clientIp(request))}`)) {
    return fail("Too many runs. Wait a minute and try again.", 429);
  }

  try {
    const result = await runSource(input);
    return json(result);
  } catch (error) {
    if (error instanceof RunnerError) return fail(error.message, error.status);

    const aborted = error instanceof Error && error.name === "AbortError";
    return fail(
      aborted ? "The code runner timed out" : "Could not reach the code runner",
      aborted ? 504 : 502,
    );
  }
}
