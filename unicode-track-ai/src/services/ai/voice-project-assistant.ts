import { callLiveGemini } from "./gemini-client";

export interface VoiceAssistantConversationMessage {
  role: "assistant" | "user";
  content: string;
}

export interface VoiceAssistantInput {
  message: string;
  conversationHistory: VoiceAssistantConversationMessage[];
  currentFormData: {
    title: string;
    dept: string;
    batch: string;
    course: string;
    type: "group" | "individual";
    from: string;
    to: string;
    reqs: Array<{ t: string; m: string }>;
    deliverables: {
      proposal: { on: boolean; f: string; t: string };
      repo: { on: boolean; f: string; t: string };
      er: { on: boolean; f: string; t: string };
      report: { on: boolean; f: string; t: string };
    };
  };
  availableDepartments: string[];
  availableBatches: string[];
  availableCourses: Array<{
    code: string;
    name: string;
    departmentName?: string;
    academicYear?: number;
    semester?: number;
  }>;
  currentStep: number;
  currentDateIso?: string;
}

export interface VoiceAssistantFieldUpdates {
  title?: string;
  dept?: string;
  batch?: string;
  course?: string;
  type?: "group" | "individual";
  from?: string; // YYYY-MM-DDTHH:mm
  to?: string;   // YYYY-MM-DDTHH:mm
  reqs?: Array<{ t: string; m: string }>;
  deliverables?: {
    proposal?: { on: boolean; f?: string; t?: string };
    repo?: { on: boolean; f?: string; t?: string };
    er?: { on: boolean; f?: string; t?: string };
    report?: { on: boolean; f?: string; t?: string };
  };
}

export interface VoiceAssistantOutput {
  spokenResponse: string;
  fieldUpdates: VoiceAssistantFieldUpdates;
  suggestedStep?: number;
  missingFields: string[];
  isReadyToPublish: boolean;
}

/**
 * Normalizes and validates the field updates extracted by Gemini
 */
