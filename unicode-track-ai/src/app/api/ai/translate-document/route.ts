import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import zlib from "zlib";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  callLiveGemini,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "@/services/ai/gemini-client";
import { extractTextFromPdfBuffer } from "@/services/ai/extract-groups";
import {
  guessMimeType,
  loadProjectSpecificationFile,
  parseBase64DataUrl,
} from "@/lib/supabase/project-specification";

const translationCache: Map<string, string> =
  (globalThis as any).__unicodeTrackTranslationCache ||
  ((globalThis as any).__unicodeTrackTranslationCache = new Map<string, string>());

function setCachedTranslation(key: string, value: string) {
  if (translationCache.size >= 30) {
    const oldest = translationCache.keys().next().value;
    if (oldest) translationCache.delete(oldest);
  }
  translationCache.set(key, value);
}

/**
 * Splits long document text cleanly along paragraph/line boundaries so multi-page
 * specifications translate in parallel without output token truncation.
 */
function splitIntoParagraphChunks(text: string, maxChunkChars = 6500): string[] {
  if (text.length <= maxChunkChars) return [text];

  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";

  for (const para of paragraphs) {
    if (para.length > maxChunkChars) {
      if (current.trim()) {
        chunks.push(current.trim());
        current = "";
      }
      const lines = para.split("\n");
      let lineBuf = "";
      for (const line of lines) {
        if (lineBuf.length + line.length + 1 > maxChunkChars && lineBuf.trim()) {
          chunks.push(lineBuf.trim());
          lineBuf = line;
        } else {
          lineBuf += (lineBuf ? "\n" : "") + line;
        }
      }
      if (lineBuf.trim()) chunks.push(lineBuf.trim());
      continue;
    }

    if (current.length + para.length + 2 > maxChunkChars && current.trim()) {
      chunks.push(current.trim());
      current = para;
    } else {
      current += (current ? "\n\n" : "") + para;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/**
 * Extracts readable paragraph text from a .docx ZIP archive using built-in zlib.
 */
function extractTextFromDocxBuffer(buf: Buffer): string {
  try {
    let offset = 0;
    while (offset + 30 < buf.length) {
      if (buf.readUInt32LE(offset) !== 0x04034b50) {
        offset++;
        continue;
      }
      const compressionMethod = buf.readUInt16LE(offset + 8);
      const compressedSize = buf.readUInt32LE(offset + 18);
      const fileNameLength = buf.readUInt16LE(offset + 26);
      const extraFieldLength = buf.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const nameEnd = nameStart + fileNameLength;
      const entryName = buf.subarray(nameStart, nameEnd).toString("utf8");
      const dataStart = nameEnd + extraFieldLength;
      const dataEnd = dataStart + compressedSize;

      if (entryName === "word/document.xml" && dataEnd <= buf.length && compressedSize > 0) {
        const raw = buf.subarray(dataStart, dataEnd);
        const xmlBuf = compressionMethod === 8 ? zlib.inflateRawSync(raw) : raw;
        const xml = xmlBuf.toString("utf8");
        return xml
          .replace(/<\/w:p>/g, "\n")
          .replace(/<w:br\s*\/?>/g, "\n")
          .replace(/<w:tab\s*\/?>/g, "\t")
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      }
      offset = Math.max(dataEnd, offset + 30);
    }
  } catch {
    // ignore malformed archive
  }
  return "";
}

/**
 * POST /api/ai/translate-document
 * Translates the original lecturer-uploaded project specification file
 * into natural Sinhala (si) or Tamil (ta).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      projectId = "",
      fileDataUrl = "",
      fileName: clientFileName = "",
      title = "Project Specification",
      language,
    }: {
      projectId?: string;
      fileDataUrl?: string;
      fileName?: string;
      title?: string;
      language: "si" | "ta";
    } = body;

    if (language !== "si" && language !== "ta") {
      return NextResponse.json(
        { success: false, error: "Please select Sinhala or Tamil as the target language." },
        { status: 400 }
      );
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Gemini AI key is not configured on the server." },
        { status: 500 }
      );
    }

    let fileBuffer: Buffer | null = null;
    let resolvedFileName = clientFileName || "Project_Specification.pdf";
    let resolvedMimeType = guessMimeType(resolvedFileName);

    // 1. Load exact original file from data URL or Supabase Storage
    const parsedDataUrl = fileDataUrl ? parseBase64DataUrl(fileDataUrl) : null;
    if (parsedDataUrl && parsedDataUrl.buffer.length > 0) {
      fileBuffer = parsedDataUrl.buffer;
      if (parsedDataUrl.mimeType !== "application/octet-stream") {
        resolvedMimeType = parsedDataUrl.mimeType;
      }
    } else if (projectId && isSupabaseConfigured()) {
      const supabase = createAdminClient() || createClient();
      const storedFile = await loadProjectSpecificationFile(supabase, projectId);
      if (storedFile) {
        fileBuffer = storedFile.buffer;
        resolvedFileName = storedFile.fileName || resolvedFileName;
        resolvedMimeType = storedFile.mimeType || resolvedMimeType;
      }
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Original uploaded document could not be found in storage. Ask the lecturer to re-upload the specification file.",
        },
        { status: 404 }
      );
    }

    // Content-hash cache check for instantaneous repeat loads
    const contentHash = crypto.createHash("sha256").update(fileBuffer).digest("hex");
    const cacheKey = `${contentHash}:${language}`;
    const cached = translationCache.get(cacheKey);
    if (cached) {
      return NextResponse.json({
        success: true,
        translatedText: cached,
        language,
        fileName: resolvedFileName,
        mimeType: resolvedMimeType,
      });
    }

    const targetLanguageLabel =
      language === "si" ? "Sinhala (සිංහල)" : "Tamil (தமிழ்)";

    const systemInstruction = `You are a professional bilingual university academic translator specializing in computer science and software engineering.
Translate the ENTIRE contents of the provided project specification accurately into natural, clear, formal ${targetLanguageLabel}.

Rules:
- Translate EVERY section, heading, paragraph, requirement, deliverable, list item, note, and schedule in full (do NOT summarize, omit, or add commentary).
- Preserve section structure, headings, numbering, and bullet points clearly using plain text formatting.
- Keep technical programming terms, library names, filenames, URLs, course codes, and identifiers in English or in parentheses alongside the ${targetLanguageLabel} translation where helpful (e.g., API, GitHub, ER Diagram, C, SQL).
- Output ONLY the translated document content cleanly in ${targetLanguageLabel}.`;

    const lowerName = resolvedFileName.toLowerCase();
    const isPdf = resolvedMimeType === "application/pdf" || lowerName.endsWith(".pdf");
    const isDocx =
      lowerName.endsWith(".docx") ||
      resolvedMimeType.includes("wordprocessingml.document");
    const isImage = resolvedMimeType.startsWith("image/");
    const isPlainText =
      resolvedMimeType.startsWith("text/") ||
      /\.(txt|md|csv|json)$/i.test(lowerName);

    let extractedText = "";

    if (isPdf) {
      try {
        const res = await extractTextFromPdfBuffer(fileBuffer);
        if (res?.text) {
          extractedText = res.text.trim();
        }
      } catch {
        // Fallback below to Gemini multimodal inlineData
      }
    } else if (isDocx) {
      extractedText = extractTextFromDocxBuffer(fileBuffer);
    } else if (isPlainText) {
      extractedText = fileBuffer.toString("utf8").trim();
    }

    let translatedText = "";

    if (extractedText && extractedText.length >= 25) {
      const chunks = splitIntoParagraphChunks(extractedText, 6500);

      if (chunks.length === 1) {
        const prompt = `DOCUMENT NAME: ${resolvedFileName}\nPROJECT TITLE: ${title}\n\nORIGINAL DOCUMENT TEXT:\n${chunks[0]}`;
        const result = await callLiveGemini({
          contents: prompt,
          systemInstruction,
          models: FAST_GEMINI_MODELS,
          config: { temperature: 0.1, maxOutputTokens: 4096 },
          timeoutMs: 35_000,
        });
        translatedText = result.text?.trim() || "";
      } else {
        // Parallel chunk translation with bounded concurrency of 3
        const results: string[] = new Array(chunks.length);
        let nextIdx = 0;
        await Promise.all(
          Array.from({ length: Math.min(3, chunks.length) }, async () => {
            while (true) {
              const idx = nextIdx++;
              if (idx >= chunks.length) break;
              const prompt = `DOCUMENT NAME: ${resolvedFileName} (Part ${idx + 1} of ${chunks.length})\nPROJECT TITLE: ${title}\n\nTRANSLATE THIS SECTION IN FULL:\n${chunks[idx]}`;
              const res = await callLiveGemini({
                contents: prompt,
                systemInstruction,
                models: FAST_GEMINI_MODELS,
                config: { temperature: 0.1, maxOutputTokens: 4096 },
                timeoutMs: 35_000,
              });
              results[idx] = res.text?.trim() || "";
            }
          })
        );
        translatedText = results.filter(Boolean).join("\n\n");
      }
    } else if (isPdf || isImage) {
      // Scanned/image-only PDF or image document -> pass exact binary directly to Gemini Vision
      const result = await callLiveGemini({
        contents: [
          {
            inlineData: {
              mimeType: resolvedMimeType,
              data: fileBuffer.toString("base64"),
            },
          },
          {
            text: `DOCUMENT NAME: ${resolvedFileName}\nPROJECT TITLE: ${title}\n\nTranslate every visible section and item of this document into ${targetLanguageLabel} in full.`,
          },
        ],
        systemInstruction,
        models: FAST_GEMINI_MODELS,
        config: { temperature: 0.1, maxOutputTokens: 4096 },
        timeoutMs: 45_000,
      });
      translatedText = result.text?.trim() || "";
    } else {
      return NextResponse.json(
        {
          success: false,
          error:
            "This file format could not be read for automatic translation. Please ask the lecturer to upload a PDF, DOCX, or TXT file.",
        },
        { status: 400 }
      );
    }

    if (!translatedText) {
      return NextResponse.json(
        { success: false, error: "Translation returned empty content. Please try again." },
        { status: 502 }
      );
    }

    setCachedTranslation(cacheKey, translatedText);

    return NextResponse.json({
      success: true,
      translatedText,
      language,
      fileName: resolvedFileName,
      mimeType: resolvedMimeType,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to translate project document." },
      { status: 500 }
    );
  }
}
