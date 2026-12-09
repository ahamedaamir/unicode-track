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

const globalClientCache: { apiKey?: string; client?: GoogleGenAI } =
  (globalThis as any).__unicodeTrackGeminiClient ||
  ((globalThis as any).__unicodeTrackGeminiClient = {});

/**
 * Creates or reuses an authenticated GoogleGenAI client instance for the active API key.
 */
export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  if (globalClientCache.client && globalClientCache.apiKey === apiKey) {
    return globalClientCache.client;
  }

  const client = new GoogleGenAI({ apiKey });
  globalClientCache.apiKey = apiKey;
  globalClientCache.client = client;
  return client;
}

/**
 * Supported production Gemini models ordered by speed/latency vs reasoning depth.
 */
export const FAST_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;

export const BALANCED_GEMINI_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const;

const ACTIVE_MODELS: readonly string[] = FAST_GEMINI_MODELS;

interface ModelHealthEntry {
  notFoundUntil?: number;
  rateLimitedUntil?: number;
  transientFailUntil?: number;
  lastSuccessAt?: number;
}

const modelHealthMap: Map<string, ModelHealthEntry> =
  (globalThis as any).__unicodeTrackGeminiHealth ||
  ((globalThis as any).__unicodeTrackGeminiHealth = new Map<string, ModelHealthEntry>());

function prioritizeHealthyModels(candidates: readonly string[]): string[] {
  const now = Date.now();
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const m of candidates) {
    if (!seen.has(m)) {
      seen.add(m);
      deduped.push(m);
    }
  }

  const healthy: string[] = [];
  const cooledDown: string[] = [];

  for (const model of deduped) {
    const h = modelHealthMap.get(model);
    if (
      h &&
      ((h.notFoundUntil && h.notFoundUntil > now) ||
        (h.rateLimitedUntil && h.rateLimitedUntil > now) ||
        (h.transientFailUntil && h.transientFailUntil > now))
    ) {
      cooledDown.push(model);
    } else {
      healthy.push(model);
    }
  }

  // Prefer the most recently proven healthy model at the front when all else is healthy
  healthy.sort((a, b) => {
    const aSucc = modelHealthMap.get(a)?.lastSuccessAt ?? 0;
    const bSucc = modelHealthMap.get(b)?.lastSuccessAt ?? 0;
    if (aSucc !== bSucc && (aSucc > 0 || bSucc > 0)) {
      // Only promote a recently succeeding model if it's within the first few tiers
      const aIdx = deduped.indexOf(a);
      const bIdx = deduped.indexOf(b);
      if (Math.abs(aIdx - bIdx) <= 2) {
        return bSucc - aSucc;
      }
    }
    return deduped.indexOf(a) - deduped.indexOf(b);
  });

  // Always keep cooled-down models at the tail as a last resort if every healthy model fails
  return healthy.length > 0 ? [...healthy, ...cooledDown] : deduped;
}

function recordModelSuccess(model: string) {
  modelHealthMap.set(model, { lastSuccessAt: Date.now() });
}

function recordModelFailure(model: string, msg: string) {
  const now = Date.now();
  const prev = modelHealthMap.get(model) || {};
  const lower = msg.toLowerCase();

  if (lower.includes("404") || lower.includes("not_found") || lower.includes("not found")) {
    modelHealthMap.set(model, { ...prev, notFoundUntil: now + 10 * 60_000 });
  } else if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    modelHealthMap.set(model, { ...prev, rateLimitedUntil: now + 45_000 });
  } else if (lower.includes("timed out") || lower.includes("503") || lower.includes("unavailable")) {
    modelHealthMap.set(model, { ...prev, transientFailUntil: now + 15_000 });
  }
}

