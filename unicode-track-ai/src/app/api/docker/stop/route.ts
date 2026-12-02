import { NextRequest, NextResponse } from "next/server";
import { stopSandboxContainer } from "@/lib/sandbox/docker";

const globalCleanupMap: Map<string, () => Promise<void>> =
  (globalThis as any).__unicodeTrackContainerCleanups ||
  ((globalThis as any).__unicodeTrackContainerCleanups = new Map());

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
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
