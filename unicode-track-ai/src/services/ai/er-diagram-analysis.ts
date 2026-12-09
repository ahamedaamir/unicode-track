import {
  BALANCED_GEMINI_MODELS,
  callLiveGeminiJson,
  getGeminiApiKey,
} from "./gemini-client";
import { parseBase64DataUrl } from "@/lib/supabase/project-specification";
import {
  ERDiagramSubmission,
  ERDiagramAIAnalysis,
  ProjectDatabaseDesignConfig,
  ERDiagramRubricCriterion,
  DEFAULT_ER_DIAGRAM_RUBRIC,
  erDiagramAnalysisResponseSchema,
  ERDiagramAnalysisResponse,
  ERCriterionEvaluation,
} from "@/types/er-diagram";
import { RepositoryFileNode } from "@/services/github/repositories";

export interface AnalyzeERDiagramInput {
  projectId: string;
  groupId: string;
  submission: ERDiagramSubmission;
  requirementsText?: string;
  databaseConfig?: ProjectDatabaseDesignConfig;
  rubricCriteria?: ERDiagramRubricCriterion[];
  repoFiles?: RepositoryFileNode[];
  commitSha?: string;
  diagramMedia?: {
    dataBase64: string;
    mimeType: string;
  };
}

const ER_SYSTEM_INSTRUCTION = `You are an expert University Database Systems Professor and Principal Data Architect evaluating an academic capstone database design and ER diagram.
Rules:
1. Inspect the attached ER diagram image/PDF (if provided) AND the retrieved GitHub database schema files carefully.
2. If the ER diagram image/PDF is NOT attached, do NOT invent diagram elements—mark purely visual diagram checks as "Cannot determine from diagram" and focus on the SQL/ORM schema consistency.
3. Never invent requirements not specified by the lecturer, and never cite tables or columns that do not appear in the repository schema or diagram.
4. Do NOT sum or compute totalSuggestedScore; return individual criterion suggestedMarks and the platform will compute totals.
5. Respond ONLY with strict valid JSON matching the requested schema.`;

/**
 * Scans repository file tree to locate database schema files, DDL statements,
 * migration scripts, and entity/model classes.
 */
export function extractDatabaseSchemaFiles(nodes: RepositoryFileNode[]): { path: string; content: string }[] {
  const schemaFiles: { path: string; content: string; rank: number }[] = [];

  function traverse(node: RepositoryFileNode) {
    if (node.type === "file" && node.content) {
      const lowerPath = node.path.toLowerCase();
      if (/node_modules\/|\.next\/|dist\/|build\//i.test(lowerPath)) {
        return;
      }
      const isSql = lowerPath.endsWith(".sql");
      const isPrisma = lowerPath.endsWith(".prisma");
      const hasDdl =
        node.content.includes("CREATE TABLE") ||
        node.content.includes("PRIMARY KEY") ||
        node.content.includes("FOREIGN KEY");
      const isModelPath =
        lowerPath.includes("schema") ||
        lowerPath.includes("migration") ||
        lowerPath.includes("model") ||
        lowerPath.includes("entities") ||
        lowerPath.includes("entity") ||
        lowerPath.includes("database");

      if (isSql || isPrisma || isModelPath || hasDdl) {
        const rank = isSql ? 100 : isPrisma ? 95 : hasDdl ? 85 : 60;
        schemaFiles.push({
          path: node.path,
          content: node.content.slice(0, 9000),
          rank,
        });
      }
    }

    if (node.children) {
      for (const child of node.children) {
        traverse(child);
      }
    }
  }

  for (const node of nodes) {
    traverse(node);
  }

  schemaFiles.sort((a, b) => b.rank - a.rank);

  const selected: { path: string; content: string }[] = [];
  let totalChars = 0;
  for (const f of schemaFiles.slice(0, 16)) {
    if (totalChars >= 65_000) break;
    const content = f.content.slice(0, 65_000 - totalChars);
    selected.push({ path: f.path, content });
    totalChars += content.length;
  }
  return selected;
}

