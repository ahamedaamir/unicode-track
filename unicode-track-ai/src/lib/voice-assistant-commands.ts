export type VoiceAssistantActionType =
  | "none"
  | "navigate"
  | "next_step"
  | "prev_step"
  | "publish"
  | "minimize"
  | "expand"
  | "close"
  | "mute"
  | "unmute"
  | "stop_listening"
  | "reset_chat"
  | "repeat"
  | "upload_materials"
  | "upload_group_pdf";

export interface VoiceFormSnapshot {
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
}

export interface InstantCommandMatch {
  action: VoiceAssistantActionType;
  suggestedStep?: 0 | 1 | 2 | 3;
  autoMinimize?: boolean;
  spokenResponse: string;
}

const STEP_NAMES = ["Details", "Schedule", "Requirements", "Deliverables"] as const;

export function getMissingFieldsForStep(step: number, form: VoiceFormSnapshot): string[] {
  if (step === 0) {
    const missing: string[] = [];
    if (!form.title?.trim()) missing.push("project title");
    if (!form.dept?.trim()) missing.push("department");
    if (!form.batch?.trim()) missing.push("batch");
    if (!form.course?.trim()) missing.push("course");
    return missing;
  }
  if (step === 1) {
    const missing: string[] = [];
    if (!form.from?.trim() || !form.to?.trim()) missing.push("start and end dates");
    if (form.type === "group" && form.hasGroupPdf === false) {
      missing.push("student group list PDF");
    }
    return missing;
  }
  if (step === 2) {
    const validReqs = (form.reqs || []).filter((r) => r.t?.trim() && Number(r.m) > 0);
    const sum = validReqs.reduce((acc, r) => acc + Number(r.m || 0), 0);
    if (validReqs.length === 0 || sum !== 100) {
      return ["evaluation requirements totaling 100 marks"];
    }
    return [];
  }
  const enabled = Object.values(form.deliverables || {}).filter((d) => d?.on).length;
  return enabled === 0 ? ["at least one deliverable"] : [];
}

/**
 * Generates a greeting or step-transition message that strictly reflects
 * what is ALREADY filled in the form vs what is still missing.
 */
export function buildStepGreeting(step: number, form: VoiceFormSnapshot, isTransition = false): string {
  const safeStep = Math.max(0, Math.min(3, step)) as 0 | 1 | 2 | 3;
  const prefix = isTransition ? `Moved to the ${STEP_NAMES[safeStep]} step. ` : "";

  if (safeStep === 0) {
    const missing = getMissingFieldsForStep(0, form);
    const filled: string[] = [];
    if (form.title?.trim()) filled.push(`title "${form.title.trim()}"`);
    if (form.dept?.trim()) filled.push(`department ${form.dept.trim()}`);
    if (form.batch?.trim()) filled.push(`batch ${form.batch.trim()}`);
    if (form.course?.trim()) filled.push(`course ${form.course.trim()}`);

    if (missing.length === 0) {
      return `${prefix}All project details are already filled (${filled.join(", ")}). Say "go to schedule" to continue, or tell me any field you want to change.`;
    }
    if (filled.length > 0) {
      return `${prefix}I see ${filled.join(", ")} already set. Please provide the ${missing.join(" and ")}.`;
    }
    return isTransition
      ? "Moved to Project Details. What is the title, department, batch, and course for this project?"
      : "Hello Professor! I am your AI project assistant. What is the project title, department, batch, and course?";
  }

  if (safeStep === 1) {
    const hasDates = Boolean(form.from?.trim() && form.to?.trim());
    if (hasDates) {
      const pdfNote =
        form.type === "group" && form.hasGroupPdf === false
          ? " You can also upload the student group list PDF on this page."
          : "";
      return `${prefix}This ${form.type} project already has start and end dates set.${pdfNote} Say "go to requirements" to continue, or tell me new dates.`;
    }
    return `${prefix}Is this a group or individual project, and what are the start and end dates?`;
  }

  if (safeStep === 2) {
    const validReqs = (form.reqs || []).filter((r) => r.t?.trim() && Number(r.m) > 0);
    const sum = validReqs.reduce((acc, r) => acc + Number(r.m || 0), 0);
    if (validReqs.length > 0 && sum === 100) {
      return `${prefix}Evaluation requirements totaling 100 marks are already set. Say "go to deliverables" to continue, or tell me any changes.`;
    }
    return `${prefix}Would you like me to suggest balanced evaluation criteria totaling 100 marks, or do you have specific criteria in mind?`;
  }

  const delivLabels: string[] = [];
  if (form.deliverables?.proposal?.on) delivLabels.push("Proposal");
  if (form.deliverables?.repo?.on) delivLabels.push("GitHub Repository");
  if (form.deliverables?.er?.on) delivLabels.push("ER Diagram");
  if (form.deliverables?.report?.on) delivLabels.push("Final Report");

  if (delivLabels.length > 0) {
    return `${prefix}Currently enabled deliverables: ${delivLabels.join(", ")}. Tell me any deliverables or deadlines to change, or say "publish project" when ready.`;
  }
  return `${prefix}Which deliverables are required: Proposal, GitHub Repository, ER Diagram, or Final Report, and what are their deadlines?`;
}

