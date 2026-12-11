// Pretty output for the terminal (task 1.18). Pure: report in, text out.
import type {
  Comment,
  FileFinding,
  InjectionWarning,
  ReviewReport,
  Severity,
  SkippedFile,
} from "../types.js";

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

  if (report.injectionWarnings.length > 0)
    out.push("", ...formatInjection(report.injectionWarnings));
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
    out.push("", "More findings (summary only, not posted inline):");
    for (const note of report.notes) out.push(...formatComment(note, `${note.path}:${note.line}`));
  }

  out.push("", footer(report));
  const stages = stagesLine(report);
  if (stages) out.push(stages);
  if (report.skippedFiles.length > 0) out.push(skippedLine(report.skippedFiles));
  return out.join("\n") + "\n";
}

function formatComment(comment: Comment, where: string): string[] {
  const rule = comment.ruleId ? ` [${comment.ruleId}]` : "";
  const lines = [
    `  ${ICON[comment.severity]} ${where} ${comment.severity}${rule} ${comment.title}`,
  ];
  lines.push(...indent(comment.body, 5));
  if (comment.alsoLines?.length)
    lines.push(`     Same issue on lines ${comment.alsoLines.join(", ")}.`);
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

/** D8: points at the lines only; the matched text is never repeated. */
function formatInjection(warnings: readonly InjectionWarning[]): string[] {
  return [
    "⚠️  Possible prompt injection: text addressed to an AI reviewer. Check these lines:",
    ...warnings.map((warning) => `     ${warning.path}:${warning.line}`),
  ];
}

/** What the D4 stages did, only the parts that did something. Empty when nothing did. */
function stagesLine(report: ReviewReport): string {
  const { critic, dedupe, fixRules, safety, caps } = report.stages;
  const dropped = critic.style + critic.opinion + critic.offTopic;
  const toGuide =
    Object.values(fixRules).reduce((a, b) => a + b, 0) +
    Object.values(safety).reduce((a, b) => a + b, 0);
  const capped = caps.extraBlockers + caps.extraWarnings;
  const parts = [
    dropped > 0 &&
      `filtered ${dropped} (style ${critic.style}, opinion ${critic.opinion}, off-topic ${critic.offTopic})`,
    dedupe.sameLine + dedupe.mergedRule > 0 &&
      `merged ${dedupe.sameLine + dedupe.mergedRule} duplicates`,
    toGuide > 0 && `${toGuide} 1-click fixes turned into guides`,
    capped > 0 && `${capped} moved to the summary by the inline cap`,
    critic.unknownRules > 0 && `${critic.unknownRules} unknown rule IDs cleared`,
    critic.severityLowered > 0 &&
      `${critic.severityLowered} severities lowered to the rule default`,
  ].filter((part): part is string => typeof part === "string");
  return parts.length > 0 ? `Quality checks: ${parts.join(" · ")}` : "";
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
