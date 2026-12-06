import { NextRequest, NextResponse } from "next/server";
import {
  generateStructuredMarksReport,
  MarksPdfProjectInput,
} from "@/services/ai/marks-report";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (!body || typeof body.projectTitle !== "string" || !Array.isArray(body.targets)) {
      return NextResponse.json(
        { success: false, error: "Invalid marks report payload." },
        { status: 400 }
      );
    }

    const input: MarksPdfProjectInput = {
      projectTitle: body.projectTitle.trim(),
      courseCode: String(body.courseCode || "").trim(),
      courseName: typeof body.courseName === "string" ? body.courseName.trim() : undefined,
      batch: String(body.batch || "").trim(),
      projectType: body.projectType === "individual" ? "individual" : "group",
      scope: body.scope === "single" ? "single" : "project",
      isFinalized: Boolean(body.isFinalized),
      lecturerName: typeof body.lecturerName === "string" ? body.lecturerName.trim() : undefined,
      targets: body.targets,
    };

    const report = await generateStructuredMarksReport(input);

    return NextResponse.json({
      success: true,
      report,
    });
  } catch (error: unknown) {
    console.error("Error generating structured marks report:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Failed to generate structured marks report.",
      },
      { status: 500 }
    );
  }
}
