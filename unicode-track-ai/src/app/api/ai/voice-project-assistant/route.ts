import { NextRequest, NextResponse } from "next/server";
import {
  processVoiceProjectAssistant,
  VoiceAssistantInput,
} from "@/services/ai/voice-project-assistant";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const audioBase64 = typeof body?.audioBase64 === "string" ? body.audioBase64.trim() : "";
    const audioMimeType =
      typeof body?.audioMimeType === "string" && body.audioMimeType.trim()
        ? body.audioMimeType.trim()
        : "audio/webm";
    const draftTranscript =
      typeof body?.draftTranscript === "string" ? body.draftTranscript.trim() : undefined;

    if (!message && !audioBase64) {
      return NextResponse.json(
        { success: false, error: "Lecturer message or voice audio is required." },
        { status: 400 }
      );
    }

    const input: VoiceAssistantInput = {
      message,
      audioBase64: audioBase64 || undefined,
      audioMimeType: audioBase64 ? audioMimeType : undefined,
      draftTranscript,
      conversationHistory: Array.isArray(body?.conversationHistory)
        ? body.conversationHistory
        : [],
      currentFormData: body?.currentFormData || {
        title: "",
        dept: "",
        batch: "",
        course: "",
        type: "group",
        from: "",
        to: "",
        reqs: [],
        deliverables: {
          proposal: { on: false, f: "", t: "" },
          repo: { on: true, f: "", t: "" },
          er: { on: false, f: "", t: "" },
          report: { on: false, f: "", t: "" },
        },
      },
      availableDepartments: Array.isArray(body?.availableDepartments)
        ? body.availableDepartments
        : [],
      availableBatches: Array.isArray(body?.availableBatches)
        ? body.availableBatches
        : ["1.1", "1.2", "2.1", "2.2", "3.1", "3.2", "4.1", "4.2"],
      availableCourses: Array.isArray(body?.availableCourses)
        ? body.availableCourses
        : [],
      currentStep: Number(body?.currentStep) || 0,
      currentDateIso: typeof body?.currentDateIso === "string" ? body.currentDateIso : new Date().toISOString(),
    };

    const result = await processVoiceProjectAssistant(input);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    console.error("Error in voice-project-assistant API:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to process voice assistant command.",
      },
      { status: 500 }
    );
  }
}
