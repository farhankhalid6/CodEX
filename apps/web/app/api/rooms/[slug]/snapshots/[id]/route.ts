import { authenticateRoomRequest } from "@/lib/api-auth";
import { fail, json } from "@/lib/http";
import { getRoomBySlug } from "@/lib/room-queries";
import { supabaseAdmin } from "@/lib/supabase/admin";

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

  const { data, error } = await supabaseAdmin().rpc("get_snapshot", {
    p_room: slug,
    p_id: id,
  });

  if (error) return fail(error.message, 500);

  const row = (Array.isArray(data) ? data[0] : data) as
    | {
        id: string;
        label: string | null;
        content_text: string;
        state_b64: string;
        created_at: string;
      }
    | undefined;

  if (!row) return fail("Snapshot not found", 404);

  return json({
    ok: true,
    snapshot: {
      id: row.id,
      label: row.label,
      contentText: row.content_text,
      stateBase64: row.state_b64,
      createdAt: row.created_at,
    },
  });
}
