import { callLiveGemini } from "./gemini-client";
import type { VoiceAssistantActionType } from "@/lib/voice-assistant-commands";

export type { VoiceAssistantActionType };

export interface VoiceAssistantConversationMessage {
  role: "assistant" | "user";
  content: string;
}

export interface VoiceAssistantInput {
  message: string;
  audioBase64?: string;
  audioMimeType?: string;
  draftTranscript?: string;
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
    hasGroupPdf?: boolean;
    hasMaterialsPdf?: boolean;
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
  heardTranscript?: string;
  autoMinimize?: boolean;
  fieldUpdates: VoiceAssistantFieldUpdates;
  suggestedStep?: number;
  action?: VoiceAssistantActionType;
  missingFields: string[];
  isReadyToPublish: boolean;
}

/**
 * Normalizes and validates the field updates extracted by Gemini
 */
function sanitizeFieldUpdates(
  updates: any,
  clearFields: any,
  availableDepartments: string[],
  availableBatches: string[],
  availableCourses: VoiceAssistantInput["availableCourses"],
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
    const effectiveDept = (result.dept || currentFormData.dept || "").toLowerCase();
    const effectiveBatch = result.batch || currentFormData.batch || "";
    const [bYear, bSem] = effectiveBatch ? effectiveBatch.split(".").map(Number) : [0, 0];

    const matchCourseIn = (list: VoiceAssistantInput["availableCourses"]) =>
      list.find(
        (c) =>
          c.code.toLowerCase() === rawCourse ||
          c.code.toLowerCase().includes(rawCourse) ||
          rawCourse.includes(c.code.toLowerCase()) ||
          c.name.toLowerCase() === rawCourse ||
          c.name.toLowerCase().includes(rawCourse) ||
          rawCourse.includes(c.name.toLowerCase())
      );

    // Prefer courses matching the active department + batch, then department, then all courses
    const deptAndBatchCourses = availableCourses.filter((c) => {
      const deptOk =
        !effectiveDept ||
        !c.departmentName ||
        c.departmentName.toLowerCase() === effectiveDept;
      const batchOk =
        !bYear ||
        !bSem ||
        !c.academicYear ||
        !c.semester ||
        (Number(c.academicYear) === bYear && Number(c.semester) === bSem);
      return deptOk && batchOk;
    });

    const deptCourses = effectiveDept
      ? availableCourses.filter(
          (c) => !c.departmentName || c.departmentName.toLowerCase() === effectiveDept
        )
      : availableCourses;

    const matchedCourse =
      matchCourseIn(deptAndBatchCourses) ||
      matchCourseIn(deptCourses) ||
      matchCourseIn(availableCourses);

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
        const f = fixDate(item.f) || currentFormData.deliverables[k]?.f || result.from || currentFormData.from;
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

  if (Array.isArray(clearFields)) {
    for (const f of clearFields) {
      if (f === "title") result.title = "";
      if (f === "dept") result.dept = "";
      if (f === "batch") result.batch = "";
      if (f === "course") result.course = "";
      if (f === "dates") {
        result.from = "";
        result.to = "";
      }
      if (f === "reqs") result.reqs = [];
    }
  }

  return result;
}

