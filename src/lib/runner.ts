// Browser-side helpers for running the eval. Calls our own API routes, never Gemini directly.

import { extractCode } from "@/lib/extract";
import { gradeCode } from "@/lib/grader";
import { getTaskById } from "@/lib/tasks";
import type { GenerationResult, ResultRecord, Task, VariantId } from "@/lib/types";

// What /api/generate returns on success (thoughtTokens is always present there).
export type GenerateData = Required<Omit<GenerationResult, "error">>;

export type GenerateOutcome = { ok: true; data: GenerateData } | { ok: false; error: string };

export type GenerateOptions = {
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  waitsMs?: number[];
};

// Waits before the 2nd, 3rd and 4th try. They grow because a rate limit or an overloaded
// server needs time to recover: hammering it again quickly just fails again and burns quota.
const DEFAULT_WAITS_MS = [10_000, 20_000, 40_000];

// Only these statuses mean "temporary, try again later" (the route marks them retryable).
// Anything else (400 bad input, 502 model error) would fail the same way again, so retrying
// would only waste time and free-tier quota.
const RETRYABLE_STATUSES = new Set([429, 503]);

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Read `error` from a JSON body, or fall back to a message with the status code.
async function errorFromResponse(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    const error = (body as { error?: unknown } | null)?.error;
    if (typeof error === "string" && error !== "") return error;
  } catch {
    // Not JSON (for example an HTML error page): use the fallback below.
  }
  return `Request failed with status ${res.status}`;
}

// Ask /api/generate for one task under one variant, retrying temporary failures.
// runId is sent with every try so the server uses the system prompt saved in that run
// (which may be a custom prompt). Only ids are sent, never prompt text.
export async function generateWithRetry(
  runId: string,
  taskId: string,
  variantId: VariantId,
  options: GenerateOptions = {},
): Promise<GenerateOutcome> {
  // Wrap the real fetch so it is never called with a wrong `this` in the browser.
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const sleepFn = options.sleepFn ?? realSleep;
  const waits = options.waitsMs ?? DEFAULT_WAITS_MS;
  const maxTries = waits.length + 1;

  let lastError = "Unknown error";
  for (let attempt = 1; attempt <= maxTries; attempt++) {
    if (attempt > 1) await sleepFn(waits[attempt - 2]);

    let res: Response;
    try {
      res = await fetchFn("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId, taskId, variantId }),
      });
    } catch (err) {
      // The network call itself failed (offline, connection dropped): temporary, so retry.
      lastError = `Network error: ${err instanceof Error ? err.message : String(err)}`;
      continue;
    }

    if (res.ok) {
      try {
        return { ok: true, data: (await res.json()) as GenerateData };
      } catch {
        return { ok: false, error: "Invalid response from /api/generate" };
      }
    }

    lastError = await errorFromResponse(res);
    if (!RETRYABLE_STATUSES.has(res.status)) {
      return { ok: false, error: lastError };
    }
  }

  return { ok: false, error: lastError };
}

// The result body runTask saves and returns: a ResultRecord without the fields the server adds.
export type ResultBody = Omit<ResultRecord, "runId" | "createdAt">;

// Wait before the one retry of a failed save.
const SAVE_RETRY_WAIT_MS = 2_000;

