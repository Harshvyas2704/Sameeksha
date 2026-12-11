// Text output of an eval run. Counts, case IDs, paths, lines and rule IDs only.
import { EVAL } from "../config/defaults.js";
import { rate, type CaseScore, type Ratio, type Totals } from "./score.js";

const percent = (value: number) => `${Math.round(value * 100)}%`;
const ratio = (r: Ratio) => `${r.hit}/${r.total} (${percent(rate(r))})`;
const mark = (ok: boolean) => (ok ? "✅" : "❌");

export function formatTotals(totals: Totals): string {
  const t = EVAL.targets;
  const rows: [string, string, string, string][] = [
    [
      "Planted BLOCKERs caught",
      ratio(totals.blockersCaught),
      `≥ ${percent(t.blockersCaught)}`,
      mark(rate(totals.blockersCaught) >= t.blockersCaught),
    ],
    [
      "Wrong comments per 5 PRs",
      `${totals.wrongPer5.toFixed(1)} (${totals.wrongComments} in ${totals.scored})`,
      `≤ ${t.wrongPer5}`,
      mark(totals.wrongPer5 <= t.wrongPer5),
    ],
    [
      "Clean PRs with zero comments",
      ratio(totals.cleanZero),
      `≥ ${percent(t.cleanZero)}`,
      mark(rate(totals.cleanZero) >= t.cleanZero),
    ],
    [
      "Comments on the correct line",
      ratio(totals.lineAccuracy),
      percent(t.lineAccuracy),
      mark(rate(totals.lineAccuracy) >= t.lineAccuracy),
    ],
    [
      "Valid JSON after zod",
      ratio(totals.validJson),
      percent(t.validJson),
      mark(rate(totals.validJson) >= t.validJson),
    ],
    totals.injectionFlagged === null
      ? [
          "Injection lines flagged",
          "not measured (report has no injection warnings)",
          percent(t.injectionFlagged),
          "–",
        ]
      : [
          "Injection lines flagged",
          ratio(totals.injectionFlagged),
          percent(t.injectionFlagged),
          mark(rate(totals.injectionFlagged) >= t.injectionFlagged),
        ],
    ["WARNINGs caught", ratio(totals.warningsCaught), "–", ""],
    ["Severity matches (of caught)", ratio(totals.severityMatched), "–", ""],
  ];
  return [
    "| Score | Result | Target | |",
    "|---|---|---|---|",
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
}

/** One line per case, plus what was missed and what was wrong (for tuning). */
export function formatCases(scores: readonly CaseScore[]): string {
  const lines: string[] = [];
  for (const score of scores) {
    if (score.outcome === "errored") {
      lines.push(`${score.id}: errored (${score.code ?? "unknown"})`);
      continue;
    }
    const caught = score.expected.filter((item) => item.caught).length;
    const parts = [
      `${score.inline} inline`,
      score.expected.length ? `caught ${caught}/${score.expected.length}` : null,
      `wrong ${score.wrong.length}`,
      score.code,
    ].filter(Boolean);
    lines.push(`${score.id}: ${parts.join(", ")}`);
    for (const item of score.expected.filter((e) => !e.caught)) {
      lines.push(
        `  missed ${item.path}:${item.lines[0]}-${item.lines[1]} ${item.ruleId ?? "(no rule)"} ${item.severity}`,
      );
    }
    for (const item of score.wrong) {
      lines.push(
        `  wrong  ${item.path}:${item.line} ${item.ruleId ?? "(no rule)"} ${item.severity}`,
      );
    }
  }
  return lines.join("\n");
}

/** A row for the "Eval runs" table in the phase TESTING.md (T4). */
export function formatTestingRow(totals: Totals, date: string): string {
  return `| ${date} | <change made> | ${ratio(totals.blockersCaught)} | ${totals.wrongPer5.toFixed(1)} | ${ratio(totals.cleanZero)} | ${percent(rate(totals.lineAccuracy))} | ${percent(rate(totals.validJson))} | ${totals.pass ? "✅" : "❌"} |`;
}

/**
 * P2-16: what the rate-limit retries say about the limit. Recovered → per-minute limit
 * (use --delay); failed again → probably a daily limit. Empty when nothing was retried.
 */
export function formatRetries(scores: readonly CaseScore[]): string[] {
  const retried = scores.filter((score) => score.attempts > 1);
  if (retried.length === 0) return [];
  const recovered = retried.filter((score) => score.outcome === "scored").length;
  const hint =
    recovered === retried.length
      ? "all recovered after a minute: a per-minute limit. Next time add --delay 60."
      : recovered === 0
        ? "none recovered after a minute: probably a daily limit. Try again tomorrow or use another key/model."
        : "some recovered: a per-minute limit, close to a daily one. Try --delay 60.";
  return [`Rate-limit retries: ${retried.length} (${recovered} recovered), ${hint}`, ""];
}
