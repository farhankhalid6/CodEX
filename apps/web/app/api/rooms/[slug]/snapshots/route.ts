import { snapshotSchema, SNAPSHOT_KEEP_PER_ROOM } from "@codeshare/shared";
import { authenticateRoomRequest } from "@/lib/api-auth";
import { uploadSnapshotToCos } from "@/lib/cos";
import { fail, json, parseJson } from "@/lib/http";
import { getRoomBySlug } from "@/lib/room-queries";
import { canEdit } from "@/lib/rooms";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const room = await getRoomBySlug(slug);
  if (!room) return fail("Room not found", 404);

  const actor = await authenticateRoomRequest(request, room);
  if (!actor) return fail("Not allowed", 403);

  const { data, error } = await supabaseAdmin()
    .from("snapshots")
    .select("id, label, content_text, created_at")
    .eq("room_id", slug)
    .order("created_at", { ascending: false })
    .limit(60);

  if (error) return fail(error.message, 500);

  return json({
    ok: true,
    snapshots: (data ?? []).map((row) => ({
      id: row.id,
      label: row.label,
      createdAt: row.created_at,
      chars: typeof row.content_text === "string" ? row.content_text.length : 0,
    })),
  });
}

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const room = await getRoomBySlug(slug);
  if (!room) return fail("Room not found", 404);

  const actor = await authenticateRoomRequest(request, room);
  if (!actor) return fail("Not allowed", 403);
  if (!canEdit(actor.role)) return fail("Read-only links cannot save versions", 403);

  const parsed = await parseJson(request, snapshotSchema);
  if (!parsed.ok) return parsed.response;

  if (parsed.data.stateBase64.length % 4 !== 0 || !BASE64_PATTERN.test(parsed.data.stateBase64)) {
    return fail("Snapshot state is not valid base64", 422);
  }

  const admin = supabaseAdmin();

  const { data: snapshotId, error: insertError } = await admin.rpc("create_snapshot", {
    p_room: slug,
    p_created_by: actor.userId,
    p_label: parsed.data.label ?? null,
    p_content: parsed.data.contentText,
    p_state_b64: parsed.data.stateBase64,
  });

  if (insertError) return fail(insertError.message, 500);

  // COS is optional: skip silently when unconfigured, and never fail the
  // Supabase-backed snapshot when the mirror upload fails.
  let cosKey: string | null = null;
  try {
    cosKey = await uploadSnapshotToCos(slug, {
      id: String(snapshotId),
      room: slug,
      label: parsed.data.label ?? null,
      contentText: parsed.data.contentText,
      stateBase64: parsed.data.stateBase64,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      "[cos] failed to mirror snapshot:",
      error instanceof Error ? error.message : String(error),
    );
  }

  // Keep the newest N snapshots for this room.
  const { data: extra } = await admin
    .from("snapshots")
    .select("id")
    .eq("room_id", slug)
    .order("created_at", { ascending: false })
    .range(SNAPSHOT_KEEP_PER_ROOM, SNAPSHOT_KEEP_PER_ROOM + 200);

  if (extra && extra.length > 0) {
    await admin
      .from("snapshots")
      .delete()
      .in(
        "id",
        extra.map((row) => row.id),
      );
  }

  return json({ ok: true, snapshotId, cosStored: cosKey !== null, cosKey }, { status: 201 });
}
