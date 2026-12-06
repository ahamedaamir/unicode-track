"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  AlertCircle,
  X,
  Send,
  RotateCcw,
  ListOrdered,
  Calendar,
  Layers,
  GraduationCap,
  FolderGit2,
  Radio,
  Minimize2,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import {
  VoiceAssistantConversationMessage,
  VoiceAssistantFieldUpdates,
} from "@/services/ai/voice-project-assistant";
import {
  buildStepGreeting,
  matchInstantVoiceCommand,
  VoiceAssistantActionType,
} from "@/lib/voice-assistant-commands";

interface SpeechRecognitionResultAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionResultAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface SpeechWindow extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
  webkitAudioContext?: typeof AudioContext;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as SpeechWindow;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface VoiceProjectAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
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
  groupPdfName?: string;
  materialsPdfName?: string;
  isExtractingGroupPdf?: boolean;
  onHighlightUpload?: (target: "materials" | "group_pdf") => void;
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
  onApplyFields: (updates: VoiceAssistantFieldUpdates, suggestedStep?: number) => void;
  onNextStep?: () => void;
  onPrevStep?: () => void;
  onPublishProject?: () => Promise<{ ok: boolean; error?: string } | void> | void;
  isPublishing?: boolean;
}

export function VoiceProjectAssistantModal({
  isOpen,
  onClose,
  currentFormData,
  groupPdfName,
  materialsPdfName,
  isExtractingGroupPdf = false,
  onHighlightUpload,
  availableDepartments,
  availableBatches,
  availableCourses,
  currentStep,
  onApplyFields,
  onNextStep,
  onPrevStep,
  onPublishProject,
  isPublishing = false,
}: VoiceProjectAssistantModalProps) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [autoListenAfterSpeak, setAutoListenAfterSpeak] = useState(true);
  const [isMinimized, setIsMinimized] = useState(false);
  const [dockPosition, setDockPosition] = useState<"bottom" | "top">("bottom");
  const [hearingMode, setHearingMode] = useState<"hd-audio" | "browser-speech">("hd-audio");
  const [audioLevel, setAudioLevel] = useState(0);

  const [transcript, setTranscript] = useState("");
  const [interimText, setInterimText] = useState("");
  const [manualText, setManualText] = useState("");
  const [messages, setMessages] = useState<VoiceAssistantConversationMessage[]>([]);
  const [lastSpokenText, setLastSpokenText] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const manualStopRef = useRef(false);
  const hasSpokenRef = useRef(false);
  const draftTranscriptRef = useRef("");
  const isListeningRef = useRef(false);
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const isMountedRef = useRef(true);

  // Latest state/props refs to eliminate stale closures across speech callbacks
  const formDataRef = useRef(currentFormData);
  const messagesRef = useRef(messages);
  const currentStepRef = useRef(currentStep);
  const availableDepartmentsRef = useRef(availableDepartments);
  const availableBatchesRef = useRef(availableBatches);
  const availableCoursesRef = useRef(availableCourses);
  const autoListenRef = useRef(autoListenAfterSpeak);
  const voiceMutedRef = useRef(voiceMuted);
  const isOpenRef = useRef(isOpen);
  const lastSpokenTextRef = useRef(lastSpokenText);
  const isThinkingRef = useRef(false);
  const onApplyFieldsRef = useRef(onApplyFields);
  const onPublishProjectRef = useRef(onPublishProject);
  const onCloseRef = useRef(onClose);
  const onHighlightUploadRef = useRef(onHighlightUpload);
  const startListeningRef = useRef<() => void>(() => {});
  const sendToAssistantRef = useRef<(text: string) => void>(() => {});
  const sendAudioToAssistantRef = useRef<
    (audioBase64: string, audioMimeType: string, draftTranscript: string) => void
  >(() => {});

  useEffect(() => {
    formDataRef.current = currentFormData;
    messagesRef.current = messages;
    currentStepRef.current = currentStep;
    availableDepartmentsRef.current = availableDepartments;
    availableBatchesRef.current = availableBatches;
    availableCoursesRef.current = availableCourses;
    autoListenRef.current = autoListenAfterSpeak;
    voiceMutedRef.current = voiceMuted;
    isOpenRef.current = isOpen;
    lastSpokenTextRef.current = lastSpokenText;
    onApplyFieldsRef.current = onApplyFields;
    onPublishProjectRef.current = onPublishProject;
    onCloseRef.current = onClose;
    onHighlightUploadRef.current = onHighlightUpload;
  });

  const stopSpeech = useCallback(() => {
    if (synthRef.current) {
      synthRef.current.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const cleanupAudioResources = useCallback(() => {
    if (vadIntervalRef.current) {
      clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        void audioContextRef.current.close();
      } catch {
        // ignore
      }
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const stopListening = useCallback(
    (submitCaptured = false) => {
      if (recognitionRef.current) {
        const rec = recognitionRef.current;
        recognitionRef.current = null;
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        manualStopRef.current = submitCaptured;
        discardRecordingRef.current = !submitCaptured;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          cleanupAudioResources();
        }
      } else {
        cleanupAudioResources();
      }

      isListeningRef.current = false;
      setIsListening(false);
    },
    [cleanupAudioResources]
  );

  // Scroll strictly inside chat container without scrolling the modal or window
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTo({
        top: chatContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages, interimText]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        stopSpeech();
        stopListening();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, stopSpeech, stopListening]);

  // Check browser SpeechSynthesis & Audio support
  useEffect(() => {
    isMountedRef.current = true;
    if (typeof window !== "undefined") {
      synthRef.current = window.speechSynthesis || null;
    }
    return () => {
      isMountedRef.current = false;
      stopSpeech();
      stopListening(false);
    };
  }, [stopSpeech, stopListening]);

  // Text to Speech
  const speakText = useCallback(
    (text: string, onEndCallback?: () => void, forceMute?: boolean) => {
      const muted = forceMute ?? voiceMutedRef.current;
      if (typeof window === "undefined" || !synthRef.current || muted) {
        if (onEndCallback) onEndCallback();
        return;
      }

      synthRef.current.cancel();

      // Clean text for speech: remove markdown or special characters
      const clean = text
        .replace(/[*_#`~[\]]/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!clean) {
        if (onEndCallback) onEndCallback();
        return;
      }

      let settled = false;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        if (isMountedRef.current) {
          setIsSpeaking(false);
          if (onEndCallback) {
            onEndCallback();
          }
        }
      };

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = 1.05; // natural pacing
      utterance.pitch = 1.0;
      utterance.lang = "en-US";

      // Select natural voice if available
      const voices = synthRef.current.getVoices();
      const preferred = voices.find(
        (v) =>
          v.lang.startsWith("en") &&
          (v.name.includes("Google") ||
            v.name.includes("Natural") ||
            v.name.includes("Samantha") ||
            v.name.includes("Daniel") ||
            v.name.includes("Arthur"))
      );
      if (preferred) {
        utterance.voice = preferred;
      }

      utterance.onstart = () => {
        if (isMountedRef.current) setIsSpeaking(true);
      };

      utterance.onend = finish;

      utterance.onerror = (e) => {
        console.warn("Speech synthesis error:", e);
        finish();
      };

      // Guard against browser speechSynthesis stalling without firing onend
      fallbackTimer = setTimeout(finish, Math.max(5000, clean.length * 95 + 2500));

      try {
        synthRef.current.resume();
      } catch {
        // ignore
      }
      synthRef.current.speak(utterance);
    },
    []
  );

  const triggerAutoListen = useCallback(() => {
    if (autoListenRef.current && !voiceMutedRef.current && isMountedRef.current && isOpenRef.current) {
      startListeningRef.current();
    }
  }, []);

  const applyAutoMinimizeIfNeeded = useCallback(
    (autoMinimize?: boolean, action?: VoiceAssistantActionType, stepHint?: number) => {
      const shouldMinimize =
        Boolean(autoMinimize) ||
        action === "minimize" ||
        action === "upload_materials" ||
        action === "upload_group_pdf";

      if (!shouldMinimize) return;

      setIsMinimized(true);

      if (action === "upload_materials") {
        onHighlightUploadRef.current?.("materials");
      } else if (action === "upload_group_pdf") {
        onHighlightUploadRef.current?.("group_pdf");
      } else if (action !== "minimize") {
        if (stepHint === 1 && formDataRef.current.type === "group" && !formDataRef.current.hasGroupPdf) {
          onHighlightUploadRef.current?.("group_pdf");
        } else if (stepHint === 0 && !formDataRef.current.hasMaterialsPdf) {
          onHighlightUploadRef.current?.("materials");
        }
      }
    },
    []
  );

  const executeAssistantAction = useCallback(
    async (
      action: VoiceAssistantActionType | undefined,
      suggestedStep?: number,
      autoMinimize?: boolean
    ): Promise<{ overrideSpoken?: string; skipSpeak?: boolean; skipAutoListen?: boolean }> => {
      if (typeof suggestedStep === "number" && suggestedStep >= 0 && suggestedStep <= 3) {
        onApplyFieldsRef.current({}, suggestedStep);
      }

      applyAutoMinimizeIfNeeded(autoMinimize, action, suggestedStep ?? currentStepRef.current);

      if (!action || action === "none") {
        return {};
      }

      if (action === "minimize" || action === "upload_materials" || action === "upload_group_pdf") {
        setIsMinimized(true);
        return {};
      }
      if (action === "expand") {
        setIsMinimized(false);
        return {};
      }
      if (action === "mute") {
        stopSpeech();
        setVoiceMuted(true);
        voiceMutedRef.current = true;
        return { skipSpeak: true, skipAutoListen: true };
      }
      if (action === "unmute") {
        setVoiceMuted(false);
        voiceMutedRef.current = false;
        return {};
      }
      if (action === "stop_listening") {
        stopListening(false);
        return { skipAutoListen: true };
      }
      if (action === "close") {
        stopListening(false);
        stopSpeech();
        onCloseRef.current();
        return { skipSpeak: true, skipAutoListen: true };
      }
      if (action === "repeat") {
        const prev = lastSpokenTextRef.current || buildStepGreeting(currentStepRef.current, formDataRef.current, false);
        return { overrideSpoken: prev };
      }
      if (action === "reset_chat") {
        const fresh = buildStepGreeting(currentStepRef.current, formDataRef.current, false);
        setMessages([{ role: "assistant", content: fresh }]);
        setLastSpokenText(fresh);
        return { overrideSpoken: fresh };
      }
      if (action === "publish") {
        if (!onPublishProjectRef.current) {
          return { overrideSpoken: "Publish is not available right now." };
        }
        const res = await onPublishProjectRef.current();
        if (res && typeof res === "object" && "ok" in res) {
          if (!res.ok) {
            if (res.error && /pdf|group/i.test(res.error)) {
              setIsMinimized(true);
              onHighlightUploadRef.current?.("group_pdf");
            }
            return {
              overrideSpoken: res.error
                ? `I could not publish yet: ${res.error}`
                : "Some required project details are still missing before publishing.",
            };
          }
          return {
            overrideSpoken: "Project published successfully!",
            skipAutoListen: true,
          };
        }
        return {};
      }

      return {};
    },
    [applyAutoMinimizeIfNeeded, stopListening, stopSpeech]
  );

  // Send message to Gemini Voice Assistant API (or instant local command handler)
  const sendToAssistant = useCallback(
    async (userText: string) => {
      const trimmed = userText.trim();
      if (!trimmed || isThinkingRef.current) return;

      stopSpeech();
      stopListening(false);
      setErrorMessage(null);
      setTranscript("");
      setInterimText("");
      setManualText("");

      const latestForm = formDataRef.current;
      const latestStep = currentStepRef.current;
      const userMsg: VoiceAssistantConversationMessage = { role: "user", content: trimmed };

      // Fast-path: execute standalone voice/UI/navigation commands instantaneously
      const instantCmd = matchInstantVoiceCommand(trimmed, latestStep, latestForm);
      if (instantCmd) {
        if (instantCmd.action === "reset_chat") {
          const outcome = await executeAssistantAction("reset_chat");
          const reply = outcome.overrideSpoken || instantCmd.spokenResponse;
          speakText(reply, triggerAutoListen);
          return;
        }

        const outcome = await executeAssistantAction(
          instantCmd.action,
          instantCmd.suggestedStep,
          instantCmd.autoMinimize
        );
        const reply = outcome.overrideSpoken ?? instantCmd.spokenResponse;

        if (instantCmd.action !== "close") {
          setMessages((prev) => [
            ...prev,
            userMsg,
            ...(reply ? [{ role: "assistant" as const, content: reply }] : []),
          ]);
          if (reply) setLastSpokenText(reply);
        }

        if (!outcome.skipSpeak && reply) {
          speakText(
            reply,
            outcome.skipAutoListen ? undefined : triggerAutoListen,
            instantCmd.action === "unmute" ? false : undefined
          );
        }
        return;
      }

      isThinkingRef.current = true;
      setIsThinking(true);

      const priorHistory = messagesRef.current;
      setMessages((prev) => [...prev, userMsg]);

      try {
        const res = await fetch("/api/ai/voice-project-assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            conversationHistory: priorHistory,
            currentFormData: latestForm,
            availableDepartments: availableDepartmentsRef.current,
            availableBatches: availableBatchesRef.current,
            availableCourses: availableCoursesRef.current,
            currentStep: latestStep,
            currentDateIso: new Date().toISOString(),
          }),
        });

        const data = await res.json();

        if (!data.success) {
          throw new Error(data.error || "Failed to process voice command.");
        }

        // Apply extracted fields AND/OR step navigation even when fieldUpdates is empty
        const hasFieldUpdates = Boolean(data.fieldUpdates && Object.keys(data.fieldUpdates).length > 0);
        const hasSuggestedStep = typeof data.suggestedStep === "number";
        if (hasFieldUpdates || hasSuggestedStep) {
          onApplyFieldsRef.current(data.fieldUpdates || {}, data.suggestedStep);
        }

        const outcome = await executeAssistantAction(
          data.action,
          data.suggestedStep,
          data.autoMinimize
        );
        const spoken = outcome.overrideSpoken ?? (data.spokenResponse || "Project details updated.");

        if (data.action !== "reset_chat" && data.action !== "close") {
          const assistantMsg: VoiceAssistantConversationMessage = {
            role: "assistant",
            content: spoken,
          };
          setMessages((prev) => [...prev, assistantMsg]);
          setLastSpokenText(spoken);
        }

        if (!outcome.skipSpeak && spoken) {
          speakText(
            spoken,
            outcome.skipAutoListen ? undefined : triggerAutoListen,
            data.action === "unmute" ? false : undefined
          );
        }
      } catch (err: unknown) {
        console.error("Voice assistant error:", err);
        const fallbackErr = err instanceof Error ? err.message : "An error occurred with Gemini AI.";
        setErrorMessage(fallbackErr);
        const errReply = "Sorry, I encountered an issue. Could you please repeat that?";
        setMessages((prev) => [...prev, { role: "assistant", content: errReply }]);
        speakText(errReply, triggerAutoListen);
      } finally {
        isThinkingRef.current = false;
        setIsThinking(false);
      }
    },
    [stopSpeech, stopListening, executeAssistantAction, speakText, triggerAutoListen]
  );

  // Send recorded audio directly to Gemini Multimodal Audio Hearing
  const sendAudioToAssistant = useCallback(
    async (audioBase64: string, audioMimeType: string, draftTranscript: string) => {
      if (!audioBase64 || isThinkingRef.current) return;

      stopSpeech();
      setErrorMessage(null);
      setTranscript("");
      setInterimText("");

      const latestForm = formDataRef.current;
      const latestStep = currentStepRef.current;
      const priorHistory = messagesRef.current;
      const placeholderText = draftTranscript.trim() || "🎤 Hearing voice...";

      isThinkingRef.current = true;
      setIsThinking(true);
      setMessages((prev) => [...prev, { role: "user", content: placeholderText }]);

      try {
        const res = await fetch("/api/ai/voice-project-assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: draftTranscript.trim(),
            audioBase64,
            audioMimeType,
            draftTranscript: draftTranscript.trim(),
            conversationHistory: priorHistory,
            currentFormData: latestForm,
            availableDepartments: availableDepartmentsRef.current,
            availableBatches: availableBatchesRef.current,
            availableCourses: availableCoursesRef.current,
            currentStep: latestStep,
            currentDateIso: new Date().toISOString(),
          }),
        });

        const data = await res.json();
        if (!data.success) {
          throw new Error(data.error || "Failed to process voice audio.");
        }

        const accurateTranscript =
          typeof data.heardTranscript === "string" && data.heardTranscript.trim()
            ? data.heardTranscript.trim()
            : draftTranscript.trim();

        if (!accurateTranscript) {
          const retryMsg = data.spokenResponse || "I did not catch that clearly. Please speak again.";
          setMessages((prev) => [
            ...prev.slice(0, -1),
            { role: "assistant", content: retryMsg },
          ]);
          setLastSpokenText(retryMsg);
          speakText(retryMsg, triggerAutoListen);
          return;
        }

        setTranscript(accurateTranscript);

        // Apply extracted fields AND/OR step navigation
        const hasFieldUpdates = Boolean(data.fieldUpdates && Object.keys(data.fieldUpdates).length > 0);
        const hasSuggestedStep = typeof data.suggestedStep === "number";
        if (hasFieldUpdates || hasSuggestedStep) {
          onApplyFieldsRef.current(data.fieldUpdates || {}, data.suggestedStep);
        }

        // Check instant command fallback if Gemini returned no explicit action/updates
        let effectiveAction: VoiceAssistantActionType | undefined = data.action;
        let effectiveStep: number | undefined = data.suggestedStep;
        let effectiveAutoMinimize: boolean | undefined = data.autoMinimize;
        let defaultSpoken: string = data.spokenResponse || "Project details updated.";

        if ((!effectiveAction || effectiveAction === "none") && !hasFieldUpdates && !hasSuggestedStep) {
          const fallbackCmd = matchInstantVoiceCommand(accurateTranscript, latestStep, latestForm);
          if (fallbackCmd) {
            effectiveAction = fallbackCmd.action;
            effectiveStep = fallbackCmd.suggestedStep;
            effectiveAutoMinimize = fallbackCmd.autoMinimize;
            if (fallbackCmd.spokenResponse) defaultSpoken = fallbackCmd.spokenResponse;
          }
        }

        const outcome = await executeAssistantAction(
          effectiveAction,
          effectiveStep,
          effectiveAutoMinimize
        );
        const spoken = outcome.overrideSpoken ?? defaultSpoken;

        if (effectiveAction === "reset_chat" || effectiveAction === "close") {
          return;
        }

        setMessages((prev) => [
          ...prev.slice(0, -1),
          { role: "user", content: accurateTranscript },
          ...(spoken ? [{ role: "assistant" as const, content: spoken }] : []),
        ]);
        if (spoken) setLastSpokenText(spoken);

        if (!outcome.skipSpeak && spoken) {
          speakText(
            spoken,
            outcome.skipAutoListen ? undefined : triggerAutoListen,
            effectiveAction === "unmute" ? false : undefined
          );
        }
      } catch (err: unknown) {
        console.error("Voice audio assistant error:", err);
        const fallbackErr =
          err instanceof Error ? err.message : "An error occurred while hearing voice audio.";
        setErrorMessage(fallbackErr);
        const errReply = "Sorry, I had trouble hearing that clearly. Could you please repeat?";
        setMessages((prev) => [
          ...prev.slice(0, -1),
          ...(draftTranscript.trim() ? [{ role: "user" as const, content: draftTranscript.trim() }] : []),
          { role: "assistant", content: errReply },
        ]);
        speakText(errReply, triggerAutoListen);
      } finally {
        isThinkingRef.current = false;
        setIsThinking(false);
      }
    },
    [stopSpeech, executeAssistantAction, speakText, triggerAutoListen]
  );

  useEffect(() => {
    sendToAssistantRef.current = sendToAssistant;
    sendAudioToAssistantRef.current = sendAudioToAssistant;
  }, [sendToAssistant, sendAudioToAssistant]);

  // Fallback Browser SpeechRecognition if MediaRecorder is unavailable
  const startBrowserSpeechRecognition = useCallback(() => {
    if (typeof window === "undefined" || isThinkingRef.current) return;

    const SpeechRecognition = getSpeechRecognitionCtor();

    if (!SpeechRecognition) {
      setErrorMessage("Microphone voice recognition is not supported in this browser. You can type below.");
      return;
    }

    stopSpeech();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    try {
      setHearingMode("browser-speech");
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      recognition.onstart = () => {
        if (isMountedRef.current) {
          isListeningRef.current = true;
          setIsListening(true);
          setErrorMessage(null);
        }
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = "";
        let final = "";

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const result = event.results[i];
          const text = result[0]?.transcript || "";
          if (result.isFinal) {
            final += text;
          } else {
            interim += text;
          }
        }

        if (isMountedRef.current) {
          if (interim) setInterimText(interim);
          if (final.trim()) {
            setTranscript(final);
            setInterimText("");
            stopListening(false);
            sendToAssistantRef.current(final);
          }
        }
      };

      recognition.onerror = (event: { error?: string }) => {
        console.warn("Speech recognition error:", event.error);
        if (isMountedRef.current) {
          isListeningRef.current = false;
          setIsListening(false);
          if (event.error === "not-allowed") {
            setErrorMessage(
              "Microphone access was denied. Please allow microphone permissions in your browser or type below."
            );
          } else if (event.error !== "no-speech" && event.error !== "aborted") {
            setErrorMessage(`Voice recognition notice: ${event.error || "unknown"}`);
          }
        }
      };

      recognition.onend = () => {
        if (isMountedRef.current) {
          isListeningRef.current = false;
          setIsListening(false);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e: unknown) {
      console.warn("Failed to start speech recognition:", e);
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, [stopSpeech, stopListening]);

  // Primary High-Accuracy Hearing: HD Gemini Audio Capture + VAD Silence Detection (+ live interim preview)
  const startListening = useCallback(async () => {
    if (typeof window === "undefined" || isThinkingRef.current || isListeningRef.current) return;

    stopSpeech();
    setErrorMessage(null);
    setInterimText("");
    draftTranscriptRef.current = "";

    const canRecordAudio =
      Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";

    if (!canRecordAudio) {
      startBrowserSpeechRecognition();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!isMountedRef.current || !isOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      setHearingMode("hd-audio");

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      discardRecordingRef.current = false;
      manualStopRef.current = false;
      hasSpokenRef.current = false;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const chunks = [...audioChunksRef.current];
        const recordedMime = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
        const shouldDiscard = discardRecordingRef.current;
        const wasManualStop = manualStopRef.current;
        const didSpeak = hasSpokenRef.current;
        const draftHint = draftTranscriptRef.current;

        if (recognitionRef.current) {
          const rec = recognitionRef.current;
          recognitionRef.current = null;
          try {
            rec.stop();
          } catch {
            // ignore
          }
        }
        cleanupAudioResources();
        mediaRecorderRef.current = null;
        isListeningRef.current = false;
        if (isMountedRef.current) {
          setIsListening(false);
          setInterimText("");
        }

        if (shouldDiscard || !isMountedRef.current || !isOpenRef.current) return;
        if (!didSpeak && !wasManualStop) return;

        const blob = new Blob(chunks, { type: recordedMime });
        if (blob.size < 600) {
          if (draftHint.trim()) {
            sendToAssistantRef.current(draftHint.trim());
          }
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === "string" ? reader.result : "";
          const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
          if (base64 && isMountedRef.current) {
            sendAudioToAssistantRef.current(base64, recordedMime, draftHint);
          }
        };
        reader.readAsDataURL(blob);
      };

      // Setup Web Audio VAD (auto-stops 1.4s after lecturer finishes speaking)
      const AudioCtx = window.AudioContext || (window as SpeechWindow).webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.fftSize);
        const startedAt = Date.now();
        let speechStartedAt: number | null = null;
        let lastVoiceAt: number | null = null;

        vadIntervalRef.current = setInterval(() => {
          if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== "recording") return;

          analyser.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const norm = (dataArray[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          if (isMountedRef.current) {
            setAudioLevel(Math.min(1, rms * 6));
          }

          const now = Date.now();
          if (rms > 0.016) {
            hasSpokenRef.current = true;
            if (!speechStartedAt) speechStartedAt = now;
            lastVoiceAt = now;
          }

          // Auto-stop after 1.4s pause following speech (or 7.5s total silence, or 25s max cap)
          if (
            (hasSpokenRef.current &&
              lastVoiceAt &&
              speechStartedAt &&
              now - speechStartedAt >= 350 &&
              now - lastVoiceAt >= 1400) ||
            (!hasSpokenRef.current && now - startedAt >= 7500) ||
            now - startedAt >= 25000
          ) {
            try {
              mediaRecorderRef.current.stop();
            } catch {
              // ignore
            }
          }
        }, 60);
      }

      // Optional live caption preview via Web Speech API while HD audio records
      const SpeechRecognition = getSpeechRecognitionCtor();
      if (SpeechRecognition) {
        try {
          const previewRec = new SpeechRecognition();
          previewRec.continuous = true;
          previewRec.interimResults = true;
          previewRec.lang = "en-US";
          previewRec.onresult = (event: SpeechRecognitionEventLike) => {
            let fullPreview = "";
            for (let i = 0; i < event.results.length; ++i) {
              fullPreview += event.results[i]?.[0]?.transcript || "";
            }
            const cleaned = fullPreview.trim();
            if (cleaned) {
              draftTranscriptRef.current = cleaned;
              if (isMountedRef.current) setInterimText(cleaned);
            }
          };
          previewRec.onerror = () => {
            // Silent ignore — MediaRecorder HD audio is authoritative
          };
          recognitionRef.current = previewRec;
          previewRec.start();
        } catch {
          // ignore if browser disallows parallel SpeechRecognition
        }
      }

      mediaRecorderRef.current = recorder;
      isListeningRef.current = true;
      setIsListening(true);
      recorder.start(250);
    } catch (err: unknown) {
      cleanupAudioResources();
      isListeningRef.current = false;
      setIsListening(false);
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setErrorMessage(
          "Microphone access was denied. Please allow microphone permissions in your browser or type below."
        );
      } else {
        startBrowserSpeechRecognition();
      }
    }
  }, [stopSpeech, cleanupAudioResources, startBrowserSpeechRecognition]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Acknowledge PDF/Materials upload when completed while assistant is open/minimized
  const prevGroupPdfReadyRef = useRef(Boolean(currentFormData.hasGroupPdf && !isExtractingGroupPdf));
  const prevMaterialsPdfReadyRef = useRef(Boolean(currentFormData.hasMaterialsPdf));

  useEffect(() => {
    const groupReady = Boolean(currentFormData.hasGroupPdf && !isExtractingGroupPdf);
    if (isOpen && groupReady && !prevGroupPdfReadyRef.current) {
      const msg = groupPdfName
        ? `Student group list "${groupPdfName}" is uploaded and ready.`
        : "Student group list PDF is uploaded and ready.";
      setMessages((prev) => [...prev, { role: "assistant", content: msg }]);
      setLastSpokenText(msg);
      speakText(msg, triggerAutoListen);
    }
    prevGroupPdfReadyRef.current = groupReady;
  }, [
    isOpen,
    currentFormData.hasGroupPdf,
    isExtractingGroupPdf,
    groupPdfName,
    speakText,
    triggerAutoListen,
  ]);

  useEffect(() => {
    const matReady = Boolean(currentFormData.hasMaterialsPdf);
    if (isOpen && matReady && !prevMaterialsPdfReadyRef.current) {
      const msg = materialsPdfName
        ? `Project specification "${materialsPdfName}" has been uploaded.`
        : "Project specification document has been uploaded.";
      setMessages((prev) => [...prev, { role: "assistant", content: msg }]);
      setLastSpokenText(msg);
      speakText(msg, triggerAutoListen);
    }
    prevMaterialsPdfReadyRef.current = matReady;
  }, [isOpen, currentFormData.hasMaterialsPdf, materialsPdfName, speakText, triggerAutoListen]);

  // Initial welcome greeting when modal opens - tailored to current wizard step and existing form data
  useEffect(() => {
    if (isOpen && messages.length === 0) {
      const initialGreeting = buildStepGreeting(currentStepRef.current, formDataRef.current, false);

      setMessages([{ role: "assistant", content: initialGreeting }]);
      setLastSpokenText(initialGreeting);
      speakText(initialGreeting, triggerAutoListen);
    }
  }, [isOpen, messages.length, speakText, triggerAutoListen]);

  // Stop speech when closing modal
  const handleClose = () => {
    stopSpeech();
    stopListening();
    onClose();
  };

  // Quick Action Prompts tailored per step
  const getQuickActionsForStep = (stepIdx: number) => {
    if (stepIdx === 0) {
      return [
        { label: "Available departments?", prompt: "Which academic departments are available for this project?" },
        { label: "Dept: Computer Science, Batch 2.1", prompt: "Set department to Computer Science, batch 2.1" },
        { label: "Materials upload note", prompt: "Tell me how to upload the project specification document." },
        { label: "Go to Schedule", prompt: "Move to the schedule step" },
      ];
    }
    if (stepIdx === 1) {
      return [
        { label: "Group project (4 weeks)", prompt: "Make this a group project starting next Monday for 4 weeks." },
        { label: "Individual project (2 weeks)", prompt: "Make this an individual project starting tomorrow for 2 weeks." },
        { label: "Group list note", prompt: "Tell me about uploading the student group list." },
        { label: "Go to Requirements", prompt: "Move to the requirements step" },
      ];
    }
    if (stepIdx === 2) {
      return [
        { label: "Suggest 100-mark requirements", prompt: "Suggest balanced academic requirements totaling 100 marks for this project." },
        { label: "Software Eng Rubric (100 marks)", prompt: "Set requirements: Architecture 25%, Implementation 35%, Testing 20%, Documentation 20%." },
        { label: "Go to Deliverables", prompt: "Move to the deliverables step" },
      ];
    }
    return [
      { label: "Which deliverables?", prompt: "Which deliverables are required and what are their dates and deadlines?" },
      { label: "Enable GitHub & Report", prompt: "Require GitHub repository link and final report deliverables with standard dates." },
      { label: "Enable all deliverables", prompt: "Enable proposal, github repository, ER diagram, and final report with full schedules." },
      { label: "Confirm and publish", prompt: "Confirm all project details and publish the project." },
    ];
  };

  const quickActions = getQuickActionsForStep(currentStep);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed z-50 transition-all duration-300 ease-out ${
        isMinimized
          ? dockPosition === "top"
            ? "top-20 right-6 w-[410px] max-w-[calc(100vw-2rem)] shadow-2xl pointer-events-auto"
            : "bottom-6 right-6 w-[410px] max-w-[calc(100vw-2rem)] shadow-2xl pointer-events-auto"
          : "inset-0 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-md"
      }`}
      onClick={(e) => {
        if (!isMinimized && e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        className={`w-full bg-card border-2 shadow-2xl flex flex-col overflow-hidden relative transition-all ${
          isMinimized
            ? "border-accent/60 bg-card/95 rounded-[22px] shadow-accent/15"
            : "max-w-2xl max-h-[88vh] h-[680px] border-accent/40 rounded-[22px]"
        }`}
      >
        {/* Animated ambient background aura */}
        <div className="absolute -top-24 -right-24 w-60 h-60 bg-accent/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-60 h-60 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Minimized View vs Full Modal */}
        {isMinimized ? (
          <div className="p-4 flex flex-col gap-3 bg-card/95 backdrop-blur-md z-10">
            {/* Minimized Header Bar */}
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <div
                  className={`w-2.5 h-2.5 rounded-full transition-all ${
                    isListening
                      ? "bg-red-500 animate-ping"
                      : isSpeaking
                      ? "bg-accent animate-pulse"
                      : isThinking
                      ? "bg-purple-400 animate-spin"
                      : "bg-emerald-500"
                  }`}
                />
                <span className="text-xs font-mono font-semibold text-foreground">
                  {isListening
                    ? "Listening..."
                    : isSpeaking
                    ? "Speaking..."
                    : isThinking
                    ? "Thinking..."
                    : "Voice Active"}
                </span>

                {(isSpeaking || isListening) && (
                  <div className="flex items-center gap-0.5 h-3 ml-1">
                    <span className="w-0.5 bg-accent rounded-full animate-bounce h-2" />
                    <span className="w-0.5 bg-accent rounded-full animate-bounce h-3 [animation-delay:0.15s]" />
                    <span className="w-0.5 bg-accent rounded-full animate-bounce h-1.5 [animation-delay:0.3s]" />
                    <span className="w-0.5 bg-accent rounded-full animate-bounce h-3 [animation-delay:0.45s]" />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1">
                {/* Dock Position Toggle */}
                <button
                  type="button"
                  onClick={() => setDockPosition((prev) => (prev === "bottom" ? "top" : "bottom"))}
                  className="p-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-muted border border-border/50 transition-colors"
                  title={dockPosition === "bottom" ? "Dock to Top-Right" : "Dock to Bottom-Right"}
                >
                  {dockPosition === "bottom" ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                {/* Voice Mute Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceMuted;
                    setVoiceMuted(next);
                    if (next) stopSpeech();
                  }}
                  className={`p-1.5 rounded-lg text-xs transition-colors ${
                    voiceMuted
                      ? "bg-muted text-muted-foreground hover:text-foreground"
                      : "bg-accent/15 text-accent hover:bg-accent/25"
                  }`}
                  title={voiceMuted ? "Unmute Voice" : "Mute Voice"}
                >
                  {voiceMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>

                {/* Expand to Full Modal */}
                <button
                  type="button"
                  onClick={() => setIsMinimized(false)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-accent/15 text-accent hover:bg-accent/25 border border-accent/30 text-[11px] font-semibold transition-colors"
                  title="Expand to Full Chat View"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Expand</span>
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={handleClose}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-white hover:bg-red-500 transition-colors"
                  title="Close Voice Assistant (Esc)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Speech bubble showing what Gemini or User said */}
            <div className="p-2.5 rounded-xl bg-muted/60 border border-border/50 text-xs">
              {isListening && (transcript || interimText) ? (
                <p className="text-foreground italic line-clamp-2">
                  <span className="text-accent font-semibold mr-1">You:</span>
                  &ldquo;{interimText || transcript}&rdquo;
                </p>
              ) : (
                <p className="text-foreground line-clamp-2">
                  <span className="text-accent font-semibold mr-1">Gemini:</span>
                  {lastSpokenText || "Listening for project fields... speak naturally."}
                </p>
              )}
            </div>

            {/* Field Status Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto text-[10px] font-mono scrollbar-none py-0.5">
              <span
                className={`px-1.5 py-0.5 rounded border shrink-0 ${
                  currentFormData.title
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                {currentFormData.title ? "✓ Title" : "○ Title"}
              </span>

              <span
                className={`px-1.5 py-0.5 rounded border shrink-0 ${
                  currentFormData.dept
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                }`}
                title={
                  currentFormData.dept
                    ? `Dept: ${currentFormData.dept}`
                    : `Available: ${availableDepartments.join(", ") || "None configured"}`
                }
              >
                {currentFormData.dept ? `✓ ${currentFormData.dept}` : "○ Dept"}
              </span>

              <span
                className={`px-1.5 py-0.5 rounded border shrink-0 ${
                  currentFormData.batch
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                {currentFormData.batch ? `✓ Batch ${currentFormData.batch}` : "○ Batch"}
              </span>

              <span
                className={`px-1.5 py-0.5 rounded border shrink-0 ${
                  currentFormData.course
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                {currentFormData.course ? `✓ ${currentFormData.course}` : "○ Course"}
              </span>

              <span
                className={`px-1.5 py-0.5 rounded border shrink-0 ${
                  currentFormData.from && currentFormData.to
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                {currentFormData.from && currentFormData.to
                  ? `✓ ${currentFormData.type === "group" ? "Group" : "Ind"}`
                  : "○ Schedule"}
              </span>

              {(() => {
                const reqSum = currentFormData.reqs.reduce((a, r) => a + (Number(r.m) || 0), 0);
                const reqOk = reqSum === 100 && currentFormData.reqs.length > 0;
                return (
                  <span
                    className={`px-1.5 py-0.5 rounded border shrink-0 ${
                      reqOk
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : "bg-muted text-muted-foreground border-border"
                    }`}
                  >
                    {reqOk ? "✓ Reqs 100%" : `○ Reqs (${reqSum}%)`}
                  </span>
                );
              })()}

              {(() => {
                const count = Object.values(currentFormData.deliverables).filter((d) => d.on).length;
                return (
                  <span
                    className={`px-1.5 py-0.5 rounded border shrink-0 ${
                      count > 0
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : "bg-muted text-muted-foreground border-border"
                    }`}
                  >
                    {count > 0 ? `✓ ${count} Deliv` : "○ Deliv"}
                  </span>
                );
              })()}

              {currentFormData.type === "group" && (
                <span
                  className={`px-1.5 py-0.5 rounded border shrink-0 ${
                    currentFormData.hasGroupPdf
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {isExtractingGroupPdf
                    ? "Scanning PDF..."
                    : currentFormData.hasGroupPdf
                    ? "✓ Group PDF"
                    : "○ Group PDF"}
                </span>
              )}

              {currentFormData.hasMaterialsPdf && (
                <span className="px-1.5 py-0.5 rounded border shrink-0 bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                  ✓ Spec PDF
                </span>
              )}
            </div>

            {/* Embedded Wizard Step Navigation inside Minimized Bar */}
            <div className="flex items-center justify-between gap-2 px-1 py-1.5 rounded-xl bg-muted/40 border border-border/40">
              <button
                type="button"
                onClick={onPrevStep}
                disabled={currentStep === 0 || isThinking}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center gap-1 shrink-0"
                title="Previous step"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Back
              </button>

              <div className="flex items-center gap-1.5 text-[11px] font-mono font-medium text-muted-foreground truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse shrink-0" />
                <span>Step {currentStep + 1}/4:</span>
                <span className="font-bold text-foreground">
                  {currentStep === 0 && "Details"}
                  {currentStep === 1 && "Schedule"}
                  {currentStep === 2 && "Requirements"}
                  {currentStep === 3 && "Deliverables"}
                </span>
              </div>

              {currentStep < 3 ? (
                <button
                  type="button"
                  onClick={onNextStep}
                  disabled={isThinking}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-accent text-background hover:bg-accent/90 transition-colors flex items-center gap-1 shadow-sm shrink-0"
                  title="Next step"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPublishProject}
                  disabled={isPublishing || isThinking}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors flex items-center gap-1 shadow-sm shrink-0"
                  title="Publish Project"
                >
                  {isPublishing ? "Publishing..." : "Publish ✓"}
                </button>
              )}
            </div>

            {/* Quick Action Pills in Minimized Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto text-[10px] scrollbar-none py-0.5">
              {quickActions.slice(0, 3).map((qa, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => sendToAssistant(qa.prompt)}
                  disabled={isThinking}
                  className="px-2 py-0.5 rounded-md bg-muted hover:bg-accent hover:text-background border border-border/70 text-muted-foreground hover:border-accent shrink-0 transition-colors truncate max-w-[180px]"
                  title={qa.prompt}
                >
                  {qa.label}
                </button>
              ))}
            </div>

            {/* Minimized Controls */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => (isListening ? stopListening(true) : void startListening())}
                disabled={isThinking}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-md ${
                  isListening
                    ? "bg-red-500 hover:bg-red-600 text-white animate-pulse ring-2 ring-red-500/30"
                    : "bg-accent hover:bg-accent/90 text-background ring-1 ring-accent/30"
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="w-3.5 h-3.5" /> Stop & Send
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" /> Tap to Speak
                  </>
                )}
              </button>

              <label
                className="flex items-center gap-1.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                title="When checked, Gemini auto-listens to you after speaking"
              >
                <input
                  type="checkbox"
                  checked={autoListenAfterSpeak}
                  onChange={(e) => setAutoListenAfterSpeak(e.target.checked)}
                  className="rounded accent-accent w-3 h-3"
                />
                Auto-listen
              </label>
            </div>
          </div>
        ) : (
          <>
            {/* Header Bar */}
            <div className="sticky top-0 px-5 py-3.5 border-b border-border/70 flex items-center justify-between bg-card/95 backdrop-blur-md z-30 shrink-0">
              <div className="flex items-center gap-3">
                <div className="relative flex items-center justify-center w-8 h-8 rounded-full bg-accent/15 border border-accent/30 text-accent">
                  <Sparkles className="w-4 h-4 animate-pulse" />
                  {(isSpeaking || isListening) && (
                    <span className="absolute -inset-1 rounded-full border border-accent animate-ping opacity-40 pointer-events-none" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-foreground">AI Voice Project Assistant</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-accent/15 text-accent border border-accent/30">
                      Gemini AI
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Speak naturally to author and fill project fields
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Voice Mute Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceMuted;
                    setVoiceMuted(next);
                    if (next) stopSpeech();
                  }}
                  className={`p-2 rounded-lg text-xs transition-colors ${
                    voiceMuted
                      ? "bg-muted text-muted-foreground hover:text-foreground"
                      : "bg-accent/15 text-accent border border-accent/30 hover:bg-accent/25"
                  }`}
                  title={voiceMuted ? "Unmute AI Voice" : "Mute AI Voice"}
                >
                  {voiceMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                {/* Minimize Button */}
                <button
                  type="button"
                  onClick={() => setIsMinimized(true)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted border border-border/60 transition-colors"
                  title="Minimize assistant (keep talking in background)"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Minimize</span>
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-red-400 bg-red-500/10 hover:bg-red-500 hover:text-white border border-red-500/30 transition-all cursor-pointer"
                  title="Close Voice Assistant (Esc)"
                >
                  <X className="w-4 h-4" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            {/* Live Status Pill & Waveform Area */}
            <div className="px-5 py-3 bg-muted/40 border-b border-border/50 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <div
                  className={`w-3 h-3 rounded-full transition-all ${
                    isListening
                      ? "bg-red-500 animate-ping"
                      : isSpeaking
                      ? "bg-accent animate-pulse"
                      : isThinking
                      ? "bg-purple-400 animate-spin"
                      : "bg-emerald-500"
                  }`}
                />
                <span className="text-xs font-mono font-semibold text-foreground">
                  {isListening
                    ? hearingMode === "hd-audio"
                      ? "HD Gemini Audio Hearing..."
                      : "Listening to Lecturer..."
                    : isSpeaking
                    ? "Gemini Speaking..."
                    : isThinking
                    ? "Gemini Hearing & Processing..."
                    : "Ready for your voice command"}
                </span>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                  {hearingMode === "hd-audio" ? "HD Voice" : "Speech API"}
                </span>
              </div>

              {/* Sound Wave Animation Visualizer */}
              {(isSpeaking || isListening) && (
                <div className="flex items-center gap-1 h-4">
                  {[0.6, 1.0, 0.45, 0.9, 0.65].map((scale, idx) => (
                    <span
                      key={idx}
                      className="w-1 bg-accent rounded-full transition-all duration-75"
                      style={{
                        height: isListening
                          ? `${Math.max(4, Math.round((0.25 + audioLevel * 0.75) * scale * 16))}px`
                          : `${Math.round(scale * 16)}px`,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Form Fields Completion Ribbon */}
            <div className="px-5 py-2.5 bg-muted/20 border-b border-border/40 flex items-center gap-2 overflow-x-auto text-[11px] font-mono shrink-0 scrollbar-none">
              <span className="text-muted-foreground shrink-0 font-bold">Fields:</span>
              <span
                className={`px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                  currentFormData.title
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                <FolderGit2 className="w-3 h-3" />
                {currentFormData.title ? `Title: ${currentFormData.title.slice(0, 16)}...` : "Title"}
              </span>

              <span
                className={`px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                  currentFormData.dept
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-300 border-amber-500/30 animate-pulse"
                }`}
                title={
                  currentFormData.dept
                    ? `Dept: ${currentFormData.dept}`
                    : `Department not set. Available: ${availableDepartments.join(", ") || "None configured"}`
                }
              >
                <GraduationCap className="w-3 h-3" />
                {currentFormData.dept || "Select Dept"}
              </span>

              <span
                className={`px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                  currentFormData.batch
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                <Layers className="w-3 h-3" />
                {currentFormData.batch ? `Batch ${currentFormData.batch}` : "Batch"}
              </span>

              <span
                className={`px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                  currentFormData.course
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                <Radio className="w-3 h-3" />
                {currentFormData.course || "Course"}
              </span>

              <span
                className={`px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                  currentFormData.from && currentFormData.to
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                <Calendar className="w-3 h-3" />
                {currentFormData.from ? "Dates Set" : "Dates"}
              </span>

              <span
                className={`px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                  currentFormData.reqs.reduce((a, r) => a + (Number(r.m) || 0), 0) === 100
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-muted text-muted-foreground border-border"
                }`}
              >
                <ListOrdered className="w-3 h-3" />
                {currentFormData.reqs.length > 0
                  ? `${currentFormData.reqs.reduce((a, r) => a + (Number(r.m) || 0), 0)}/100 Marks`
                  : "Requirements"}
              </span>

              {/* Quick Close & Minimize in ribbon */}
              <div className="flex items-center gap-1 shrink-0 ml-auto pl-2 border-l border-border/40">
                <button
                  type="button"
                  onClick={() => setIsMinimized(true)}
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  title="Minimize voice chat (continue talking in background)"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="p-1 rounded hover:bg-red-500/20 text-muted-foreground hover:text-red-400 transition-colors"
                  title="Close Voice Assistant (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Conversation Feed */}
            <div ref={chatContainerRef} className="flex-1 overflow-y-auto p-5 space-y-4">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {m.role === "assistant" && (
                    <div className="w-7 h-7 rounded-full bg-accent/20 border border-accent/40 text-accent flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-[16px] px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-accent text-background font-medium rounded-tr-none shadow-md"
                        : "bg-muted/70 border border-border text-foreground rounded-tl-none shadow-sm"
                    }`}
                  >
                    {m.content}
                  </div>

                  {m.role === "user" && (
                    <div className="w-7 h-7 rounded-full bg-muted border border-border text-foreground flex items-center justify-center shrink-0 mt-0.5 font-bold text-xs">
                      L
                    </div>
                  )}
                </div>
              ))}

              {/* Interim Live Speech Transcript */}
              {isListening && interimText && (
                <div className="flex justify-end gap-3 animate-pulse">
                  <div className="max-w-[85%] rounded-[16px] px-4 py-3 text-xs sm:text-sm bg-accent/30 border border-accent/40 text-foreground italic rounded-tr-none">
                    &ldquo;{interimText}&rdquo;
                  </div>
                </div>
              )}

              {/* Thinking Indicator */}
              {isThinking && (
                <div className="flex gap-3 justify-start items-center text-xs text-muted-foreground animate-pulse">
                  <div className="w-7 h-7 rounded-full bg-accent/15 border border-accent/30 text-accent flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5 animate-spin" />
                  </div>
                  <span>Gemini is extracting fields and formulating speech...</span>
                </div>
              )}
            </div>

            {/* Error Notice */}
            {errorMessage && (
              <div className="mx-5 mb-2 p-2.5 rounded-xl bg-red-950/40 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span className="flex-1">{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="text-red-400 hover:text-red-200"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Quick Action Suggestions */}
            <div className="px-5 py-2 flex items-center gap-1.5 overflow-x-auto text-[11px] shrink-0 border-t border-border/50 bg-card/60 scrollbar-none">
              <span className="text-muted-foreground font-semibold shrink-0">Quick Voice:</span>
              {quickActions.map((qa, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => sendToAssistant(qa.prompt)}
                  disabled={isThinking}
                  className="px-2.5 py-1 rounded-lg bg-muted/80 hover:bg-accent hover:text-background border border-border text-muted-foreground hover:border-accent shrink-0 transition-colors"
                >
                  {qa.label}
                </button>
              ))}
            </div>

            {/* Voice & Text Input Controls */}
            <div className="p-4 border-t border-border bg-card/90 flex flex-col gap-3 shrink-0">
              <div className="flex items-center gap-2">
                {/* Big Mic Button */}
                <button
                  type="button"
                  onClick={() => (isListening ? stopListening(true) : void startListening())}
                  disabled={isThinking}
                  className={`py-3 px-5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-all shadow-md ${
                    isListening
                      ? "bg-red-500 hover:bg-red-600 text-white animate-pulse ring-4 ring-red-500/30"
                      : "bg-accent hover:bg-accent/90 text-background ring-2 ring-accent/30"
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="w-4 h-4" /> Stop & Send
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" /> Tap to Speak
                    </>
                  )}
                </button>

                {/* Text Input Fallback */}
                <div className="flex-1 relative flex items-center">
                  <input
                    type="text"
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        sendToAssistant(manualText);
                      }
                    }}
                    placeholder={
                      isListening
                        ? "Listening to your voice..."
                        : "Speak or type project details (e.g. title, batch, course)..."
                    }
                    className="w-full py-2.5 pl-3.5 pr-10 rounded-xl bg-muted border border-border text-xs sm:text-sm text-foreground focus:outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => sendToAssistant(manualText)}
                    disabled={!manualText.trim() || isThinking}
                    className="absolute right-1.5 p-1.5 rounded-lg bg-accent text-background disabled:opacity-40 disabled:hover:bg-accent hover:bg-accent/90 transition-colors"
                    title="Send message"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Mode Settings Footer */}
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <label className="flex items-center gap-1.5 cursor-pointer hover:text-foreground">
                  <input
                    type="checkbox"
                    checked={autoListenAfterSpeak}
                    onChange={(e) => setAutoListenAfterSpeak(e.target.checked)}
                    className="rounded accent-accent"
                  />
                  Continuous 2-way conversation (auto-listen after speaking)
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      stopSpeech();
                      stopListening();
                      const initialGreeting = buildStepGreeting(
                        currentStepRef.current,
                        formDataRef.current,
                        false
                      );
                      setMessages([{ role: "assistant", content: initialGreeting }]);
                      setLastSpokenText(initialGreeting);
                      speakText(initialGreeting, triggerAutoListen);
                    }}
                    className="flex items-center gap-1 hover:text-foreground"
                    title="Restart Conversation"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Chat
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
