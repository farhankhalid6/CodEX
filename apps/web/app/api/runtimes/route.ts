import { json } from "@/lib/http";
import { publicRunnerLanguages, type PistonRuntimeInfo } from "@/lib/runtime-catalog";
import { publicPackageCatalog } from "@/lib/runtime-packages";
import { loadPistonRuntimes } from "@/lib/run-code";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);

  let runtimes: PistonRuntimeInfo[] | null = null;
  try {
    runtimes = await loadPistonRuntimes(controller.signal);
  } catch {
    runtimes = null;
  } finally {
    clearTimeout(timer);
  }

  return json({
    ok: true,
    runner: "piston",
    languages: publicRunnerLanguages(runtimes),
    packages: publicPackageCatalog(),
    available: runtimes?.map(({ language, version }) => ({ language, version })) ?? null,
  });
}