function sanitizeFieldUpdates(
  updates: any,
  availableDepartments: string[],
  availableBatches: string[],
  availableCourses: Array<{ code: string; name: string }>,
  currentFormData: VoiceAssistantInput["currentFormData"]
): VoiceAssistantFieldUpdates {
  const result: VoiceAssistantFieldUpdates = {};

  if (typeof updates?.title === "string" && updates.title.trim().length > 0) {
    result.title = updates.title.trim();
  }

  if (typeof updates?.dept === "string" && updates.dept.trim().length > 0) {
    const rawDept = updates.dept.trim().toLowerCase();
    const matchedDept = availableDepartments.find(
      (d) =>
        d.toLowerCase() === rawDept ||
        d.toLowerCase().includes(rawDept) ||
        rawDept.includes(d.toLowerCase())
    );
    if (matchedDept) {
      result.dept = matchedDept;
    }
    // Note: Do NOT default to availableDepartments[0]. If unmatched, leave undefined so the assistant can inform the user of available options.
  }

  if (typeof updates?.batch === "string" && updates.batch.trim().length > 0) {
    const rawBatch = updates.batch.trim();
    // Normalize e.g. "Year 3 Sem 1" -> "3.1" or "3.1"
    const match = rawBatch.match(/([1-4])\D*([1-2])/);
    if (match) {
      result.batch = `${match[1]}.${match[2]}`;
    } else if (availableBatches.includes(rawBatch)) {
      result.batch = rawBatch;
    }
  }

  if (typeof updates?.course === "string" && updates.course.trim().length > 0) {
    const rawCourse = updates.course.trim().toLowerCase();
    const matchedCourse = availableCourses.find(
      (c) =>
        c.code.toLowerCase() === rawCourse ||
        c.code.toLowerCase().includes(rawCourse) ||
        rawCourse.includes(c.code.toLowerCase()) ||
        c.name.toLowerCase().includes(rawCourse) ||
        rawCourse.includes(c.name.toLowerCase())
    );
    if (matchedCourse) {
      result.course = matchedCourse.code;
    } else {
      result.course = updates.course.trim().toUpperCase();
    }
  }

  if (updates?.type === "group" || updates?.type === "individual") {
    result.type = updates.type;
  }

  // Format dates strictly to YYYY-MM-DDTHH:mm if provided
  const fixDate = (val: any): string | undefined => {
    if (!val || typeof val !== "string") return undefined;
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 16);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return `${trimmed}T09:00`;
    }
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) {
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return undefined;
  };

  const fixedFrom = fixDate(updates?.from);
  if (fixedFrom) result.from = fixedFrom;

  const fixedTo = fixDate(updates?.to);
  if (fixedTo) result.to = fixedTo;

  if (Array.isArray(updates?.reqs) && updates.reqs.length > 0) {
    const cleanedReqs: Array<{ t: string; m: string }> = [];
    let sumMarks = 0;

    for (const r of updates.reqs) {
      const title = String(r?.t || r?.title || "").trim();
      const markNum = Math.max(1, Math.round(Number(r?.m || r?.marks || 0)));
      if (title) {
        cleanedReqs.push({ t: title, m: String(markNum) });
        sumMarks += markNum;
      }
    }

    if (cleanedReqs.length > 0) {
      // Normalize to sum exactly to 100 if close
      if (sumMarks !== 100 && sumMarks > 0) {
        const factor = 100 / sumMarks;
        let running = 0;
        cleanedReqs.forEach((r, idx) => {
          if (idx === cleanedReqs.length - 1) {
            r.m = String(Math.max(1, 100 - running));
          } else {
            const adjusted = Math.max(1, Math.round(Number(r.m) * factor));
            r.m = String(adjusted);
            running += adjusted;
          }
        });
      }
      result.reqs = cleanedReqs;
    }
  }

  if (updates?.deliverables && typeof updates.deliverables === "object") {
    const delivs: VoiceAssistantFieldUpdates["deliverables"] = {};
    const keys = ["proposal", "repo", "er", "report"] as const;

    for (const k of keys) {
      const item = updates.deliverables[k];
      if (item && typeof item === "object") {
        const isOn = Boolean(item.on);
        let f = fixDate(item.f) || currentFormData.deliverables[k]?.f || result.from || currentFormData.from;
        let t = fixDate(item.t) || currentFormData.deliverables[k]?.t || result.to || currentFormData.to;

        // Ensure deadline t is strictly after opening f
        if (f && t && new Date(t).getTime() <= new Date(f).getTime()) {
          const startDate = new Date(f);
          const endDate = new Date(startDate.getTime() + 14 * 24 * 60 * 60 * 1000);
          const pad = (n: number) => String(n).padStart(2, "0");
          t = `${endDate.getFullYear()}-${pad(endDate.getMonth() + 1)}-${pad(endDate.getDate())}T${pad(endDate.getHours())}:${pad(endDate.getMinutes())}`;
        }

        delivs[k] = {
          on: isOn,
          f,
          t,
        };
      }
    }
    if (Object.keys(delivs).length > 0) {
      result.deliverables = delivs;
    }
  }

  return result;
}

/**
 * Process lecturer's speech via Gemini AI to converse naturally and extract project form fields.
 */
