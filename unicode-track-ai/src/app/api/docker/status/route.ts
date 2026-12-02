import { NextResponse } from "next/server";
import { checkLocalDockerStatus } from "@/lib/sandbox/docker";

export async function GET() {
  const status = await checkLocalDockerStatus();
  return NextResponse.json(status);
}