const VALID_ACTIONS = new Set<VoiceAssistantActionType>([
  "none",
  "navigate",
  "next_step",
  "prev_step",
  "publish",
  "minimize",
  "expand",
  "close",
  "mute",
  "unmute",
  "stop_listening",
  "reset_chat",
  "repeat",
  "upload_materials",
  "upload_group_pdf",
]);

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
    .slice(0, 40)
    .map((c) => {
      const batchTag =
        c.academicYear && c.semester ? ` [Batch ${c.academicYear}.${c.semester}]` : "";
      return `${c.code}: ${c.name}${batchTag}`;
    })
    .join("; ");

  const deptsList = input.availableDepartments.join(", ");
  const batchesList = input.availableBatches.join(", ");

  // Compute accurate set vs missing fields so Gemini NEVER re-asks for already filled fields
  const form = input.currentFormData;
  const validReqs = (form.reqs || []).filter((r) => r.t?.trim() && Number(r.m) > 0);
  const reqSum = validReqs.reduce((acc, r) => acc + Number(r.m || 0), 0);
  const reqsDone = validReqs.length > 0 && reqSum === 100;

  const missingStep0: string[] = [];
  if (!form.title?.trim()) missingStep0.push("Project Title");
  if (!form.dept?.trim()) missingStep0.push("Department");
  if (!form.batch?.trim()) missingStep0.push("Batch");
  if (!form.course?.trim()) missingStep0.push("Course");

  const missingStep1: string[] = [];
  if (!form.from?.trim() || !form.to?.trim()) missingStep1.push("Start & End Dates");
  if (form.type === "group" && form.hasGroupPdf === false) {
    missingStep1.push("Student Group List PDF (uploaded on page)");
  }

  const missingStep2: string[] = reqsDone ? [] : ["Evaluation Requirements totaling 100 marks"];
  const enabledDelivNames = [
    form.deliverables.proposal?.on ? "Proposal" : null,
    form.deliverables.repo?.on ? "GitHub Repo" : null,
    form.deliverables.er?.on ? "ER Diagram" : null,
    form.deliverables.report?.on ? "Final Report" : null,
  ].filter(Boolean) as string[];

  // Deduplicate trailing message if conversationHistory already includes input.message
  const priorHistory = [...input.conversationHistory];
  const lastMsg = priorHistory[priorHistory.length - 1];
  if (
    lastMsg &&
    lastMsg.role === "user" &&
    input.message.trim() &&
    lastMsg.content.trim().toLowerCase() === input.message.trim().toLowerCase()
  ) {
    priorHistory.pop();
  }

  const hasAudio = Boolean(input.audioBase64 && input.audioBase64.trim().length > 0);
  const lecturerTurnLine = hasAudio
    ? `LECTURER AUDIO: Listen carefully to the attached audio recording and transcribe every word accurately into "heardTranscript".${
        input.draftTranscript?.trim()
          ? ` (Browser draft hint, may contain mishearings: "${input.draftTranscript.trim()}")`
          : ""
      }`
    : `LECTURER: "${input.message}"`;

  const prompt = `Academic Project Creation Voice & Command Assistant for "UniCodeTrack".
Current Date: ${formattedToday} (${currentDateStr}).

Current Form State (AUTHORITATIVE LIVE STATE):
- Current Step: ${input.currentStep} (0: Details, 1: Schedule, 2: Requirements, 3: Deliverables)
- Title: ${form.title?.trim() ? `[SET: "${form.title.trim()}"]` : "[MISSING]"}
- Department: ${form.dept?.trim() ? `[SET: "${form.dept.trim()}"]` : "[MISSING]"}
- Batch: ${form.batch?.trim() ? `[SET: "${form.batch.trim()}"]` : "[MISSING]"}
- Course: ${form.course?.trim() ? `[SET: "${form.course.trim()}"]` : "[MISSING]"}
- Type: [SET: "${form.type || "group"}"]
- Start Date: ${form.from?.trim() ? `[SET: "${form.from.trim()}"]` : "[MISSING]"}
- End Date: ${form.to?.trim() ? `[SET: "${form.to.trim()}"]` : "[MISSING]"}
- Group List PDF Uploaded: ${form.hasGroupPdf ? "[YES]" : "[NO]"}
- Materials/Specification PDF Uploaded: ${form.hasMaterialsPdf ? "[YES]" : "[NO]"}
- Requirements: ${reqsDone ? `[SET (100%): ${JSON.stringify(validReqs)}]` : validReqs.length > 0 ? `[INCOMPLETE (${reqSum}%): ${JSON.stringify(validReqs)}]` : "[MISSING]"}
- Deliverables: ${enabledDelivNames.length > 0 ? `[ENABLED: ${enabledDelivNames.join(", ")}]` : "[NONE ENABLED]"} (Proposal=${form.deliverables.proposal?.on ? "On" : "Off"}, Repo=${form.deliverables.repo?.on ? "On" : "Off"}, ER=${form.deliverables.er?.on ? "On" : "Off"}, Report=${form.deliverables.report?.on ? "On" : "Off"})
- Missing for Step 0: ${missingStep0.length ? missingStep0.join(", ") : "NONE (Step 0 complete)"}
- Missing for Step 1: ${missingStep1.length ? missingStep1.join(", ") : "NONE (Step 1 complete)"}
- Missing for Step 2: ${missingStep2.length ? missingStep2.join(", ") : "NONE (Step 2 complete)"}

Available Options:
- Departments: ${deptsList || "None configured"}
- Batches: ${batchesList}
- Courses: ${coursesList || "Any course code"}

Recent Chat:
${priorHistory.slice(-8).map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n")}
${lecturerTurnLine}

HIGH-ACCURACY HEARING & TRANSCRIPTION RULES:
- If audio is attached, transcribe the lecturer's actual speech accurately into "heardTranscript" using the domain vocabulary above (Departments, Batches like 1.1..4.2, Course codes like ICT2182/OOPP-2.2, dates, and wizard commands).
- Do NOT blindly copy browser draft mishearings (e.g., "best 2.2" -> "batch 2.2", "double" -> "OOP", "SP 125" -> listen to actual letters/numbers spoken, "step to/too" -> "step 2").
- If the audio contains only silence or unintelligible noise with no words, set "heardTranscript": "" and ask them to repeat clearly without guessing fields.

CRITICAL MEMORY RULES (NEVER VIOLATE):
1. NEVER ask again for any field marked [SET: ...] or already given in Recent Chat unless the lecturer asks to change or clear it.
2. NEVER re-ask for Title, Department, Batch, Course, Dates, or Requirements if they are already marked [SET: ...].
3. Only ask for fields that are STILL [MISSING] in the active step (or target step).
4. Once all fields for Step 0 (Title, Department, Batch, Course) are set (including values extracted from THIS turn), confirm the new updates and suggest moving to Schedule ("suggestedStep": 1).

COMMANDS, AUTO-MINIMIZE & ACTIONS:
Always execute explicit commands using "action" (and "suggestedStep" when navigating):
- "go to details/schedule/requirements/deliverables", "step 1/2/3/4", "move to ..." -> "action": "navigate", "suggestedStep": 0|1|2|3
- "next step", "continue", "proceed" -> "action": "next_step", "suggestedStep": ${Math.min(3, input.currentStep + 1)}
- "previous step", "go back", "back" -> "action": "prev_step", "suggestedStep": ${Math.max(0, input.currentStep - 1)}
- "publish", "confirm and publish", "submit project" -> "action": "publish"
- "upload materials", "upload specification", "materials upload note" -> "action": "upload_materials", "suggestedStep": 0, "autoMinimize": true
- "upload pdf", "upload group list", "group list note" -> "action": "upload_group_pdf", "suggestedStep": 1, "autoMinimize": true
- "minimize", "collapse" -> "action": "minimize", "autoMinimize": true
- "expand", "maximize", "full view" -> "action": "expand"
- "close", "exit" -> "action": "close"
- "mute", "be quiet", "stop talking" -> "action": "mute"
- "unmute", "speak again" -> "action": "unmute"
- "stop listening", "pause listening" -> "action": "stop_listening"
- "reset chat", "restart chat" -> "action": "reset_chat"
- "clear title/department/batch/course/dates/requirements" -> put field key in "clearFields"
- IMPORTANT: Set "autoMinimize": true whenever you ask or remind the lecturer to upload a PDF, student group list, or project specification/materials document on the page (so the upload dropzone behind the modal becomes immediately accessible).

STEP GUIDANCE:
- STEP 0 (Details): Extract Title, Department (must match [${deptsList || "None"}], otherwise tell available departments), Batch, Course. Note that project specification PDF can be uploaded on this page.
- STEP 1 (Schedule): Extract Type ("group"|"individual"), Start & End dates (convert relative phrases like "next Monday for 4 weeks" to YYYY-MM-DDTHH:mm from ${formattedToday}). If group project and Group List PDF is [NO], remind them to upload it and set "autoMinimize": true.
- STEP 2 (Requirements): Evaluation criteria strictly totaling 100 marks. Suggest 3-4 balanced criteria totaling 100 if asked or empty.
- STEP 3 (Deliverables): Toggle Proposal, GitHub Repo, ER Diagram, Final Report with opening ("f") and due ("t") dates. Once ready, summarize concisely and ask to confirm/publish.

RULES:
- "spokenResponse": 1 to 2 concise conversational sentences (no markdown/asterisks/bullets).
- Only include keys in "fieldUpdates" that are newly extracted or changed by THIS turn.

RETURN STRICT JSON:
{
  "heardTranscript": "Accurate verbatim transcript of what the lecturer said",
  "spokenResponse": "Concise natural voice response (1-2 sentences max)",
  "action": "none | navigate | next_step | prev_step | publish | minimize | expand | close | mute | unmute | stop_listening | reset_chat | repeat | upload_materials | upload_group_pdf",
  "autoMinimize": false,
  "suggestedStep": 0 | 1 | 2 | 3,
  "clearFields": ["title" | "dept" | "batch" | "course" | "dates" | "reqs"],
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
  }
}`;

  try {
    const contentsPayload = hasAudio
      ? [
          {
            inlineData: {
              data: input.audioBase64!,
              mimeType: input.audioMimeType || "audio/webm",
            },
          },
          { text: prompt },
        ]
      : prompt;

    const result = await callLiveGemini({
      contents: contentsPayload,
      models: hasAudio
        ? ["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"]
        : ["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash-lite"],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        maxOutputTokens: 550,
      },
      timeoutMs: hasAudio ? 8500 : 4500,
    });

    const rawJson = result?.text?.trim() || "";
    const cleanJson = rawJson
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanJson);
    const heardTranscript =
      typeof parsed.heardTranscript === "string"
        ? parsed.heardTranscript.trim()
        : input.message.trim();

    if (hasAudio && !heardTranscript) {
      return {
        heardTranscript: "",
        spokenResponse: "I did not hear anything clearly. Please tap Speak and try again.",
        fieldUpdates: {},
        action: "none",
        autoMinimize: false,
        missingFields: [],
        isReadyToPublish: false,
      };
    }

    const sanitizedUpdates = sanitizeFieldUpdates(
      parsed.fieldUpdates || {},
      parsed.clearFields,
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
    const updatedReqSum = updatedReqs
      .filter((r) => r.t?.trim() && Number(r.m) > 0)
      .reduce((a, r) => a + (Number(r.m) || 0), 0);
    if (!updatedReqs.length || updatedReqSum !== 100) missing.push("100-mark Requirements");

    const isReady = missing.length === 0;

    const rawAction = typeof parsed.action === "string" ? parsed.action.trim() : "none";
    const action: VoiceAssistantActionType = VALID_ACTIONS.has(rawAction as VoiceAssistantActionType)
      ? (rawAction as VoiceAssistantActionType)
      : "none";

    let suggestedStep =
      typeof parsed.suggestedStep === "number" &&
      parsed.suggestedStep >= 0 &&
      parsed.suggestedStep <= 3
        ? parsed.suggestedStep
        : undefined;

    if (action === "next_step" && suggestedStep === undefined) {
      suggestedStep = Math.min(3, input.currentStep + 1);
    } else if (action === "prev_step" && suggestedStep === undefined) {
      suggestedStep = Math.max(0, input.currentStep - 1);
    } else if (action === "upload_materials" && suggestedStep === undefined) {
      suggestedStep = 0;
    } else if (action === "upload_group_pdf" && suggestedStep === undefined) {
      suggestedStep = 1;
    }

    // Verify department availability and clarify in spoken response if unavailable
    let spokenReply =
      parsed.spokenResponse ||
      "I have updated the project fields. What would you like to do next?";

    const effectiveText = (heardTranscript || input.message).toLowerCase();
    const attemptedDept = parsed.fieldUpdates?.dept;
    if (attemptedDept && !sanitizedUpdates.dept && input.availableDepartments.length > 0) {
      const avail = input.availableDepartments.join(", ");
      spokenReply = `The department "${attemptedDept}" is not available in the system. Available departments are: ${avail}. Which one would you like to select?`;
    } else if (
      effectiveText.includes("department") &&
      !sanitizedUpdates.dept &&
      !input.currentFormData.dept &&
      input.availableDepartments.length > 0 &&
      !spokenReply.toLowerCase().includes("available")
    ) {
      const avail = input.availableDepartments.join(", ");
      spokenReply = `${spokenReply} Available departments are: ${avail}.`;
    }

    const effectiveStep = suggestedStep ?? input.currentStep;
    const effectiveType = sanitizedUpdates.type ?? form.type;
    const mentionsUploadPrompt =
      /\b(upload|attach|select)\b.*\b(pdf|group\s*list|materials?|specification|document)\b/i.test(
        spokenReply
      ) ||
      /\b(pdf|group\s*list|materials?|specification)\b.*\bupload(ed)?\b/i.test(spokenReply);

    const needsPdfUpload =
      (effectiveStep === 1 && effectiveType === "group" && !form.hasGroupPdf) ||
      (effectiveStep === 0 && !form.hasMaterialsPdf && effectiveText.includes("material")) ||
      (effectiveStep === 0 && !form.hasMaterialsPdf && effectiveText.includes("spec"));

    const autoMinimize =
      Boolean(parsed.autoMinimize) ||
      action === "minimize" ||
      action === "upload_materials" ||
      action === "upload_group_pdf" ||
      (mentionsUploadPrompt && needsPdfUpload);

    return {
      spokenResponse: spokenReply,
      heardTranscript,
      autoMinimize,
      fieldUpdates: sanitizedUpdates,
      suggestedStep,
      action,
      missingFields: missing,
      isReadyToPublish: isReady,
    };
  } catch (err: any) {
    console.error("Gemini voice assistant processing error:", err);
    return {
      spokenResponse:
        "I had trouble reaching the AI service for a moment. Please try saying that again.",
      fieldUpdates: {},
      action: "none",
      missingFields: [],
      isReadyToPublish: false,
    };
  }
}
