// Pretty output for the terminal (task 1.18). Pure: report in, text out.
import type { Comment, FileFinding, ReviewReport, Severity, SkippedFile } from "../types.js";

const ICON: Record<Severity, string> = { BLOCKER: "🛑", WARNING: "⚠️ ", NITPICK: "💡" };

export function formatReport(report: ReviewReport): string {
  const out: string[] = [];
  out.push(`Sameeksha review  ${short(report.baseSha)}...${short(report.headSha)}`);
  if (!report.stats.headCheckedOut) {
    out.push(
      "Note: the working tree is not at --head, so context is reduced. Check out the head to get full context.",
    );
  }
  if (report.skipReason) {
    const prefix = report.status === "partial" ? "Sameeksha stopped early" : "Sameeksha skipped";
    out.push(`${prefix}: ${report.skipReason}`);
  }
  if (report.summary) out.push("", report.summary);
  if (report.layers.length > 0) {
    const touched = report.layers.filter((layer) => layer !== "GENERAL");
    if (touched.length > 0) out.push(`Touches: ${touched.map(title).join(", ")}`);
  }

  for (const finding of report.findings) out.push("", ...formatFinding(finding));

  const byFile = new Map<string, Comment[]>();
  for (const comment of report.comments)
    byFile.set(comment.path, [...(byFile.get(comment.path) ?? []), comment]);
  for (const [path, comments] of byFile) {
    out.push("", path);
    for (const comment of comments)
      out.push(...formatComment(comment, `L${commentRange(comment)}`));
  }

  if (report.notes.length > 0) {
    out.push("", "Notes (the line could not be verified):");
    for (const note of report.notes) out.push(...formatComment(note, `${note.path}:${note.line}?`));
  }

  out.push("", footer(report));
  if (report.skippedFiles.length > 0) out.push(skippedLine(report.skippedFiles));
  return out.join("\n") + "\n";
}

function formatComment(comment: Comment, where: string): string[] {
  const rule = comment.ruleId ? ` [${comment.ruleId}]` : "";
  const lines = [
    `  ${ICON[comment.severity]} ${where} ${comment.severity}${rule} ${comment.title}`,
  ];
  lines.push(...indent(comment.body, 5));
  if (comment.fixType === "GUIDE" && comment.fixSteps) {
    lines.push("     How to fix:");
    comment.fixSteps.forEach((step, index) => lines.push(`       ${index + 1}. ${step}`));
  }
  if (comment.fixCode) {
    lines.push(comment.fixType === "COMMIT" ? "     Suggested change:" : "     Example:");
    lines.push(...indent(comment.fixCode, 7));
  }
  return lines;
}

function formatFinding(finding: FileFinding): string[] {
  return [
    finding.path,
    `  ${ICON[finding.severity]} ${finding.severity} ${finding.title}`,
    ...indent(finding.body, 5),
    "     How to fix:",
    ...finding.fixSteps.map((step, index) => `       ${index + 1}. ${step}`),
  ];
}

function footer(report: ReviewReport): string {
  const s = report.stats;
  const parts = [
    `${s.changedFiles} changed files, ${s.reviewedFiles} reviewable`,
    `${s.batchesReviewed}/${s.batches} batches`,
    `~${s.estimatedTokens.toLocaleString("en-US")} tokens`,
    `${report.comments.length} comments`,
  ];
  if (report.notes.length > 0) parts.push(`${report.notes.length} notes`);
  if (s.droppedComments > 0) parts.push(`${s.droppedComments} invalid dropped`);
  return parts.join(" · ");
}

function skippedLine(skipped: readonly SkippedFile[]): string {
  const counts = new Map<string, number>();
  for (const file of skipped) counts.set(file.reason, (counts.get(file.reason) ?? 0) + 1);
  const detail = [...counts].map(([reason, count]) => `${count} ${reason}`).join(", ");
  return `Skipped ${skipped.length} files (${detail})`;
}

function commentRange(comment: Comment): string {
  return comment.startLine !== undefined
    ? `${comment.startLine}-${comment.line}`
    : String(comment.line);
}

function indent(text: string, spaces: number): string[] {
  const pad = " ".repeat(spaces);
  return text.split("\n").map((line) => `${pad}${line}`);
}

function short(sha: string): string {
  return sha.slice(0, 7);
}

const LAYER_NAMES: Record<string, string> = {
  SECURITY: "Security",
  API: "API",
  UI: "UI",
  NAVIGATION: "Navigation",
  GENERAL: "General",
};

function title(layer: string): string {
  return LAYER_NAMES[layer] ?? layer;
}
