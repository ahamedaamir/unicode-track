import type { SupabaseClient } from "@supabase/supabase-js";

export const SPEC_BUCKET_NAME = "project-specifications";
const MAX_SPEC_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

export interface ParsedDataUrl {
  buffer: Buffer;
  mimeType: string;
}

export function parseBase64DataUrl(dataUrl: string): ParsedDataUrl | null {
  if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
    return null;
  }
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return null;

  const header = dataUrl.slice(5, commaIdx);
  const base64Part = dataUrl.slice(commaIdx + 1);
  const isBase64 = header.includes(";base64");
  const mimeType = header.split(";")[0]?.trim() || "application/octet-stream";

  const buffer = isBase64
    ? Buffer.from(base64Part, "base64")
    : Buffer.from(decodeURIComponent(base64Part), "utf8");

  return { buffer, mimeType };
}

export function guessMimeType(fileName?: string): string {
  const lower = (fileName || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".docx")) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (lower.endsWith(".doc")) return "application/msword";
  if (lower.endsWith(".txt")) return "text/plain; charset=utf-8";
  if (lower.endsWith(".md")) return "text/markdown; charset=utf-8";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

/**
 * Ensures the private project specification bucket exists and uploads the original file bytes.
 */
export async function uploadProjectSpecificationDataUrl(
  supabase: SupabaseClient,
  projectId: string,
  fileName: string,
  dataUrl: string
): Promise<{ storagePath: string; fileName: string; mimeType: string } | null> {
  const parsed = parseBase64DataUrl(dataUrl);
  if (!parsed) return null;

  try {
    const { data: buckets } = await supabase.storage.listBuckets();
    const bucketExists = buckets?.some((b) => b.name === SPEC_BUCKET_NAME);
    if (!bucketExists) {
      await supabase.storage.createBucket(SPEC_BUCKET_NAME, {
        public: false,
        fileSizeLimit: MAX_SPEC_FILE_BYTES,
      });
    }

    const sanitizedName = (fileName || "Project_Specification.pdf").replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
    const storagePath = `specifications/${projectId}/${sanitizedName}`;
    const contentType = parsed.mimeType !== "application/octet-stream"
      ? parsed.mimeType
      : guessMimeType(fileName);

    const { error } = await supabase.storage
      .from(SPEC_BUCKET_NAME)
      .upload(storagePath, parsed.buffer, {
        contentType,
        upsert: true,
      });

    if (error) {
      console.warn("[ProjectSpec] Storage upload failed:", error.message);
      return null;
    }

    return { storagePath, fileName: sanitizedName, mimeType: contentType };
  } catch (err: any) {
    console.warn("[ProjectSpec] Upload exception:", err?.message || err);
    return null;
  }
}

/**
 * Downloads the original specification file uploaded by the lecturer for a project.
 */
export async function loadProjectSpecificationFile(
  supabase: SupabaseClient,
  projectId: string
): Promise<{ buffer: Buffer; fileName: string; mimeType: string } | null> {
  // 1. Check dedicated specification bucket
  try {
    const prefix = `specifications/${projectId}`;
    const { data: files } = await supabase.storage.from(SPEC_BUCKET_NAME).list(prefix);
    if (files && files.length > 0) {
      const target = files[0];
      const fullPath = `${prefix}/${target.name}`;
      const { data: blob, error } = await supabase.storage
        .from(SPEC_BUCKET_NAME)
        .download(fullPath);

      if (!error && blob) {
        const buffer = Buffer.from(await blob.arrayBuffer());
        const { data: projRow } = await supabase
          .from("projects")
          .select("requirements_pdf_name")
          .eq("id", projectId)
          .maybeSingle();

        const resolvedName = projRow?.requirements_pdf_name || target.name;
        const mimeType =
          blob.type && blob.type !== "application/octet-stream"
            ? blob.type
            : guessMimeType(resolvedName);
        return { buffer, fileName: resolvedName, mimeType };
      }
    }
  } catch {}

  // 2. Fallback: check if embedded data URL or group-assignments path exists for legacy projects
  try {
    const { data: projRow } = await supabase
      .from("projects")
      .select("requirements_pdf_name, assignment_file_path, assignment_file_name")
      .eq("id", projectId)
      .maybeSingle();

    if (
      projRow?.assignment_file_path &&
      projRow?.requirements_pdf_name &&
      projRow.assignment_file_name === projRow.requirements_pdf_name
    ) {
      const { data: blob, error } = await supabase.storage
        .from("group-assignments")
        .download(projRow.assignment_file_path);

      if (!error && blob) {
        const buffer = Buffer.from(await blob.arrayBuffer());
        const resolvedName = projRow.requirements_pdf_name || projRow.assignment_file_name;
        return {
          buffer,
          fileName: resolvedName,
          mimeType:
            blob.type && blob.type !== "application/octet-stream"
              ? blob.type
              : guessMimeType(resolvedName),
        };
      }
    }
  } catch {}

  return null;
}
