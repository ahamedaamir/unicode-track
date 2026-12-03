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
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite-preview",
  "gemini-flash-latest",
];

export interface GenerateGeminiOptions {
  contents: any;
  config?: any;
  timeoutMs?: number;
  models?: string[];
}

export interface GenerateGeminiResult {
  text: string;
  model: string;
  response: any;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  });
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

  const candidateModels = options.models?.length ? options.models : ACTIVE_MODELS;
  const timeoutMs = options.timeoutMs ?? 25_000;
  let lastError: any = null;
  let firstNonNotFoundError: any = null;

  for (const model of candidateModels) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: options.contents,
          config: options.config,
        }),
        timeoutMs,
        `Gemini model ${model}`
      );

      if (response && response.text) {
        return {
          text: response.text,
          model,
          response,
        };
      }
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err);
      if (!firstNonNotFoundError && !msg.includes("404") && !msg.includes("NOT_FOUND")) {
        firstNonNotFoundError = err;
      }
      console.warn(`[Gemini AI] Model ${model} returned: ${msg}. Retrying with next active model...`);
    }
  }

  throw firstNonNotFoundError || lastError || new Error("Failed to generate content with available AI models.");
}