export interface GenerateGeminiOptions {
  contents: any;
  config?: Record<string, any>;
  systemInstruction?: string;
  timeoutMs?: number;
  models?: readonly string[];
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
 * Calls live Gemini AI with health-aware automatic failover between supported active models.
 */
export async function callLiveGemini(
  options: GenerateGeminiOptions
): Promise<GenerateGeminiResult> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error("AI API key is not configured in environment variables.");
  }

  const baseModels = options.models?.length ? options.models : ACTIVE_MODELS;
  const candidateModels = prioritizeHealthyModels(baseModels);
  const timeoutMs = options.timeoutMs ?? 25_000;
  let lastError: any = null;
  let firstNonNotFoundError: any = null;

  const mergedConfig = options.systemInstruction
    ? {
        ...(options.config || {}),
        systemInstruction: options.config?.systemInstruction ?? options.systemInstruction,
      }
    : options.config;

  for (const model of candidateModels) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: options.contents,
          config: mergedConfig,
        }),
        timeoutMs,
        `Gemini model ${model}`
      );

      if (response && response.text && response.text.trim()) {
        recordModelSuccess(model);
        return {
          text: response.text,
          model,
          response,
        };
      }

      lastError = new Error(`Gemini model ${model} returned an empty response.`);
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err);
      recordModelFailure(model, msg);

      const lower = msg.toLowerCase();
      // Fail fast on deterministic request/key errors that won't be fixed by switching models
      if (
        lower.includes("api key not valid") ||
        lower.includes("api_key_invalid") ||
        lower.includes("permission_denied")
      ) {
        throw err;
      }

      if (!firstNonNotFoundError && !msg.includes("404") && !msg.includes("NOT_FOUND")) {
        firstNonNotFoundError = err;
      }
      console.warn(`[Gemini AI] Model ${model} returned: ${msg}. Retrying with next active model...`);
    }
  }

  throw firstNonNotFoundError || lastError || new Error("Failed to generate content with available AI models.");
}

/**
 * Extracts and parses strict JSON from a Gemini text response, stripping any markdown fences
 * or stray leading/trailing commentary.
 */
export function parseGeminiJson<T = any>(rawText: string): T {
  const trimmed = (rawText || "").trim();
  if (!trimmed) {
    throw new Error("Empty JSON response from Gemini AI.");
  }

  const clean = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(clean) as T;
  } catch {
    const objStart = clean.indexOf("{");
    const arrStart = clean.indexOf("[");
    const useArr = arrStart !== -1 && (objStart === -1 || arrStart < objStart);
    const startIdx = useArr ? arrStart : objStart;
    const endIdx = useArr ? clean.lastIndexOf("]") : clean.lastIndexOf("}");

    if (startIdx !== -1 && endIdx > startIdx) {
      return JSON.parse(clean.substring(startIdx, endIdx + 1)) as T;
    }
    throw new Error("Invalid or unparseable JSON structure returned by Gemini AI.");
  }
}

export interface CallLiveGeminiJsonOptions<T> extends GenerateGeminiOptions {
  validate?: (raw: unknown) => T;
}

/**
 * Calls live Gemini AI expecting JSON output, parses & optionally validates it,
 * and retries once on a secondary model if parsing/validation fails.
 */
export async function callLiveGeminiJson<T = any>(
  options: CallLiveGeminiJsonOptions<T>
): Promise<{ data: T; model: string; rawText: string }> {
  const baseModels = options.models?.length ? options.models : ACTIVE_MODELS;
  const ordered = prioritizeHealthyModels(baseModels);

  const attempt = async (modelsToUse: readonly string[]) => {
    const res = await callLiveGemini({
      ...options,
      models: modelsToUse,
      config: {
        ...(options.config || {}),
        responseMimeType: "application/json",
      },
    });
    const parsed = parseGeminiJson<unknown>(res.text);
    const data = options.validate ? options.validate(parsed) : (parsed as T);
    return { data, model: res.model, rawText: res.text };
  };

  try {
    return await attempt(ordered);
  } catch (firstErr: any) {
    const msg = String(firstErr?.message || firstErr).toLowerCase();
    const isParseOrValidation =
      msg.includes("json") ||
      msg.includes("unexpected token") ||
      msg.includes("zod") ||
      msg.includes("invalid");

    if (isParseOrValidation && ordered.length > 1) {
      // Retry once starting with the next model in the chain
      return await attempt(ordered.slice(1));
    }
    throw firstErr;
  }
}
