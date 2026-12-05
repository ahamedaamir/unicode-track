import { NextRequest, NextResponse } from "next/server";
import {
  processVoiceProjectAssistant,
  VoiceAssistantInput,
} from "@/services/ai/voice-project-assistant";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!message) {
      return NextResponse.json(
        { success: false, error: "Lecturer message or voice transcript is required." },
        { status: 400 }
      );
    }

    const input: VoiceAssistantInput = {
      message,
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
  } catch (error: any) {
    console.error("Error in voice-project-assistant API:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to process voice assistant command.",
      },
      { status: 500 }
    );
  }
}