export async function processVoiceProjectAssistant(
  input: VoiceAssistantInput
): Promise<VoiceAssistantOutput> {
  const currentDateStr = input.currentDateIso || new Date().toISOString();
  const currentDateObj = new Date(currentDateStr);
  const formattedToday = currentDateObj.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Compact available options to minimize prompt tokens and maximize speed
  const relevantCourses = input.currentFormData.dept
    ? input.availableCourses.filter(
        (c) =>
          !c.departmentName ||
          c.departmentName.toLowerCase().includes(input.currentFormData.dept.toLowerCase()) ||
          input.currentFormData.dept.toLowerCase().includes(c.departmentName.toLowerCase())
      )
    : input.availableCourses;

  const coursesList = (relevantCourses.length > 0 ? relevantCourses : input.availableCourses)
    .slice(0, 20)
    .map((c) => `${c.code}: ${c.name}`)
    .join("; ");

  const deptsList = input.availableDepartments.join(", ");
  const batchesList = input.availableBatches.join(", ");

  const prompt = `Academic Project Creation Voice Assistant for "UniCodeTrack".
Current Date: ${formattedToday} (${currentDateStr}).

Current Form State:
- Step: ${input.currentStep} (0: Details, 1: Schedule, 2: Requirements, 3: Deliverables, 4: Preview/Publish)
- Title: "${input.currentFormData.title || "not set"}"
- Department: "${input.currentFormData.dept || "not set"}"
- Batch: "${input.currentFormData.batch || "not set"}"
- Course: "${input.currentFormData.course || "not set"}"
- Type: "${input.currentFormData.type || "group"}"
- Start: "${input.currentFormData.from || "not set"}"
- End: "${input.currentFormData.to || "not set"}"
- Requirements: ${
    input.currentFormData.reqs?.length
      ? JSON.stringify(input.currentFormData.reqs)
      : "empty"
  }
- Deliverables: Proposal(${input.currentFormData.deliverables.proposal?.on ? "On" : "Off"}), Repo(${input.currentFormData.deliverables.repo?.on ? "On" : "Off"}), ER(${input.currentFormData.deliverables.er?.on ? "On" : "Off"}), Report(${input.currentFormData.deliverables.report?.on ? "On" : "Off"})

Departments: ${deptsList}
Batches: ${batchesList}
Courses: ${coursesList || "Any course code"}

Recent Chat:
${input.conversationHistory.slice(-4).map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n")}
LECTURER: "${input.message}"

TASK & STEP-BY-STEP GUIDING PROCESS:
Follow the wizard flow page-by-page based on the current step:

1. STEP 0 (Details):
   - Inquire/extract: Project Title, Academic Department, Batch, and Course.
   - Department Rule: Available departments are: [${deptsList || "None configured"}]. If the lecturer mentions an unavailable department or asks about departments, explicitly inform them in "spokenResponse" that it is not available and state the available departments (${deptsList}). Only set "dept" if it genuinely matches one of the available departments.
   - Materials note: Explicitly inform the lecturer that they can select and upload their project specification or materials document directly on this page.
   - Progression: Once title, department, batch, and course are set, confirm them and ask if the lecturer is ready to proceed to the Schedule step ("suggestedStep": 1).

2. STEP 1 (Schedule):
   - Inquire/extract: Project Type ("group" or "individual"), Start date & time, End date & time (or duration like "4 weeks").
   - Date calculations: Convert relative phrases like "next Monday for 4 weeks" to ISO YYYY-MM-DDTHH:mm based on ${formattedToday}.
   - Group list note: If it is a group project, remind the lecturer that they can select and upload the student group allocation list PDF directly on this page.
   - Progression: Once schedule dates and type are set, confirm them and ask if the lecturer is ready to proceed to the Requirements step ("suggestedStep": 2).

3. STEP 2 (Requirements):
   - Inquire/extract: Evaluation criteria marks strictly totaling 100.
   - If asked or if requirements are empty, offer or suggest 3-4 balanced criteria totaling exactly 100 marks.
   - Progression: Once requirements totaling 100 marks are set, confirm them and ask if the lecturer is ready to proceed to the Deliverables step ("suggestedStep": 3).

4. STEP 3 (Deliverables & Final Confirmation):
   - Inquire/extract: Ask specifically: "Which deliverables are required for this project? (Proposal, GitHub Repository, ER Diagram, Final Report) and what are the starting date & time and submission deadlines for each?"
   - Set "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" for selected deliverables.
   - Confirmation: Once deliverables are configured, provide a complete concise summary of all project details (title, department, batch, type, dates, 100-mark requirements, and deliverables) and ask the lecturer to confirm before publishing.
   - If the lecturer confirms (e.g. "yes", "confirm", "publish", "looks good"), reply that the project is verified and ready to be published.

RULES:
- "spokenResponse": 1 to 2 short conversational sentences to speak aloud to lecturer. No markdown, asterisks, or bullet points. Speak naturally and politely like an academic assistant.
- If the lecturer asks to jump to a specific step (e.g. "go to schedule", "next step", "back to details"), set "suggestedStep" accordingly.

RETURN STRICT JSON:
{
  "spokenResponse": "Concise natural voice response (1-2 sentences max)",
  "fieldUpdates": {
    "title": "string or omit",
    "dept": "exact department name or omit",
    "batch": "e.g. 1.1, 2.1, 3.1 or omit",
    "course": "course code or omit",
    "type": "group" | "individual" | omit,
    "from": "YYYY-MM-DDTHH:mm or omit",
    "to": "YYYY-MM-DDTHH:mm or omit",
    "reqs": [{ "t": "Requirement title", "m": "25" }],
    "deliverables": {
      "proposal": { "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" },
      "repo": { "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" },
      "er": { "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" },
      "report": { "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" }
    }
  },
  "suggestedStep": 0 | 1 | 2 | 3
}`;

  try {
    const result = await callLiveGemini({
      contents: prompt,
      models: ["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash-lite"],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        maxOutputTokens: 350,
      },
      timeoutMs: 4500,
    });

    const rawJson = result?.text?.trim() || "";
    const cleanJson = rawJson
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanJson);

    const sanitizedUpdates = sanitizeFieldUpdates(
      parsed.fieldUpdates || {},
      input.availableDepartments,
      input.availableBatches,
      input.availableCourses,
      input.currentFormData
    );

    // Calculate updated missing fields
    const updatedTitle = sanitizedUpdates.title ?? input.currentFormData.title;
    const updatedDept = sanitizedUpdates.dept ?? input.currentFormData.dept;
    const updatedBatch = sanitizedUpdates.batch ?? input.currentFormData.batch;
    const updatedCourse = sanitizedUpdates.course ?? input.currentFormData.course;
    const updatedFrom = sanitizedUpdates.from ?? input.currentFormData.from;
    const updatedTo = sanitizedUpdates.to ?? input.currentFormData.to;
    const updatedReqs = sanitizedUpdates.reqs ?? input.currentFormData.reqs;

    const missing: string[] = [];
    if (!updatedTitle.trim()) missing.push("Project Title");
    if (!updatedDept.trim()) missing.push("Academic Department");
    if (!updatedBatch.trim()) missing.push("Target Batch");
    if (!updatedCourse.trim()) missing.push("Course Module");
    if (!updatedFrom.trim() || !updatedTo.trim()) missing.push("Project Schedule Dates");
    const reqSum = updatedReqs.reduce((a, r) => a + (Number(r.m) || 0), 0);
    if (!updatedReqs.length || reqSum !== 100) missing.push("100-mark Requirements");

    const isReady = missing.length === 0;

    // Verify department availability and clarify in spoken response if unavailable
    let spokenReply =
      parsed.spokenResponse ||
      "I have updated the project fields. What would you like to set next?";

    const attemptedDept = parsed.fieldUpdates?.dept;
    if (attemptedDept && !sanitizedUpdates.dept && input.availableDepartments.length > 0) {
      const avail = input.availableDepartments.join(", ");
      spokenReply = `The department "${attemptedDept}" is not available in the system. Available departments are: ${avail}. Which one would you like to select?`;
    } else if (
      input.message.toLowerCase().includes("department") &&
      !sanitizedUpdates.dept &&
      !input.currentFormData.dept &&
      input.availableDepartments.length > 0 &&
      !spokenReply.toLowerCase().includes("available")
    ) {
      const avail = input.availableDepartments.join(", ");
      spokenReply = `${spokenReply} Available departments are: ${avail}.`;
    }

    return {
      spokenResponse: spokenReply,
      fieldUpdates: sanitizedUpdates,
      suggestedStep:
        typeof parsed.suggestedStep === "number" ? parsed.suggestedStep : undefined,
      missingFields: missing,
      isReadyToPublish: isReady,
    };
  } catch (err: any) {
    console.error("Gemini voice assistant processing error:", err);
    return {
      spokenResponse:
        "I had trouble reaching the AI service for a moment. Could you please repeat that or tell me the project title?",
      fieldUpdates: {},
      missingFields: ["Project Title", "Department", "Batch", "Course", "Dates", "Requirements"],
      isReadyToPublish: false,
    };
  }
}
