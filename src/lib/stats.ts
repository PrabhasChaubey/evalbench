// Numbers for the dashboard. Plain functions only: no database, no network, no React.

import type { ResultRecord, Task } from "@/lib/types";

// A pass rate difference up to this many points counts as "unchanged".
export const PASS_TOLERANCE_POINTS = 5;
// A generated-token change up to this percent counts as "about the same".
export const TOKEN_TOLERANCE_PERCENT = 10;
// Below this many task pairs, results are only a rough guide.
export const SMALL_SAMPLE_PAIRS = 10;

// Summary numbers for one variant's results.
export type VariantStats = {
  n: number;
  passed: number;
  passRate: number; // 0 to 100
  avgInputTokens: number;
  avgOutputTokens: number;
  avgThoughtTokens: number;
  avgGeneratedTokens: number; // output + thought tokens: everything the model produced
  avgLatencyMs: number;
  medianLatencyMs: number; // middle value: one very slow call cannot drag it up like the average
};

// Average of a list of numbers, or 0 for an empty list (never NaN).
function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

// Middle value of a list (the average of the two middle values for an even count), or 0 if empty.
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Pass rate and averages over the given results, so each variant can be shown as one row.
// An empty list gives all zeros instead of NaN, so the dashboard never shows "NaN".
export function summarize(results: ResultRecord[]): VariantStats {
  const n = results.length;
  const passed = results.filter((r) => r.passed).length;
  return {
    n,
    passed,
    passRate: n === 0 ? 0 : (passed / n) * 100,
    avgInputTokens: average(results.map((r) => r.inputTokens)),
    avgOutputTokens: average(results.map((r) => r.outputTokens)),
    avgThoughtTokens: average(results.map((r) => r.thoughtTokens)),
    avgGeneratedTokens: average(results.map((r) => r.outputTokens + r.thoughtTokens)),
    avgLatencyMs: average(results.map((r) => r.latencyMs)),
    medianLatencyMs: median(results.map((r) => r.latencyMs)),
  };
}

// Only the tasks that have a result under BOTH A and B, as two lists in the same task order.
// This keeps the comparison fair: a run that stopped halfway cannot make one variant look
// better just because it finished more (or easier) tasks.
export function getPairedResults(results: ResultRecord[]): { A: ResultRecord[]; B: ResultRecord[] } {
  // Tasks in the order they first appear; one result per task and variant.
  const order: string[] = [];
  const byTask = new Map<string, { A?: ResultRecord; B?: ResultRecord }>();
  for (const r of results) {
    let entry = byTask.get(r.taskId);
    if (!entry) {
      entry = {};
      byTask.set(r.taskId, entry);
      order.push(r.taskId);
    }
    entry[r.variantId] = r;
  }

  const A: ResultRecord[] = [];
  const B: ResultRecord[] = [];
  for (const taskId of order) {
    const entry = byTask.get(taskId)!;
    if (entry.A && entry.B) {
      A.push(entry.A);
      B.push(entry.B);
    }
  }
  return { A, B };
}

// Stats for one group of tasks (for example all "tricky" tasks), for A and B side by side.
export type GroupStats = { key: string; pairs: number; A: VariantStats; B: VariantStats };

// A and B stats per task type or per difficulty. One overall number can hide where a variant
// is better or worse: B might match A on easy tasks but lose on tricky ones.
// Only paired tasks count (see getPairedResults); groups follow the order of `tasks`.
export function getGroupStats(results: ResultRecord[], tasks: Task[], field: "type" | "difficulty"): GroupStats[] {
  const { A, B } = getPairedResults(results);
  const taskById = new Map(tasks.map((t) => [t.id, t]));

  // Group values in the order they first appear in the task list.
  const keys: string[] = [];
  for (const t of tasks) {
    if (!keys.includes(t[field])) keys.push(t[field]);
  }

  const groups: GroupStats[] = [];
  for (const key of keys) {
    // A[i] and B[i] are the same task, so one index list selects both sides.
    const indexes = A.map((r, i) => (taskById.get(r.taskId)?.[field] === key ? i : -1)).filter((i) => i >= 0);
    if (indexes.length === 0) continue;
    groups.push({
      key,
      pairs: indexes.length,
      A: summarize(indexes.map((i) => A[i])),
      B: summarize(indexes.map((i) => B[i])),
    });
  }
  return groups;
}

// The one-line answer comparing B to A, plus the numbers behind it.
export type Verdict = {
  headline: string;
  passDiffPoints: number;
  tokenChangePercent: number | null;
  smallSample: boolean;
};

// Remove floating-point noise (for example 5.000000000000007 points from 11/20 - 10/20),
// so a value that is exactly on a boundary is treated as exactly on it.
function clean(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}

// A one-sentence verdict for B versus A, built only from the fixed tolerances above,
// so the same numbers always give the same sentence.
export function getVerdict(a: VariantStats, b: VariantStats, pairs: number): Verdict {
  const smallSample = pairs < SMALL_SAMPLE_PAIRS;
  if (pairs === 0) {
    return { headline: "No complete task pairs yet", passDiffPoints: 0, tokenChangePercent: null, smallSample };
  }

  const passDiffPoints = clean(b.passRate - a.passRate);
  const tokenChangePercent =
    a.avgGeneratedTokens === 0
      ? null
      : clean(((b.avgGeneratedTokens - a.avgGeneratedTokens) / a.avgGeneratedTokens) * 100);

  let tokenPart: string;
  if (tokenChangePercent !== null && tokenChangePercent <= -TOKEN_TOLERANCE_PERCENT) {
    tokenPart = `B uses ${Math.round(Math.abs(tokenChangePercent))}% fewer generated tokens`;
  } else if (tokenChangePercent !== null && tokenChangePercent >= TOKEN_TOLERANCE_PERCENT) {
    tokenPart = `B uses ${Math.round(Math.abs(tokenChangePercent))}% more generated tokens`;
  } else {
    tokenPart = "token use is about the same";
  }

  let passPart: string;
  if (Math.abs(passDiffPoints) <= PASS_TOLERANCE_POINTS) {
    passPart = "pass rate unchanged";
  } else if (passDiffPoints > 0) {
    passPart = `pass rate up ${Math.round(Math.abs(passDiffPoints))} points`;
  } else {
    passPart = `pass rate down ${Math.round(Math.abs(passDiffPoints))} points`;
  }

  return { headline: `${tokenPart}, ${passPart}`, passDiffPoints, tokenChangePercent, smallSample };
}
