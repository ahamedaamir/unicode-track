import { jsPDF } from "jspdf";
import type {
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

function getGradeColor(grade: string): { bg: [number, number, number]; text: [number, number, number] } {
  if (grade.startsWith("A")) {
    return { bg: [209, 250, 229], text: [6, 95, 70] }; // Emerald
  }
  if (grade.startsWith("B")) {
    return { bg: [219, 234, 254], text: [30, 64, 175] }; // Blue
  }
  if (grade.startsWith("C")) {
    return { bg: [254, 243, 199], text: [146, 64, 14] }; // Amber
  }
  if (grade === "N/A") {
    return { bg: [241, 245, 249], text: [71, 85, 105] }; // Slate
  }
  return { bg: [254, 226, 226], text: [153, 27, 27] }; // Red
}

export interface GeneratedPdfResult {
  filename: string;
  pageCount: number;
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
  const bottomLimit = pageHeight - 20; // 277

  let y = 14;
  const generatedDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const drawRunningHeader = () => {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageWidth, 13, "F");
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 13, pageWidth - margin, 13);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(`UniCodeTrack  |  ${input.courseCode} - ${input.projectTitle}`), margin, 8.5);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(`Batch ${input.batch}`), pageWidth - margin, 8.5, { align: "right" });
  };

  const addNewPage = () => {
    doc.addPage();
    drawRunningHeader();
    y = 20;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      addNewPage();
      return true;
    }
    return false;
  };

  // ============================================================================
  // 1. COVER HEADER BANNER
  // ============================================================================
  const isSingle = input.scope === "single" && input.targets.length === 1;
  const singleTarget = isSingle ? input.targets[0] : null;

  const titleLines = doc.splitTextToSize(pdfSafeText(input.projectTitle), contentW - 14);
  const bannerHeight = 32 + Math.max(0, titleLines.length - 1) * 6;

  doc.setFillColor(15, 23, 42); // Slate 900
  doc.roundedRect(margin, y, contentW, bannerHeight, 3, 3, "F");
  // Teal left accent strip
  doc.setFillColor(20, 184, 166);
  doc.rect(margin, y, 3, bannerHeight, "F");

  // Top Pill
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(94, 234, 212); // Teal 300
  const docLabel = isSingle
    ? input.projectType === "group"
      ? "OFFICIAL GROUP EVALUATION MARKS SHEET"
      : "OFFICIAL STUDENT EVALUATION MARKS SHEET"
    : input.projectType === "group"
    ? "OFFICIAL COHORT GROUP EVALUATION & MARKS REPORT"
    : "OFFICIAL COHORT INDIVIDUAL EVALUATION & MARKS REPORT";
  doc.text(docLabel, margin + 8, y + 7.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    pdfSafeText(report.generatedBy === "gemini" ? "Structured by Gemini AI" : "UniCodeTrack Report"),
    pageWidth - margin - 5,
    y + 7.5,
    { align: "right" }
  );

  // Main Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(titleLines, margin + 8, y + 15);

  const metaY = y + 16 + titleLines.length * 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const metaLine = [
    `Course: ${input.courseCode}${input.courseName ? ` (${input.courseName})` : ""}`,
    `Batch: ${input.batch}`,
    `Type: ${input.projectType === "group" ? "Group Project" : "Individual Project"}`,
    `Status: ${input.isFinalized ? "Finalized" : "Provisional"}`,
    `Date: ${generatedDate}`,
  ].join("  |  ");
  doc.text(pdfSafeText(metaLine), margin + 8, metaY);

  y += bannerHeight + 6;

  // ============================================================================
  // 2. KPI METRIC CARDS ROW
  // ============================================================================
  const evaluatedTargets = input.targets.filter((t) => t.evaluated);
  const evalCount = evaluatedTargets.length;
  const totalCount = input.targets.length;
  const avgPct =
    evalCount > 0
      ? Math.round(evaluatedTargets.reduce((a, t) => a + t.percentage, 0) / evalCount)
      : 0;
  const maxPct =
    evalCount > 0 ? Math.max(...evaluatedTargets.map((t) => t.percentage)) : 0;
  const passCount = evaluatedTargets.filter((t) => t.percentage >= 50).length;
  const passRate = evalCount > 0 ? Math.round((passCount / evalCount) * 100) : 0;

  const kpis =
    isSingle && singleTarget
      ? (() => {
          const tRep = report.targets[singleTarget.targetName];
          return [
            {
              label: input.projectType === "group" ? "GROUP" : "STUDENT",
              value: pdfSafeText(singleTarget.targetName).slice(0, 22),
              sub: singleTarget.evaluated ? "Evaluated" : "Pending",
            },
            {
              label: "TOTAL SCORE",
              value: `${singleTarget.totalScore} / ${singleTarget.maxScore}`,
              sub: `${singleTarget.percentage}% overall`,
            },
            {
              label: "LETTER GRADE",
              value: tRep?.grade || "N/A",
              sub: "Rubric Assessment",
            },
            {
              label: "STANDING",
              value: pdfSafeText(tRep?.standing || "Pending").slice(0, 20),
              sub: input.isFinalized ? "Finalized" : "In Review",
            },
          ];
        })()
      : [
          {
            label: input.projectType === "group" ? "GROUPS EVALUATED" : "STUDENTS EVALUATED",
            value: `${evalCount} / ${totalCount}`,
            sub: `${totalCount > 0 ? Math.round((evalCount / totalCount) * 100) : 0}% complete`,
          },
          {
            label: "COHORT AVERAGE",
            value: `${avgPct}%`,
            sub: evalCount > 0 ? `Mean across ${evalCount}` : "No marks yet",
          },
          {
            label: "HIGHEST SCORE",
            value: `${maxPct}%`,
            sub: "Top submission",
          },
          {
            label: "PASS RATE (>=50%)",
            value: `${passRate}%`,
            sub: `${passCount} of ${evalCount} passed`,
          },
        ];

  const cardGap = 3.5;
  const cardW = (contentW - cardGap * 3) / 4;
  const cardH = 19;

  kpis.forEach((k, idx) => {
    const cx = margin + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, y, cardW, cardH, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(k.label), cx + 3, y + 5.2);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(k.value.length > 12 ? 9.5 : 11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(k.value), cx + 3, y + 11.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafeText(k.sub), cx + 3, y + 16.5);
  });

  y += cardH + 6;

  // ============================================================================
  // 3. GEMINI AI EXECUTIVE SUMMARY BOX
  // ============================================================================
  const execLines = doc.splitTextToSize(pdfSafeText(report.executiveOverview), contentW - 12);
  const insightLinesList =
    !isSingle && report.cohortInsights.length > 0
      ? report.cohortInsights.map((item) =>
          doc.splitTextToSize(pdfSafeText(`- ${item}`), contentW - 14)
        )
      : [];
  const insightsTotalLines = insightLinesList.reduce((acc, lines) => acc + lines.length, 0);
  const execBoxH =
    11 + execLines.length * 4.2 + (insightsTotalLines > 0 ? 5 + insightsTotalLines * 4.0 : 0) + 3;

  ensureSpace(execBoxH);
  doc.setFillColor(240, 253, 250); // Teal 50
  doc.setDrawColor(153, 246, 228); // Teal 200
  doc.roundedRect(margin, y, contentW, execBoxH, 2, 2, "FD");
  doc.setFillColor(13, 148, 136);
  doc.rect(margin, y, 2, execBoxH, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(15, 118, 110);
  doc.text(
    report.generatedBy === "gemini"
      ? "GEMINI AI EXECUTIVE SUMMARY"
      : "ACADEMIC EVALUATION SUMMARY",
    margin + 6,
    y + 6
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(execLines, margin + 6, y + 11);

  if (insightLinesList.length > 0) {
    let iy = y + 11 + execLines.length * 4.2 + 2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(15, 118, 110);
    doc.text("KEY COHORT INSIGHTS:", margin + 6, iy);
    iy += 4;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    for (const lines of insightLinesList) {
      doc.text(lines, margin + 7, iy);
      iy += lines.length * 4.0;
    }
  }

  y += execBoxH + 7;

  // ============================================================================
  // 4. CONSOLIDATED MARKS REGISTER TABLE (for Cohort / Project scope)
  // ============================================================================
  if (!isSingle) {
    const colWidths = [10, 56, 48, 20, 14, 16, 18]; // sum = 182
    const drawRegisterHeader = () => {
      doc.setFillColor(15, 23, 42);
      doc.rect(margin, y, contentW, 8, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);

      const headers = [
        "#",
        input.projectType === "group" ? "Group" : "Student",
        input.projectType === "group" ? "Members" : "Repository / Info",
        "Marks",
        "%",
        "Grade",
        "Status",
      ];
      let hx = margin + 2;
      headers.forEach((h, i) => {
        if (i >= 3 && i <= 5) {
          doc.text(h, hx + colWidths[i] / 2 - 2, y + 5.3, { align: "center" });
        } else if (i === 6) {
          doc.text(h, hx + colWidths[i] - 4, y + 5.3, { align: "right" });
        } else {
          doc.text(h, hx, y + 5.3);
        }
        hx += colWidths[i];
      });
      y += 8;
    };

    ensureSpace(22);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      input.projectType === "group"
        ? "Consolidated Group Marks Register"
        : "Consolidated Student Marks Register",
      margin,
      y
    );
    y += 4;

    drawRegisterHeader();

    input.targets.forEach((t, idx) => {
      const tRep = report.targets[t.targetName];
      const grade = tRep?.grade || "N/A";
      const nameLines = doc.splitTextToSize(pdfSafeText(t.targetName), colWidths[1] - 4);
      const subColText =
        input.projectType === "group"
          ? t.members.length > 0
            ? t.members.map((m) => m.name).join(", ")
            : "No members listed"
          : t.repoUrl
          ? t.repoUrl.replace(/^https?:\/\/(www\.)?/i, "")
          : "No repository";
      const subLines = doc.splitTextToSize(pdfSafeText(subColText), colWidths[2] - 4);
      const maxRowLines = Math.max(nameLines.length, subLines.length, 1);
      const rowH = Math.max(8, maxRowLines * 3.8 + 3.5);

      if (y + rowH > bottomLimit) {
        addNewPage();
        drawRegisterHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, rowH, "F");
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowH, margin + contentW, y + rowH);

      let rx = margin + 2;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(String(idx + 1), rx, y + 5);
      rx += colWidths[0];

      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(nameLines, rx, y + 4.8);
      rx += colWidths[1];

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text(subLines, rx, y + 4.8);
      rx += colWidths[2];

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`${t.totalScore}/${t.maxScore}`, rx + colWidths[3] / 2 - 2, y + 5, {
        align: "center",
      });
      rx += colWidths[3];

      doc.setFont("helvetica", "normal");
      doc.text(`${t.percentage}%`, rx + colWidths[4] / 2 - 2, y + 5, { align: "center" });
      rx += colWidths[4];

      const gColors = getGradeColor(grade);
      doc.setFillColor(...gColors.bg);
      doc.roundedRect(rx + 1, y + 1.8, colWidths[5] - 5, 4.8, 1, 1, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(...gColors.text);
      doc.text(grade, rx + (colWidths[5] - 3) / 2, y + 5, { align: "center" });
      rx += colWidths[5];

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      if (t.evaluated) {
        doc.setTextColor(5, 150, 105);
      } else {
        doc.setTextColor(180, 83, 9);
      }
      doc.text(t.evaluated ? "Evaluated" : "Pending", rx + colWidths[6] - 4, y + 5, {
        align: "right",
      });

      y += rowH;
    });

    y += 8;
  }

  // ============================================================================
  // 5. DETAILED BREAKDOWN SHEETS PER GROUP OR PERSON
  // ============================================================================
  const drawTargetSheet = (target: MarksPdfTargetInput, index: number) => {
    const tRep = report.targets[target.targetName];
    const grade = tRep?.grade || "N/A";
    const standing = tRep?.standing || (target.evaluated ? "Evaluated" : "Pending");

    if (!isSingle && index === 0 && y > 180) {
      addNewPage();
    } else if (!isSingle && index > 0) {
      if (y > 165) {
        addNewPage();
      } else {
        y += 4;
      }
    }

    // Target Header Strip
    ensureSpace(36);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentW, 18, 2, 2, "FD");
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, 2.5, 18, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(target.targetName), margin + 6, y + 7);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    const repoTxt = target.repoUrl
      ? `Repo: ${target.repoUrl}`
      : "Repository: Not linked";
    doc.text(pdfSafeText(repoTxt).slice(0, 88), margin + 6, y + 13.5);

    // Right Score & Grade Pill
    const gColors = getGradeColor(grade);
    doc.setFillColor(...gColors.bg);
    doc.roundedRect(pageWidth - margin - 52, y + 2.5, 49, 13, 2, 2, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...gColors.text);
    doc.text(
      `${target.totalScore}/${target.maxScore} (${grade})`,
      pageWidth - margin - 27.5,
      y + 8,
      { align: "center" }
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(pdfSafeText(`${target.percentage}% - ${standing}`).slice(0, 26), pageWidth - margin - 27.5, y + 13, {
      align: "center",
    });

    y += 22;

    // 5a. Rubric Criteria Marks Table
    const critColW = [46, 110, 26]; // sum = 182
    const drawCriteriaHeader = () => {
      doc.setFillColor(30, 41, 59);
      doc.rect(margin, y, contentW, 7, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text("Rubric Criterion", margin + 3, y + 4.8);
      doc.text("Evaluated Evidence & Remarks", margin + critColW[0] + 2, y + 4.8);
      doc.text("Marks", pageWidth - margin - 3, y + 4.8, { align: "right" });
      y += 7;
    };

    ensureSpace(20);
    drawCriteriaHeader();

    target.criteria.forEach((crit, cIdx) => {
      const remark = tRep?.criterionRemarks?.[cIdx] || crit.evidence || "Evaluated.";
      const critLines = doc.splitTextToSize(pdfSafeText(crit.title), critColW[0] - 5);
      const remarkLines = doc.splitTextToSize(pdfSafeText(remark), critColW[1] - 5);
      const lineCount = Math.max(critLines.length, remarkLines.length, 1);
      const rowH = Math.max(7.5, lineCount * 3.8 + 3.2);

      if (y + rowH > bottomLimit) {
        addNewPage();
        drawCriteriaHeader();
      }

      if (cIdx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, rowH, "F");
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowH, margin + contentW, y + rowH);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(critLines, margin + 3, y + 4.5);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      doc.text(remarkLines, margin + critColW[0] + 2, y + 4.5);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(`${crit.awardedMarks} / ${crit.maxMarks}`, pageWidth - margin - 3, y + 4.5, {
        align: "right",
      });

      y += rowH;
    });

    // Total Row
    ensureSpace(9);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 7.5, "F");
    doc.setDrawColor(148, 163, 184);
    doc.line(margin, y + 7.5, margin + contentW, y + 7.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text("Total Marks Awarded", margin + 3, y + 5);
    doc.text(`${target.totalScore} / ${target.maxScore} (${target.percentage}%)`, pageWidth - margin - 3, y + 5, {
      align: "right",
    });
    y += 11;

    // 5b. Deliverables Checklist Strip
    if (target.deliverables.length > 0) {
      ensureSpace(14);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text("SUBMITTED ARTIFACTS & DELIVERABLES:", margin, y);
      y += 3;

      const pillGap = 2.5;
      const pillCount = Math.min(4, target.deliverables.length);
      const pillW = (contentW - pillGap * (pillCount - 1)) / pillCount;
      target.deliverables.slice(0, 4).forEach((d, dIdx) => {
        const px = margin + dIdx * (pillW + pillGap);
        if (d.submitted) {
          doc.setFillColor(236, 253, 245);
          doc.setDrawColor(167, 243, 208);
        } else {
          doc.setFillColor(255, 251, 235);
          doc.setDrawColor(253, 230, 138);
        }
        doc.roundedRect(px, y, pillW, 7.5, 1.5, 1.5, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7);
        doc.setTextColor(d.submitted ? 6 : 146, d.submitted ? 95 : 64, d.submitted ? 70 : 14);
        doc.text(
          pdfSafeText(`${d.submitted ? "[OK]" : "[--]"} ${d.title}`).slice(0, 26),
          px + 2.5,
          y + 4.9
        );
      });
      y += 11.5;
    }

    // 5c. Team Members / Individual Contribution Breakdown
    if (target.members.length > 0) {
      const totalCommits = target.members.reduce((sum, m) => sum + Math.max(0, m.commitsCount), 0);
      const noteLines = doc.splitTextToSize(
        pdfSafeText(tRep?.memberContributionNote || ""),
        contentW - 6
      );
      const estimatedMemH = 12 + target.members.length * 6.5 + noteLines.length * 3.8 + 4;
      ensureSpace(Math.min(estimatedMemH, 60));

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(
        input.projectType === "group"
          ? "TEAM MEMBER CONTRIBUTION BREAKDOWN"
          : "INDIVIDUAL REPOSITORY ACTIVITY",
        margin,
        y
      );
      y += 3;

      target.members.forEach((m, mIdx) => {
        if (y + 6.5 > bottomLimit) addNewPage();
        const sharePct = totalCommits > 0 ? Math.round((m.commitsCount / totalCommits) * 100) : 0;

        if (mIdx % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, contentW, 6.2, "F");
        }
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(30, 41, 59);
        doc.text(pdfSafeText(m.name).slice(0, 54), margin + 2.5, y + 4.3);

        doc.text(`${m.commitsCount} commits (${sharePct}%)`, margin + 105, y + 4.3);

        // Progress bar
        const barX = margin + 142;
        const barW = 36;
        doc.setFillColor(226, 232, 240);
        doc.roundedRect(barX, y + 2, barW, 2.4, 1, 1, "F");
        if (sharePct > 0) {
          doc.setFillColor(20, 184, 166);
          doc.roundedRect(barX, y + 2, Math.max(1.5, (barW * sharePct) / 100), 2.4, 1, 1, "F");
        }
        y += 6.2;
      });

      if (noteLines.length > 0 && noteLines[0]) {
        y += 2;
        doc.setFont("helvetica", "italic");
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text(noteLines, margin + 2, y);
        y += noteLines.length * 3.8 + 3;
      } else {
        y += 3;
      }
    }

    // 5d. Gemini Academic Narrative, Strengths & Improvements Card
    const narrativeText = tRep?.academicNarrative || target.summary || "Evaluated.";
    const narrLines = doc.splitTextToSize(pdfSafeText(narrativeText), contentW - 10);
    const strengthLines = (tRep?.strengths || []).map((s) =>
      doc.splitTextToSize(pdfSafeText(`+ ${s}`), contentW - 12)
    );
    const improveLines = (tRep?.improvements || []).map((s) =>
      doc.splitTextToSize(pdfSafeText(`> ${s}`), contentW - 12)
    );

    const sCount = strengthLines.reduce((a, l) => a + l.length, 0);
    const iCount = improveLines.reduce((a, l) => a + l.length, 0);
    const similarityExtra =
      target.similarityMaxPercent !== undefined ? 6 : 0;
    const cardHeight =
      10 +
      narrLines.length * 3.9 +
      (sCount > 0 ? 5 + sCount * 3.8 : 0) +
      (iCount > 0 ? 5 + iCount * 3.8 : 0) +
      similarityExtra +
      4;

    ensureSpace(cardHeight);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentW, cardHeight, 2, 2, "FD");
    doc.setFillColor(20, 184, 166);
    doc.rect(margin, y, 2, cardHeight, "F");

    let cy = y + 5.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(15, 118, 110);
    doc.text("ACADEMIC ASSESSMENT & FEEDBACK", margin + 5, cy);
    cy += 4.2;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(narrLines, margin + 5, cy);
    cy += narrLines.length * 3.9 + 2;

    if (strengthLines.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(5, 150, 105);
      doc.text("STRENGTHS:", margin + 5, cy);
      cy += 3.6;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.6);
      doc.setTextColor(30, 41, 59);
      for (const l of strengthLines) {
        doc.text(l, margin + 6, cy);
        cy += l.length * 3.8;
      }
      cy += 1.5;
    }

    if (improveLines.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(180, 83, 9);
      doc.text("RECOMMENDATIONS:", margin + 5, cy);
      cy += 3.6;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.6);
      doc.setTextColor(30, 41, 59);
      for (const l of improveLines) {
        doc.text(l, margin + 6, cy);
        cy += l.length * 3.8;
      }
    }

    if (target.similarityMaxPercent !== undefined) {
      cy += 1.5;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text(
        pdfSafeText(
          `Integrity & Similarity Check: Max pairwise similarity ${target.similarityMaxPercent}%${
            target.integrityRiskLevel ? ` (Risk: ${target.integrityRiskLevel.toUpperCase()})` : ""
          }`
        ),
        margin + 5,
        cy
      );
    }

    y += cardHeight + 6;
  };

  input.targets.forEach((target, idx) => {
    drawTargetSheet(target, idx);
  });

  // ============================================================================
  // 6. OFFICIAL SIGN-OFF / MODERATION BOX
  // ============================================================================
  ensureSpace(26);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentW, 22, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text("ACADEMIC MODERATION & SIGN-OFF", margin + 4, y + 5.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  const modLines = doc.splitTextToSize(pdfSafeText(report.moderationNote), contentW - 8);
  doc.text(modLines, margin + 4, y + 10);

  doc.setDrawColor(148, 163, 184);
  doc.line(margin + 4, y + 18, margin + 68, y + 18);
  doc.setFontSize(7);
  doc.text(
    pdfSafeText(`Lecturer: ${input.lecturerName || "Course Coordinator"}`),
    margin + 4,
    y + 20.8
  );

  doc.line(pageWidth - margin - 52, y + 18, pageWidth - margin - 4, y + 18);
  doc.text(`Date: ${generatedDate}`, pageWidth - margin - 52, y + 20.8);

  // ============================================================================
  // 7. ADD CONSISTENT PAGE FOOTERS ACROSS ALL PAGES
  // ============================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafeText(`UniCodeTrack Academic Marks Report  |  Generated ${generatedDate}`),
      margin,
      pageHeight - 9
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 9, {
      align: "right",
    });
  }

  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "report";

  const filename = isSingle && singleTarget
    ? `${slug(input.projectTitle)}-${slug(singleTarget.targetName)}-marks.pdf`
    : `${slug(input.projectTitle)}-marks-report.pdf`;

  doc.save(filename);
  return { filename, pageCount: totalPages };
}
