import { NextRequest, NextResponse } from "next/server";
import { cleanupOldEvalContainers, stopSandboxContainer } from "@/lib/sandbox/docker";

const globalCleanupMap: Map<string, () => Promise<void>> =
  (globalThis as any).__unicodeTrackContainerCleanups ||
  ((globalThis as any).__unicodeTrackContainerCleanups = new Map());

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));

    if (body?.stopAll) {
      await cleanupOldEvalContainers();
      const pending = Array.from(globalCleanupMap.entries());
      globalCleanupMap.clear();
      await Promise.allSettled(pending.map(([, cleanup]) => cleanup()));
      return NextResponse.json({ success: true, stoppedAll: true });
    }

    const containerId = String(body?.containerId || "").trim();
    if (!containerId) {
      return NextResponse.json({ success: false, error: "containerId is required." }, { status: 400 });
    }

    const stopped = await stopSandboxContainer(containerId);
    const cleanup = globalCleanupMap.get(containerId);
    if (cleanup) {
      globalCleanupMap.delete(containerId);
      await cleanup();
    }

    return NextResponse.json({ success: true, stopped });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to stop Docker container." },
      { status: 500 }
    );
  }
}
