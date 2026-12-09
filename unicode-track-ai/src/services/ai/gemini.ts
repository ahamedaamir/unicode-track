import { callLiveGemini, FAST_GEMINI_MODELS, getGeminiApiKey } from "./gemini-client";
import {
  buildProjectRequirementsPrompt,
  GenerateRequirementsParams,
} from "./prompts";

const REQUIREMENTS_SYSTEM_INSTRUCTION =
  "You are a senior university computer science professor and academic curriculum architect. Produce clear, rigorous, industry-aligned academic project specifications in clean GitHub-flavored markdown with zero conversational filler.";

/**
 * Server-side Gemini service for generating structured academic requirements.
 * Reads API key strictly from environment variables without client exposure.
 * Strictly calls live Gemini AI without hardcoded mock fallbacks.
 */
export async function generateProjectRequirements(
  params: GenerateRequirementsParams
): Promise<{ text: string; source: "gemini" }> {
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    throw new Error("AI API key is not configured in environment variables.");
  }

  const prompt = buildProjectRequirementsPrompt(params);

  const result = await callLiveGemini({
    contents: prompt,
    systemInstruction: REQUIREMENTS_SYSTEM_INSTRUCTION,
    models: FAST_GEMINI_MODELS,
    config: {
      temperature: 0.25,
      maxOutputTokens: 3200,
    },
    timeoutMs: 25_000,
  });

  if (!result?.text) {
    throw new Error("AI engine returned empty content for project requirements.");
  }

  return { text: result.text.trim(), source: "gemini" };
}

// Re-export Gemini group extraction utilities
export {
  extractGroupsWithGemini,
  GeminiGroupExtractionResponseSchema,
  type GeminiGroupExtractionResponse,
} from "./extract-groups";