/**
 * Builds the academic evaluation prompt for Gemini ER Diagram Analysis.
 */
function buildERAnalysisPrompt(
  input: AnalyzeERDiagramInput,
  schemaFiles: { path: string; content: string }[],
  hasVisualDiagram: boolean
): string {
  const { submission, requirementsText, databaseConfig, rubricCriteria } = input;
  const criteria = rubricCriteria && rubricCriteria.length > 0 ? rubricCriteria : DEFAULT_ER_DIAGRAM_RUBRIC;

  const expectedEntitiesList =
    databaseConfig?.expectedEntities && databaseConfig.expectedEntities.length > 0
      ? databaseConfig.expectedEntities.join(", ")
      : "Not explicitly enumerated; infer core entities from the Project Specification.";

  const expectedRelationshipsList =
    databaseConfig?.expectedRelationships && databaseConfig.expectedRelationships.length > 0
      ? databaseConfig.expectedRelationships.join("\n- ")
      : "Infer expected 1:1, 1:N, and M:N relationships from the Project Specification.";

  const sqlSchemasPayload =
    schemaFiles.length > 0
      ? schemaFiles
          .map((f) => `FILE: ${f.path}\n\`\`\`sql\n${f.content}\n\`\`\``)
          .join("\n\n")
      : "NO_DATABASE_SCHEMA_FOUND";

  const rubricDescription = criteria
    .map(
      (c, idx) =>
        `${idx + 1}. [ID: "${c.id}"] ${c.name} (Max Marks: ${c.maxMarks})\n   Description: ${c.description}`
    )
    .join("\n");

  return `Evaluate the student group's database design and ER diagram submission.

### 1. PROJECT SPECIFICATION:
${requirementsText?.trim() || "No explicit project specification text provided; evaluate against standard relational database principles and lecturer expectations below."}

### 2. LECTURER'S EXPECTED DATABASE DESIGN & CONSTRAINTS:
- Overview: ${databaseConfig?.expectedDesignDescription || "Standard normalized relational database design supporting the project specification."}
- Expected Entities: ${expectedEntitiesList}
- Expected Key Relationships:
- ${expectedRelationshipsList}
${databaseConfig?.expectedConstraints?.length ? `- Expected Constraints: ${databaseConfig.expectedConstraints.join("; ")}` : ""}

### 3. STUDENT SUBMITTED ER DIAGRAM:
- Visual Diagram Attached: ${hasVisualDiagram ? "YES (Inspect the attached ER diagram image/PDF thoroughly)" : "NO (Only submission metadata and GitHub schema files are available)"}
- File Name: ${submission.fileName}
- File Type: ${submission.fileType}
- Version: ${submission.version}
- Submission Note: ${submission.versionNote || "None provided"}

### 4. ACTUAL REPOSITORY DATABASE SCHEMA FILES IN GITHUB (${schemaFiles.length} file(s)):
${sqlSchemasPayload}

### 5. EVALUATION RUBRIC (Evaluate EVERY criterion in exact order):
${rubricDescription}

---
### EVALUATION INSTRUCTIONS:
1. Thoroughly evaluate the ER diagram design across:
   - Entities: missing entities, duplicate entities, atomic attributes.
   - Keys: Primary Keys (PKs), Foreign Keys (FKs), surrogate/composite keys, referential integrity.
   - Relationships & Cardinalities: 1:1, 1:N, M:N (requiring associative bridge tables).
   - Normalization: 1NF/2NF/3NF compliance, transitive dependencies, repeating groups.
   - ER to Implementation Consistency: Compare the ER diagram against the GitHub schema files above. If NO_DATABASE_SCHEMA_FOUND, set "sqlSchemaVerified": false, note "Database implementation could not be verified because relevant schema files were not found.", and score implementation consistency accordingly.
2. For each detected issue:
   - Provide title, severity ("Critical" | "Major" | "Minor" | "Suggestion"), category ("entities" | "keys" | "relationships" | "normalization" | "sql_implementation"), status ("Definitely incorrect" | "Potentially incorrect" | "Missing or incomplete" | "Cannot determine from diagram"), explanation, expectedCorrection, relatedElement, relevantCodeFile, codeLineRange, and confidenceLevel ("High" | "Medium" | "Low").
3. Return one entry in "criterionEvaluations" for EVERY rubric criterion above with exact "criterionId", "criterionName", numeric "suggestedMarks" (0 to maxMarks), "explanation", "supportingEvidence", and "identifiedProblems".

### OUTPUT JSON SCHEMA:
{
  "summary": "Executive pedagogical summary of ER diagram and database implementation...",
  "overallCorrectnessScore": 82,
  "completenessScore": 85,
  "implementationConsistencyScore": 78,
  "missingEntities": ["..."],
  "missingAttributes": ["..."],
  "incorrectKeys": ["..."],
  "cardinalityProblems": ["..."],
  "normalizationConcerns": ["..."],
  "sqlImplementationDiscrepancies": ["..."],
  "issues": [
    {
      "title": "Issue title",
      "severity": "Critical",
      "category": "relationships",
      "explanation": "Detailed explanation...",
      "expectedCorrection": "Correction guidance...",
      "relatedElement": "EventRegistrations",
      "relevantCodeFile": "database/schema.sql",
      "codeLineRange": "L32-L42",
      "confidenceLevel": "High",
      "status": "Definitely incorrect"
    }
  ],
  "criterionEvaluations": [
    {
      "criterionId": "er-crit-1",
      "criterionName": "ER Diagram Completeness",
      "suggestedMarks": 13,
      "explanation": "Evaluation of diagram completeness...",
      "supportingEvidence": "Evidence cited...",
      "identifiedProblems": ["Problem 1"]
    }
  ],
  "recommendations": ["Actionable recommendation 1"],
  "sqlSchemaVerified": true,
  "sqlVerificationNote": "Verified against database/schema.sql..."
}`;
}

