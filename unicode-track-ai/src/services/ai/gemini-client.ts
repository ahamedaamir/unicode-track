import { GoogleGenAI } from "@google/genai";

/**
 * Returns the active Gemini API key from environment variables.
 */
export function getGeminiApiKey(): string | null {
  const key =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY;

  if (!key || key.includes("placeholder") || key.includes("your-gemini-api-key")) {
    return null;
  }
  return key.trim();
}

/**
 * Creates an authenticated GoogleGenAI client instance.
 */
export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

/**
 * Supported production Gemini models in order of priority.
 * Active 3.x models are tried first so keys without legacy 1.5/2.x access succeed immediately.
 */
const ACTIVE_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

export interface GenerateGeminiOptions {
  contents: any;
  config?: any;
}

export interface GenerateGeminiResult {
  text: string;
  model: string;
  response: any;
}

/**
 * Calls live Gemini AI with automatic failover between supported active models.
 */
export async function callLiveGemini(
  options: GenerateGeminiOptions
): Promise<GenerateGeminiResult> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error("AI API key is not configured in environment variables.");
  }

  let lastError: any = null;

  for (const model of ACTIVE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: options.contents,
        config: options.config,
      });

      if (response && response.text) {
        return {
          text: response.text,
          model,
          response,
        };
      }
    } catch (err: any) {
      lastError = err;
      console.warn(`[Gemini AI] Model ${model} returned: ${err?.message || err}. Retrying with next active model...`);
    }
  }

  throw lastError || new Error("Failed to generate content with available AI models.");
}
