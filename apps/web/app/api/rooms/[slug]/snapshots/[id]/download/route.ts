import { authenticateRoomRequest } from "@/lib/api-auth";
import { fetchSnapshotFromCos, isCosConfigured } from "@/lib/cos";
import { fail } from "@/lib/http";
import { getRoomBySlug } from "@/lib/room-queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ slug: string; id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const { slug, id } = await context.params;

  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Invalid snapshot id", 400);

  const room = await getRoomBySlug(slug);
  if (!room) return fail("Room not found", 404);

  const actor = await authenticateRoomRequest(request, room);
  if (!actor) return fail("Not allowed", 403);

  if (!isCosConfigured()) return fail("Snapshot object storage is not configured", 503);

  try {
    const body = await fetchSnapshotFromCos(slug, id);
    if (body === null) return fail("Snapshot object not found", 404);

    return new Response(body, {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${id}.json"`,
      },
    });
  } catch (error) {
    console.error(
      "[cos] failed to download snapshot:",
      error instanceof Error ? error.message : String(error),
    );
    return fail("Snapshot download failed", 502);
  }
}
