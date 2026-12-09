import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import {
  callLiveGemini,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "@/services/ai/gemini-client";

const summaryCache: Map<string, string> =
  (globalThis as any).__unicodeTrackSummaryCache ||
  ((globalThis as any).__unicodeTrackSummaryCache = new Map<string, string>());

function setCachedSummary(key: string, value: string) {
  if (summaryCache.size >= 50) {
    const oldest = summaryCache.keys().next().value;
    if (oldest) summaryCache.delete(oldest);
  }
  summaryCache.set(key, value);
}

/**
 * Server-Side AI Project Summary API with Multilingual Support (English, Sinhala, Tamil)
 * POST /api/ai/project-summary
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      text = "",
      title = "Academic Project",
      language = "en",
    }: {
      text: string;
      title?: string;
      language?: "en" | "si" | "ta";
    } = body;

    const cleanText = text.trim();
    const cleanTitle = title.trim();

    if (!cleanText) {
      return NextResponse.json(
        { success: false, error: "Project specification text is required to generate a summary." },
        { status: 400 }
      );
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Gemini AI key is not configured on the server." },
        { status: 503 }
      );
    }

    const cacheKey = crypto
      .createHash("sha256")
      .update(`${language}::${cleanTitle}::${cleanText}`)
      .digest("hex");
    const cached = summaryCache.get(cacheKey);
    if (cached) {
      return NextResponse.json({
        success: true,
        summary: cached,
        language,
        source: "gemini",
      });
    }

    let promptLanguageInstruction = "";

    if (language === "si") {
      promptLanguageInstruction = `ඔබ විශ්වවිද්‍යාල අධ්‍යයන සහායක AI කෙනෙකි. පහත දැක්වෙන විශ්වවිද්‍යාල අධ්‍යයන ව්‍යාපෘති විස්තරය සහ අවශ්‍යතා ශ්‍රී ලංකාවේ විශ්වවිද්‍යාල සිසුන්ට පහසුවෙන් තේරුම් ගත හැකි වන පරිදි ස්වාභාවික, නිවැරදි සිංහල භාෂාවෙන් (Sinhala) පැහැදිලිව සාරාංශගත කරන්න.
පහත ආකෘතිය අනුව ලියන්න:
📌 **ව්‍යාපෘති දළ විශ්ලේෂණය**
🎯 **ප්‍රධාන අරමුණු සහ අවශ්‍යතා**
📦 **භාරදිය යුතු ප්‍රධාන ප්‍රතිඵල** (GitHub කේත ගබඩාව, වාර්තා ආදිය)`;
    } else if (language === "ta") {
      promptLanguageInstruction = `நீங்கள் ஒரு பல்கலைக்கழக கல்வி உதவியாளர் AI ஆவீர்கள். கீழே கொடுக்கப்பட்டுள்ள பல்கலைக்கழக கல்வித் திட்ட விவரக்குறிப்புகள் மற்றும் தேவைகளை மாணவர்கள் எளிதாகப் புரிந்து கொள்ளும் வகையில் இயல்பான, தெளிவான தமிழ் மொழியில் (Tamil) சுருக்கமாகக் கூறவும்.
பின்வரும் கட்டமைப்பில் எழுதவும்:
📌 **திட்டத்தின் கண்ணோட்டம்**
🎯 **முக்கிய நோக்கங்கள் மற்றும் தேவைகள்**
📦 **சமர்ப்பிக்க வேண்டியவை** (GitHub களஞ்சியம், அறிக்கைகள் போன்றவை)`;
    } else {
      promptLanguageInstruction = `You are an academic university project assistant AI. Summarize the following university project specifications and requirements into a clear, high-yield, structured summary in English for undergraduate students.
Format with:
📌 **Project Overview**
🎯 **Key Objectives & Functional Scope**
📦 **Mandatory Deliverables** (Repository, documentation, reports)`;
    }

    const prompt = `${promptLanguageInstruction}

PROJECT TITLE:
${cleanTitle}

PROJECT SPECIFICATIONS & REQUIREMENTS:
${cleanText.slice(0, 24_000)}

Guidelines:
- Keep the summary informative, accurate to the source specification, and concise (under 250 words).
- Do not mention internal mark percentages or grading criteria weights.
- Focus purely on what the students must build, achieve, and submit.
- Return only the structured summary markdown.`;

    const result = await callLiveGemini({
      contents: prompt,
      systemInstruction:
        "You summarize university software engineering specifications accurately for students in English, Sinhala, or Tamil without inventing requirements.",
      models: FAST_GEMINI_MODELS,
      config: {
        temperature: 0.2,
        maxOutputTokens: 700,
      },
      timeoutMs: 16_000,
    });

    const summary = result?.text?.trim();
    if (!summary) {
      return NextResponse.json(
        { success: false, error: "AI returned an empty summary." },
        { status: 502 }
      );
    }

    setCachedSummary(cacheKey, summary);

    return NextResponse.json({
      success: true,
      summary,
      language,
      source: "gemini",
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to generate project summary." },
      { status: 500 }
    );
  }
}
