import { jsPDF } from "jspdf";
import type {
  MarksPdfMemberInput,
  MarksPdfProjectInput,
  MarksPdfTargetInput,
  StructuredMarksReport,
} from "@/services/ai/marks-report";

/**
 * Sanitizes strings so jsPDF's standard Helvetica (WinAnsi) renders cleanly without garbled glyphs.
 */
export function pdfSafeText(raw: string | undefined | null): string {
  if (!raw) return "";
  return String(raw)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u25CF\u25CB]/g, "-")
    .replace(/\u2713|\u2714/g, "[OK]")
    .replace(/\u2715|\u2716|\u2717/g, "[X]")
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export interface GeneratedPdfResult {
  filename: string;
  pageCount: number;
}

/**
 * Formats a member entry emphasizing their Index Number (studentId) clearly.
 * Handles both structured { name, studentId } and legacy "Full Name (IT230001)" strings.
 */
function formatMemberIndexEntry(m: MarksPdfMemberInput): string {
  const sid = (m.studentId || "").trim();
  const rawName = (m.name || "").trim();
  if (sid) {
    return rawName && rawName.toLowerCase() !== sid.toLowerCase()
      ? `${sid} - ${rawName}`
      : sid;
  }
  const parenMatch = rawName.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const cleanName = parenMatch[1].trim();
    const extractedId = parenMatch[2].trim();
    return cleanName ? `${extractedId} - ${cleanName}` : extractedId;
  }
  return rawName || "-";
}

function resolveGroupLabel(target: MarksPdfTargetInput, index: number, isGroup: boolean): string {
  if (!isGroup) {
    return String(index + 1);
  }
  if (target.groupNumber !== undefined && target.groupNumber !== null && String(target.groupNumber).trim()) {
    return `Group ${String(target.groupNumber).trim()}`;
  }
  const match = target.targetName.match(/(\d+)/);
  if (match) {
    return `Group ${match[1]}`;
  }
  return target.targetName || `Group ${index + 1}`;
}

function buildMembersIndexLines(
  target: MarksPdfTargetInput,
  isGroup: boolean
): string[] {
  if (target.members && target.members.length > 0) {
    return target.members.map(formatMemberIndexEntry);
  }
  if (!isGroup && target.targetName) {
    return [formatMemberIndexEntry({ name: target.targetName, commitsCount: 0 })];
  }
  return ["No members listed"];
}

