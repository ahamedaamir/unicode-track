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
    } else if (availableDepartments.length > 0) {
      // Best fallback
      result.dept = availableDepartments[0];
    }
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
        delivs[k] = {
          on: Boolean(item.on),
          f: fixDate(item.f) || currentFormData.deliverables[k]?.f || result.from || currentFormData.from,
          t: fixDate(item.t) || currentFormData.deliverables[k]?.t || result.to || currentFormData.to,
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

  const prompt = `You are the University Academic Project Creation Voice Assistant for "UniCodeTrack".
You talk with university lecturers through two-way voice conversation to create student software engineering projects.

Current Reference Date: ${formattedToday} (${currentDateStr}).

Current Form State:
- Step: ${input.currentStep} (0: Details, 1: Schedule, 2: Requirements, 3: Deliverables, 4: Preview/Publish)
- Project Title: "${input.currentFormData.title || "(not set)"}"
- Department: "${input.currentFormData.dept || "(not set)"}"
- Batch: "${input.currentFormData.batch || "(not set)"}"
- Course Code: "${input.currentFormData.course || "(not set)"}"
- Project Type: "${input.currentFormData.type || "group"}"
- Starts: "${input.currentFormData.from || "(not set)"}"
- Ends: "${input.currentFormData.to || "(not set)"}"
- Requirements: ${
    input.currentFormData.reqs?.length
      ? JSON.stringify(input.currentFormData.reqs)
      : "(empty)"
  }
- Deliverables:
  * Proposal: ${input.currentFormData.deliverables.proposal?.on ? "Required" : "Off"}
  * GitHub Repo: ${input.currentFormData.deliverables.repo?.on ? "Required" : "Off"}
  * ER Diagram: ${input.currentFormData.deliverables.er?.on ? "Required" : "Off"}
  * Final Report: ${input.currentFormData.deliverables.report?.on ? "Required" : "Off"}

Available Academic Departments in System:
${JSON.stringify(input.availableDepartments, null, 2)}

Available Batches:
${JSON.stringify(input.availableBatches, null, 2)}

Available Courses in System:
${JSON.stringify(input.availableCourses, null, 2)}

Recent Conversation Transcript:
${input.conversationHistory.slice(-8).map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n")}
LECTURER (LATEST VOICE INPUT): "${input.message}"

INSTRUCTIONS FOR GEMINI:
1. Understand the lecturer's intent:
   - Extract any fields mentioned: title, department, batch, course, project type, start date, end date, requirements, and deliverables.
   - For relative dates like "next Monday", "in 2 weeks", "starting tomorrow for a month", calculate the exact ISO string in format "YYYY-MM-DDTHH:mm" relative to ${formattedToday}.
   - Match department, batch, and course intelligently against the available lists.
   - If the lecturer asks to suggest or recommend requirements (or mentions broad topics without marks), craft 3 to 5 realistic, rigorous academic evaluation criteria where marks SUM EXACTLY TO 100!
   - If the lecturer asks what is missing, clearly explain what is still needed and prompt for the next one.
   - If the lecturer asks to move to the next step, suggest appropriate 'suggestedStep'.

2. Craft a "spokenResponse":
   - Keep it concise, friendly, and natural for text-to-speech (1 to 3 spoken sentences maximum).
   - Confirm what was just updated or selected.
   - Ask for the next missing field in a conversational tone.
   - Do NOT use emojis, asterisks, bullet points, or markdown formatting in 'spokenResponse' because it will be spoken aloud via browser speech synthesis.

3. Determine 'missingFields':
   - Check which of the following are still empty:
     * "title" (if title is empty)
     * "department" (if dept is empty)
     * "batch" (if batch is empty)
     * "course" (if course is empty)
     * "dates" (if from or to is empty)
     * "requirements" (if reqs is empty or doesn't total 100)

4. Suggest wizard 'suggestedStep':
   - 0 if title, dept, batch, or course are missing
   - 1 if from or to or group setup are being discussed or missing
   - 2 if requirements are being discussed or missing
   - 3 if deliverables are being discussed or missing
   - 4 if all fields are filled and ready to review

RETURN STRICTLY A JSON OBJECT MATCHING THIS EXACT SCHEMA (no markdown fences, no surrounding text):
{
  "spokenResponse": "Concise natural voice response to read aloud to the lecturer.",
  "fieldUpdates": {
    "title": "string or omit",
    "dept": "exact department name or omit",
    "batch": "e.g. 1.1 or 2.1 or omit",
    "course": "exact course code or omit",
    "type": "group" | "individual" | omit,
    "from": "YYYY-MM-DDTHH:mm or omit",
    "to": "YYYY-MM-DDTHH:mm or omit",
    "reqs": [
      { "t": "Requirement description", "m": "25" }
    ],
    "deliverables": {
      "proposal": { "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" },
      "repo": { "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" },
      "er": { "on": false, "f": "", "t": "" },
      "report": { "on": true, "f": "YYYY-MM-DDTHH:mm", "t": "YYYY-MM-DDTHH:mm" }
    }
  },
  "suggestedStep": 0 | 1 | 2 | 3 | 4,
  "missingFields": ["department", "course", ...],
  "isReadyToPublish": false
}`;

  try {
    const result = await callLiveGemini({
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
      timeoutMs: 25_000,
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

    return {
      spokenResponse:
        parsed.spokenResponse ||
        "I have updated the project fields. What would you like to set next?",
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