function resolveDiagramMedia(input: AnalyzeERDiagramInput): { dataBase64: string; mimeType: string } | null {
  if (input.diagramMedia?.dataBase64 && input.diagramMedia?.mimeType) {
    return input.diagramMedia;
  }
  const url = input.submission.fileUrl || "";
  if (url.startsWith("data:")) {
    const parsed = parseBase64DataUrl(url);
    if (parsed && parsed.buffer.length > 0 && parsed.buffer.length <= 15 * 1024 * 1024) {
      return {
        dataBase64: parsed.buffer.toString("base64"),
        mimeType: parsed.mimeType,
      };
    }
  }
  return null;
}

/**
 * Main Service Method: Analyzes ER Diagram and Compares With GitHub SQL Implementation
 */
export async function analyzeERDiagramWithGemini(
  input: AnalyzeERDiagramInput
): Promise<ERDiagramAIAnalysis> {
  const { submission, rubricCriteria } = input;
  const criteria = rubricCriteria && rubricCriteria.length > 0 ? rubricCriteria : DEFAULT_ER_DIAGRAM_RUBRIC;

  const repoFiles = input.repoFiles || [];
  const schemaFiles = extractDatabaseSchemaFiles(repoFiles);

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("Gemini API key is not configured in environment variables.");
  }

  const diagramMedia = resolveDiagramMedia(input);
  const prompt = buildERAnalysisPrompt(input, schemaFiles, Boolean(diagramMedia));

  const contents = diagramMedia
    ? [
        {
          inlineData: {
            data: diagramMedia.dataBase64,
            mimeType: diagramMedia.mimeType,
          },
        },
        { text: prompt },
      ]
    : prompt;

  const { data: parsedResponse, model: activeModelUsed } = await callLiveGeminiJson<ERDiagramAnalysisResponse>({
    contents,
    systemInstruction: ER_SYSTEM_INSTRUCTION,
    models: BALANCED_GEMINI_MODELS,
    config: {
      temperature: 0.15,
      maxOutputTokens: 3200,
    },
    timeoutMs: 28_000,
    validate: (raw) => erDiagramAnalysisResponseSchema.parse(raw),
  });

  // Validate criterion evaluations and compute application-side marks
  const validatedCriteria: ERCriterionEvaluation[] = criteria.map((criterion, idx) => {
    const normName = criterion.name.trim().toLowerCase();
    const found =
      parsedResponse.criterionEvaluations?.find(
        (c) =>
          c.criterionId === criterion.id ||
          c.criterionName?.trim().toLowerCase() === normName
      ) ||
      parsedResponse.criterionEvaluations?.find((c) => {
        const cn = c.criterionName?.trim().toLowerCase() || "";
        return cn && (cn.includes(normName) || normName.includes(cn));
      }) ||
      (parsedResponse.criterionEvaluations?.length === criteria.length
        ? parsedResponse.criterionEvaluations[idx]
        : undefined);

    if (!found || typeof found.suggestedMarks !== "number" || !Number.isFinite(found.suggestedMarks)) {
      throw new Error(
        `Gemini did not return valid marks for ER rubric criterion: ${criterion.name}.`
      );
    }

    const rawScore = Math.max(0, Math.min(criterion.maxMarks, Math.round(found.suggestedMarks * 10) / 10));

    return {
      criterionId: criterion.id,
      criterionName: criterion.name,
      maxMarks: criterion.maxMarks,
      suggestedMarks: rawScore,
      finalMarks: rawScore,
      explanation: found.explanation,
      supportingEvidence:
        found.supportingEvidence || "Derived from ER diagram and repository schema inspection.",
      identifiedProblems: Array.isArray(found.identifiedProblems) ? found.identifiedProblems : [],
    };
  });

  const totalSuggestedScore =
    Math.round(validatedCriteria.reduce((sum, c) => sum + c.finalMarks, 0) * 10) / 10;
  const maxMarks = criteria.reduce((sum, c) => sum + c.maxMarks, 0) || 100;
  const computedPct = maxMarks > 0 ? Math.round((totalSuggestedScore / maxMarks) * 100) : 0;

  const analysisId = `er-analysis-${submission.id}-${Date.now()}`;
  const now = new Date().toISOString();

  return {
    id: analysisId,
    submissionId: submission.id,
    version: submission.version,
    analyzedAt: now,
    aiModel: activeModelUsed,
    overallCorrectnessScore: parsedResponse.overallCorrectnessScore ?? computedPct,
    completenessScore: parsedResponse.completenessScore ?? computedPct,
    implementationConsistencyScore:
      parsedResponse.implementationConsistencyScore ?? (schemaFiles.length > 0 ? computedPct : 0),
    totalSuggestedScore,
    maxMarks,
    summary: parsedResponse.summary,
    missingEntities: parsedResponse.missingEntities || [],
    missingAttributes: parsedResponse.missingAttributes || [],
    incorrectKeys: parsedResponse.incorrectKeys || [],
    cardinalityProblems: parsedResponse.cardinalityProblems || [],
    normalizationConcerns: parsedResponse.normalizationConcerns || [],
    sqlImplementationDiscrepancies: parsedResponse.sqlImplementationDiscrepancies || [],
    issues: (parsedResponse.issues || []).map((iss, idx) => ({
      ...iss,
      id: iss.title ? `iss-${idx}-${Date.now()}` : `iss-${idx}`,
    })),
    criterionEvaluations: validatedCriteria,
    recommendations: parsedResponse.recommendations || [],
    repositoryCommitSha: input.commitSha || "HEAD",
    sqlSchemaVerified: parsedResponse.sqlSchemaVerified,
    sqlVerificationNote: parsedResponse.sqlVerificationNote,
  };
}