export function renderEvaluationMarksPdf(
  input: MarksPdfProjectInput,
  report: StructuredMarksReport
): GeneratedPdfResult {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const margin = 14;
  const contentW = pageWidth - margin * 2; // 182
  const bottomLimit = pageHeight - 19; // 278

  const isGroup = input.projectType === "group";
  const isSingle = input.scope === "single" && input.targets.length === 1;
  const singleTarget = isSingle ? input.targets[0] : null;

  let y = 14;
  const generatedDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const drawRunningHeader = () => {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageWidth, 12, "F");
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 12, pageWidth - margin, 12);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(`${input.courseCode} - ${input.projectTitle}`), margin, 8);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(`Batch ${input.batch}`), pageWidth - margin, 8, { align: "right" });
  };

  const addNewPage = () => {
    doc.addPage();
    drawRunningHeader();
    y = 18;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      addNewPage();
      return true;
    }
    return false;
  };

  // ============================================================================
  // 1. CLEAN HEADER BANNER
  // ============================================================================
  const titleLines = doc.splitTextToSize(pdfSafeText(input.projectTitle), contentW - 52);
  const bannerHeight = 25 + Math.max(0, titleLines.length - 1) * 5.5;

  doc.setFillColor(13, 20, 36);
  doc.roundedRect(margin, y, contentW, bannerHeight, 2.5, 2.5, "F");
  doc.setFillColor(20, 184, 166);
  doc.rect(margin, y, 3, bannerHeight, "F");

  // Draw UniCodeTrack vector mark on top-right of banner
  const iconBoxX = margin + contentW - 36;
  const iconBoxY = y + 4.5;
  const iconS = 9;
  doc.setFillColor(20, 29, 49);
  doc.setDrawColor(51, 65, 85);
  doc.roundedRect(iconBoxX, iconBoxY, iconS, iconS, 2, 2, "FD");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.55);
  doc.line(iconBoxX + 3.1, iconBoxY + 2.8, iconBoxX + 1.8, iconBoxY + 4.5);
  doc.line(iconBoxX + 1.8, iconBoxY + 4.5, iconBoxX + 3.1, iconBoxY + 6.2);
  doc.line(iconBoxX + 5.9, iconBoxY + 2.8, iconBoxX + 7.2, iconBoxY + 4.5);
  doc.line(iconBoxX + 7.2, iconBoxY + 4.5, iconBoxX + 5.9, iconBoxY + 6.2);
  doc.setDrawColor(115, 130, 246);
  doc.line(iconBoxX + 3.7, iconBoxY + 6.1, iconBoxX + 5.3, iconBoxY + 2.9);
  doc.setFillColor(115, 130, 246);
  doc.circle(iconBoxX + 3.7, iconBoxY + 6.1, 0.45, "F");
  doc.circle(iconBoxX + 4.5, iconBoxY + 4.5, 0.45, "F");
  doc.setFillColor(255, 255, 255);
  doc.circle(iconBoxX + 5.3, iconBoxY + 2.9, 0.5, "F");
  doc.setLineWidth(0.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text("UniCodeTrack", iconBoxX + iconS + 2, iconBoxY + 4.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5);
  doc.setTextColor(148, 163, 184);
  doc.text("BUILD . TRACK . EVALUATE", iconBoxX + iconS + 2, iconBoxY + 7.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(94, 234, 212);
  doc.text(
    isGroup ? "EVALUATION MARKS SHEET (GROUPS)" : "EVALUATION MARKS SHEET (INDIVIDUAL)",
    margin + 7,
    y + 6.5
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.setTextColor(255, 255, 255);
  doc.text(titleLines, margin + 7, y + 13);

  const metaY = y + 14 + titleLines.length * 5.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(203, 213, 225);
  const metaLine = [
    `Course: ${input.courseCode}${input.courseName ? ` (${input.courseName})` : ""}`,
    `Batch: ${input.batch}`,
    `Date: ${generatedDate}`,
  ].join("  |  ");
  doc.text(pdfSafeText(metaLine), margin + 7, metaY);

  y += bannerHeight + 7;

  // ============================================================================
  // 2. MARKS TABLE: GROUP NUMBER, MEMBER INDEX NUMBERS, TOTAL MARKS & REMARKS ONLY
  // ============================================================================
  const colWidths = isGroup ? [22, 62, 24, 74] : [12, 66, 24, 80]; // sum = 182mm

  const drawMarksTableHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, contentW, 8.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);

    const headers = isGroup
      ? ["Group No.", "Members (Index No.)", "Total Marks", "Remarks"]
      : ["No.", "Index No. & Student", "Total Marks", "Remarks"];

    let hx = margin;
    doc.text(headers[0], hx + 2.5, y + 5.6);
    hx += colWidths[0];
    doc.text(headers[1], hx + 2.5, y + 5.6);
    hx += colWidths[1];
    doc.text(headers[2], hx + colWidths[2] / 2, y + 5.6, { align: "center" });
    hx += colWidths[2];
    doc.text(headers[3], hx + 2.5, y + 5.6);
    y += 8.5;
  };

  drawMarksTableHeader();

  input.targets.forEach((target, idx) => {
    const tRep = report.targets[target.targetName];
    const groupLabel = resolveGroupLabel(target, idx, isGroup);
    const memberEntries = buildMembersIndexLines(target, isGroup);
    const memberLines: string[] = [];
    memberEntries.forEach((entry) => {
      const wrapped = doc.splitTextToSize(pdfSafeText(entry), colWidths[1] - 5);
      memberLines.push(...wrapped);
    });

    const remarkText =
      tRep?.academicNarrative?.trim() ||
      target.summary?.trim() ||
      (target.evaluated ? "Evaluated." : "Pending evaluation.");
    const remarkLines = doc.splitTextToSize(pdfSafeText(remarkText), colWidths[3] - 5);
    const groupLines = doc.splitTextToSize(pdfSafeText(groupLabel), colWidths[0] - 4);

    const maxLines = Math.max(groupLines.length, memberLines.length, remarkLines.length, 1);
    const rowH = Math.max(9.5, maxLines * 4.1 + 4);

    if (y + rowH > bottomLimit) {
      addNewPage();
      drawMarksTableHeader();
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, rowH, "F");
    }
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentW, rowH, "S");

    // Vertical column dividers
    let vx = margin;
    for (let c = 0; c < colWidths.length - 1; c++) {
      vx += colWidths[c];
      doc.line(vx, y, vx, y + rowH);
    }

    let rx = margin;

    // Col 0: Group No. / No.
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(groupLines, rx + 2.5, y + 5.2);
    rx += colWidths[0];

    // Col 1: Members (Index No.)
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(memberLines, rx + 2.5, y + 5.2);
    rx += colWidths[1];

    // Col 2: Total Marks
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const marksLabel = target.evaluated
      ? `${target.totalScore} / ${target.maxScore}`
      : `Pending`;
    doc.text(marksLabel, rx + colWidths[2] / 2, y + 5.2, { align: "center" });
    rx += colWidths[2];

    // Col 3: Remarks
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    doc.text(remarkLines, rx + 2.5, y + 5.2);

    y += rowH;
  });

  y += 10;

  // ============================================================================
  // 3. AT THE LAST / BOTTOM: EVALUATED CRITERIA / REQUIREMENTS
  // ============================================================================
  const refCriteria = singleTarget?.criteria || input.targets[0]?.criteria || [];
  if (refCriteria.length > 0) {
    ensureSpace(26);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text("Evaluated Criteria / Requirements", margin, y);
    y += 4;

    if (isSingle && singleTarget) {
      const sRep = report.targets[singleTarget.targetName];
      const critCols = [12, 68, 26, 76]; // sum = 182

      const drawSingleCritHeader = () => {
        doc.setFillColor(30, 41, 59);
        doc.rect(margin, y, contentW, 7.5, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.8);
        doc.setTextColor(255, 255, 255);
        doc.text("#", margin + 3, y + 5);
        doc.text("Criterion / Requirement", margin + critCols[0] + 2, y + 5);
        doc.text("Marks", margin + critCols[0] + critCols[1] + critCols[2] / 2, y + 5, {
          align: "center",
        });
        doc.text("Evaluation Remark", margin + critCols[0] + critCols[1] + critCols[2] + 2, y + 5);
        y += 7.5;
      };

      drawSingleCritHeader();

      singleTarget.criteria.forEach((crit, cIdx) => {
        const cTitleLines = doc.splitTextToSize(pdfSafeText(crit.title), critCols[1] - 4);
        const cRemark = sRep?.criterionRemarks?.[cIdx] || crit.evidence || "Evaluated.";
        const cRemarkLines = doc.splitTextToSize(pdfSafeText(cRemark), critCols[3] - 4);
        const rowH = Math.max(7.5, Math.max(cTitleLines.length, cRemarkLines.length) * 3.9 + 3.2);

        if (y + rowH > bottomLimit) {
          addNewPage();
          drawSingleCritHeader();
        }

        if (cIdx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, contentW, rowH, "F");
        }
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, contentW, rowH, "S");

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.8);
        doc.setTextColor(100, 116, 139);
        doc.text(String(cIdx + 1), margin + 3, y + 4.8);

        doc.setFont("helvetica", "bold");
        doc.setTextColor(15, 23, 42);
        doc.text(cTitleLines, margin + critCols[0] + 2, y + 4.8);

        doc.setFont("helvetica", "bold");
        doc.text(
          `${crit.awardedMarks} / ${crit.maxMarks}`,
          margin + critCols[0] + critCols[1] + critCols[2] / 2,
          y + 4.8,
          { align: "center" }
        );

        doc.setFont("helvetica", "normal");
        doc.setTextColor(51, 65, 85);
        doc.text(cRemarkLines, margin + critCols[0] + critCols[1] + critCols[2] + 2, y + 4.8);

        y += rowH;
      });

      // Total Row
      ensureSpace(8);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentW, 7.5, "F");
      doc.setDrawColor(148, 163, 184);
      doc.rect(margin, y, contentW, 7.5, "S");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text("Total Marks", margin + critCols[0] + 2, y + 5);
      doc.text(
        `${singleTarget.totalScore} / ${singleTarget.maxScore}`,
        margin + critCols[0] + critCols[1] + critCols[2] / 2,
        y + 5,
        { align: "center" }
      );
      y += 9;
    } else {
      const critCols = [14, 134, 34]; // sum = 182
      const drawCohortCritHeader = () => {
        doc.setFillColor(30, 41, 59);
        doc.rect(margin, y, contentW, 7.5, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.8);
        doc.setTextColor(255, 255, 255);
        doc.text("#", margin + 3, y + 5);
        doc.text("Evaluated Criterion / Requirement", margin + critCols[0] + 2, y + 5);
        doc.text("Max Marks", pageWidth - margin - 3, y + 5, { align: "right" });
        y += 7.5;
      };

      drawCohortCritHeader();

      let totalMax = 0;
      refCriteria.forEach((crit, cIdx) => {
        totalMax += Number(crit.maxMarks) || 0;
        const cLines = doc.splitTextToSize(pdfSafeText(crit.title), critCols[1] - 4);
        const rowH = Math.max(7.2, cLines.length * 3.9 + 3);

        if (y + rowH > bottomLimit) {
          addNewPage();
          drawCohortCritHeader();
        }

        if (cIdx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, contentW, rowH, "F");
        }
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, contentW, rowH, "S");

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.8);
        doc.setTextColor(100, 116, 139);
        doc.text(String(cIdx + 1), margin + 3, y + 4.8);

        doc.setFont("helvetica", "bold");
        doc.setTextColor(15, 23, 42);
        doc.text(cLines, margin + critCols[0] + 2, y + 4.8);

        doc.setFont("helvetica", "normal");
        doc.text(`${crit.maxMarks} marks`, pageWidth - margin - 3, y + 4.8, { align: "right" });

        y += rowH;
      });

      // Total Rubric Marks Row
      ensureSpace(8);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentW, 7.5, "F");
      doc.setDrawColor(148, 163, 184);
      doc.rect(margin, y, contentW, 7.5, "S");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text("Total Evaluated Marks", margin + critCols[0] + 2, y + 5);
      doc.text(`${totalMax} marks`, pageWidth - margin - 3, y + 5, { align: "right" });
      y += 9;
    }
  }

  // ============================================================================
  // 4. MINIMAL PAGE FOOTERS
  // ============================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafeText(`${input.courseCode}  |  Generated ${generatedDate}`),
      margin,
      pageHeight - 8.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 8.5, {
      align: "right",
    });
  }

  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "report";

  const filename =
    isSingle && singleTarget
      ? `${slug(input.projectTitle)}-${slug(singleTarget.targetName)}-marks.pdf`
      : `${slug(input.projectTitle)}-marks-report.pdf`;

  doc.save(filename);
  return { filename, pageCount: totalPages };
}