function normalizeCommandText(raw: string): string {
  let s = raw
    .toLowerCase()
    .replace(/[.,!?;:'"()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Strip polite conversational prefixes iteratively
  const prefixes = [
    "please ",
    "can you ",
    "could you ",
    "would you ",
    "hey gemini ",
    "gemini ",
    "assistant ",
    "okay ",
    "ok ",
    "now ",
    "let's ",
    "lets ",
  ];

  let changed = true;
  while (changed) {
    changed = false;
    for (const p of prefixes) {
      if (s.startsWith(p)) {
        s = s.slice(p.length).trim();
        changed = true;
      }
    }
  }
  return s;
}

/**
 * Matches unambiguous standalone voice/UI/navigation commands locally in 0ms
 * so the assistant reacts instantaneously without waiting for an LLM round-trip.
 * Mixed utterances containing field data (e.g. "set title to X and go to schedule")
 * return null so Gemini handles both data extraction and navigation together.
 */
export function matchInstantVoiceCommand(
  rawText: string,
  currentStep: number,
  form: VoiceFormSnapshot
): InstantCommandMatch | null {
  const cmd = normalizeCommandText(rawText);
  if (!cmd) return null;

  // Upload PDF / Materials commands -> automatically minimize so the upload field is accessible
  if (
    /^(upload|attach|select|add|open)\s+(the\s+)?(project\s+)?(spec|specification|description|materials?|document|brief)(\s+pdf|\s+document|\s+file)?$/.test(
      cmd
    ) ||
    cmd === "tell me how to upload the project specification document" ||
    cmd === "materials upload note"
  ) {
    return {
      action: "upload_materials",
      suggestedStep: 0,
      autoMinimize: true,
      spokenResponse:
        "I have minimized the assistant so you can upload your project specification or materials file directly on the Details page.",
    };
  }

  if (
    /^(upload|attach|select|add|open)\s+(the\s+)?(student\s+)?(group\s+list|groups?|group\s+pdf|roster)(\s+pdf|\s+image|\s+file)?$/.test(
      cmd
    ) ||
    cmd === "tell me about uploading the student group list" ||
    cmd === "group list note"
  ) {
    return {
      action: "upload_group_pdf",
      suggestedStep: 1,
      autoMinimize: true,
      spokenResponse:
        "I have minimized the assistant so you can upload the student group list PDF or image on the Schedule page.",
    };
  }

  if (/^(upload|attach|select|add)\s+(a\s+|the\s+)?(pdf|file|document)$/.test(cmd)) {
    const targetStep = currentStep === 1 && form.type === "group" ? 1 : 0;
    return {
      action: targetStep === 1 ? "upload_group_pdf" : "upload_materials",
      suggestedStep: targetStep as 0 | 1,
      autoMinimize: true,
      spokenResponse:
        targetStep === 1
          ? "I have minimized the assistant so you can upload the student group list PDF."
          : "I have minimized the assistant so you can upload the project specification PDF.",
    };
  }

  // Step navigation
  if (
    /^(go to|move to|open|switch to|show|jump to|back to)?\s*(the\s+)?(project\s+)?details(\s+step|\s+page|\s+tab)?$/.test(cmd) ||
    /^(go to\s+)?step\s*(1|one)$/.test(cmd)
  ) {
    return {
      action: "navigate",
      suggestedStep: 0,
      spokenResponse: buildStepGreeting(0, form, true),
    };
  }

  if (
    /^(go to|move to|open|switch to|show|jump to|back to)?\s*(the\s+)?schedule(\s+step|\s+page|\s+tab)?$/.test(cmd) ||
    /^(go to\s+)?step\s*(2|two|to|too)$/.test(cmd)
  ) {
    return {
      action: "navigate",
      suggestedStep: 1,
      spokenResponse: buildStepGreeting(1, form, true),
    };
  }

  if (
    /^(go to|move to|open|switch to|show|jump to|back to)?\s*(the\s+)?requirements?(\s+step|\s+page|\s+tab)?$/.test(cmd) ||
    /^(go to\s+)?step\s*(3|three)$/.test(cmd)
  ) {
    return {
      action: "navigate",
      suggestedStep: 2,
      spokenResponse: buildStepGreeting(2, form, true),
    };
  }

  if (
    /^(go to|move to|open|switch to|show|jump to|back to)?\s*(the\s+)?deliverables?(\s+step|\s+page|\s+tab)?$/.test(cmd) ||
    /^(go to\s+)?step\s*(4|four|for)$/.test(cmd)
  ) {
    return {
      action: "navigate",
      suggestedStep: 3,
      spokenResponse: buildStepGreeting(3, form, true),
    };
  }

  if (/^(next|next step|next page|next tab|go next|move next|continue|proceed|forward|move forward)$/.test(cmd)) {
    if (currentStep >= 3) {
      return {
        action: "none",
        spokenResponse: "We are already on the final Deliverables step. Say publish project whenever you are ready.",
      };
    }
    const target = (currentStep + 1) as 0 | 1 | 2 | 3;
    return {
      action: "next_step",
      suggestedStep: target,
      spokenResponse: buildStepGreeting(target, form, true),
    };
  }

  if (/^(back|go back|previous|previous step|move back|last step)$/.test(cmd)) {
    if (currentStep <= 0) {
      return {
        action: "none",
        spokenResponse: "We are already on the first step, Project Details.",
      };
    }
    const target = (currentStep - 1) as 0 | 1 | 2 | 3;
    return {
      action: "prev_step",
      suggestedStep: target,
      spokenResponse: buildStepGreeting(target, form, true),
    };
  }

  // Publish command
  if (
    /^(publish|publish project|publish the project|confirm and publish|confirm all project details and publish the project|submit project|create project)$/.test(
      cmd
    )
  ) {
    return {
      action: "publish",
      spokenResponse: "Checking all project details and publishing now.",
    };
  }

  // Assistant UI & audio controls
  if (/^(minimize|minimize assistant|minimize window|collapse|dock)$/.test(cmd)) {
    return {
      action: "minimize",
      spokenResponse: "Minimized. I am still listening.",
    };
  }

  if (/^(expand|maximize|open full view|full view|full screen)$/.test(cmd)) {
    return {
      action: "expand",
      spokenResponse: "Expanded to full view.",
    };
  }

  if (/^(mute|mute voice|mute audio|be quiet|stop speaking|silence|quiet)$/.test(cmd)) {
    return {
      action: "mute",
      spokenResponse: "Voice muted. I will keep listening and updating fields.",
    };
  }

  if (/^(unmute|unmute voice|turn on voice|speak again|voice on)$/.test(cmd)) {
    return {
      action: "unmute",
      spokenResponse: "Voice unmuted.",
    };
  }

  if (/^(stop listening|pause listening|stop mic|pause mic|stop recording|pause)$/.test(cmd)) {
    return {
      action: "stop_listening",
      spokenResponse: "Listening paused. Tap Speak whenever you are ready.",
    };
  }

  if (/^(close|close assistant|close modal|close window|exit|goodbye|bye)$/.test(cmd)) {
    return {
      action: "close",
      spokenResponse: "Closing the voice assistant.",
    };
  }

  if (/^(repeat|repeat that|say that again|pardon|what did you say)$/.test(cmd)) {
    return {
      action: "repeat",
      spokenResponse: "",
    };
  }

  if (/^(reset chat|restart chat|clear chat|start fresh|new chat)$/.test(cmd)) {
    return {
      action: "reset_chat",
      spokenResponse: buildStepGreeting(currentStep, form, false),
    };
  }

  return null;
}