// POST one result to the run. Returns an error message, or null on success.
async function postResult(runId: string, body: ResultBody): Promise<string | null> {
  try {
    const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/results`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok ? null : await errorFromResponse(res);
  } catch (err) {
    return `Network error: ${err instanceof Error ? err.message : String(err)}`;
  }
}

// One task under one variant, start to finish: ask Gemini, extract the code, grade it, save it.
// A failed generation or a failed grade is recorded as data; this only throws if saving fails twice.
export async function runTask(runId: string, task: Task, variantId: VariantId): Promise<ResultBody> {
  const testsTotal = task.tests.length;
  let body: ResultBody;

  const gen = await generateWithRetry(runId, task.id, variantId);
  if (!gen.ok) {
    // No reply at all: record the error, nothing to grade.
    body = {
      taskId: task.id,
      variantId,
      output: "",
      inputTokens: 0,
      outputTokens: 0,
      thoughtTokens: 0,
      latencyMs: 0,
      passed: false,
      testsPassed: 0,
      testsTotal,
      error: gen.error,
    };
  } else {
    // Keep the full raw reply and the route's numbers whatever the grade turns out to be.
    const { output, inputTokens, outputTokens, thoughtTokens, latencyMs } = gen.data;
    const base = { taskId: task.id, variantId, output, inputTokens, outputTokens, thoughtTokens, latencyMs };
    const extracted = extractCode(output, task.entry);
    if (!extracted.found) {
      body = { ...base, passed: false, testsPassed: 0, testsTotal, error: "No code found in reply" };
    } else {
      const grade = await gradeCode(task, variantId, extracted.code);
      body = {
        ...base,
        passed: grade.passed,
        testsPassed: grade.testsPassed,
        testsTotal: grade.testsTotal,
        ...(grade.error !== undefined && { error: grade.error }),
      };
    }
  }

  // Save, with one retry after a short wait, so a brief network or database hiccup
  // does not lose a result we already paid quota for.
  let saveError = await postResult(runId, body);
  if (saveError !== null) {
    await realSleep(SAVE_RETRY_WAIT_MS);
    saveError = await postResult(runId, body);
  }
  if (saveError !== null) {
    throw new Error(`Could not save result for ${task.id} / ${variantId}: ${saveError}`);
  }
  return body;
}

// Progress reported by runAll after each job.
export type RunProgress = { done: number; total: number; current: string; result?: ResultBody };

export type RunAllOptions = {
  runId: string;
  taskIds: string[];
  // Jobs that already have a saved result; they are skipped (this is how a stopped run continues).
  existing: { taskId: string; variantId: VariantId }[];
  onProgress?: (info: RunProgress) => void;
  signal?: AbortSignal;
  gapMs?: number;
  // For tests only; the defaults are the real ones.
  runTaskFn?: typeof runTask;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => number;
};

export type RunAllResult = {
  completed: number;
  skipped: number;
  failedTasks: number;
  stopped: boolean;
  error?: string;
};

// Default minimum time between the starts of two Gemini calls.
const DEFAULT_GAP_MS = 5_000;

const VARIANT_ORDER: VariantId[] = ["A", "B"];

// Run every task under both variants, one job at a time, skipping jobs that are already saved.
export async function runAll(options: RunAllOptions): Promise<RunAllResult> {
  const runTaskFn = options.runTaskFn ?? runTask;
  const sleepFn = options.sleepFn ?? realSleep;
  const nowFn = options.nowFn ?? (() => Date.now());
  const gapMs = options.gapMs ?? DEFAULT_GAP_MS;

  // Interleaved order (t1 A, t1 B, t2 A, t2 B, ...): if a run stops halfway, both variants
  // have been tried on the same tasks, so the partial comparison is still fair.
  const jobs = options.taskIds.flatMap((taskId) => VARIANT_ORDER.map((variantId) => ({ taskId, variantId })));
  const total = jobs.length;
  const already = new Set(options.existing.map((e) => `${e.taskId}/${e.variantId}`));

  const outcome: RunAllResult = { completed: 0, skipped: 0, failedTasks: 0, stopped: false };
  let lastStart: number | null = null;

  for (const job of jobs) {
    const name = `${job.taskId} / ${job.variantId}`;

    if (already.has(`${job.taskId}/${job.variantId}`)) {
      outcome.skipped++;
      continue;
    }
    if (options.signal?.aborted) return { ...outcome, stopped: true };

    const task = getTaskById(job.taskId);
    if (!task) return { ...outcome, stopped: true, error: `Unknown task id: ${job.taskId}` };

    // Pacing: at least gapMs between the START of one Gemini call and the START of the next,
    // to respect the free tier's per-minute limit. A job that already took longer needs no wait.
    if (lastStart !== null) {
      const wait = gapMs - (nowFn() - lastStart);
      if (wait > 0) await sleepFn(wait);
      if (options.signal?.aborted) return { ...outcome, stopped: true };
    }

    lastStart = nowFn();
    let result: ResultBody;
    try {
      result = await runTaskFn(options.runId, task, job.variantId);
    } catch (err) {
      // runTask only throws when saving failed twice. Stop right away: carrying on would spend
      // quota on results we might not be able to save either.
      const error = err instanceof Error ? err.message : String(err);
      return { ...outcome, stopped: true, error };
    }

    // A failed grade is still a completed job; it is just counted as a failed task too.
    outcome.completed++;
    if (!result.passed) outcome.failedTasks++;
    options.onProgress?.({ done: outcome.skipped + outcome.completed, total, current: name, result });
  }

  return outcome;
}
