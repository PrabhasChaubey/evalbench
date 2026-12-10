import type { GradeResult, Task, VariantId } from "@/lib/types";

// Worker address with a version, so browsers never reuse an old cached copy of the file.
// Bump this when the worker file changes.
const WORKER_URL = "/grader.worker.js?v=2";

// Default time the code itself may run before the worker is killed. It starts only after the
// worker has loaded (see "ready" below), so it measures the code, not the page or network.
export const GRADE_TIMEOUT_MS = 2000;

// How long the worker file may take to load and report "ready". Loading can be slow (a busy dev
// server, a background tab), and that says nothing about the code, so it gets its own, longer
// limit and its own error message.
export const WORKER_START_TIMEOUT_MS = 10_000;

const START_ERROR = "Grader failed to start";

// The shapes the worker posts back (see public/grader.worker.js): first "ready", then the grade.
type ReadyMessage = { type: "ready" };
type GradeReply = { testsPassed: number; testsTotal: number; error?: string };

function isReady(data: unknown): data is ReadyMessage {
  return (data as { type?: unknown } | null)?.type === "ready";
}

// Grade AI-written code for one task in a fresh Web Worker, with a hard timeout.
export function gradeCode(
  task: Task,
  variantId: VariantId,
  code: string,
  timeoutMs = GRADE_TIMEOUT_MS,
): Promise<GradeResult> {
  const testsTotal = task.tests.length;
  const failed = (error: string): GradeResult => ({
    taskId: task.id,
    variantId,
    passed: false,
    testsPassed: 0,
    testsTotal,
    error,
  });

  if (typeof Worker === "undefined") {
    return Promise.resolve(failed("Worker not available (grader runs in the browser only)"));
  }

  return new Promise<GradeResult>((resolve) => {
    let settled = false;
    let worker: Worker | undefined;
    // "starting" until the worker says ready; then "running" while the code is graded.
    let phase: "starting" | "running" = "starting";
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Settle exactly once: the first of reply / error / timeout wins, later ones are ignored.
    // Every path ends here, so the worker is always terminated.
    const finish = (result: GradeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(result);
    };

    // Startup limit: the worker file must load and say "ready" in time.
    timer = setTimeout(() => finish(failed(START_ERROR)), WORKER_START_TIMEOUT_MS);

    try {
      worker = new Worker(WORKER_URL);

      worker.onmessage = (e: MessageEvent<ReadyMessage | GradeReply>) => {
        if (isReady(e.data)) {
          if (phase !== "starting" || settled) return;
          phase = "running";
          // Swap the startup limit for the code limit, then send the work.
          // The timeout lives here on the main thread because a worker stuck in an
          // infinite loop never gets back to its event loop, so it can never report
          // back by itself. Only the page can stop it, by terminating it.
          clearTimeout(timer);
          timer = setTimeout(() => finish(failed(`Timed out after ${timeoutMs}ms`)), timeoutMs);
          worker?.postMessage({ code, entry: task.entry, tests: task.tests });
          return;
        }
        if (phase !== "running") return; // a grade before we sent any work: ignore it
        const { testsPassed, testsTotal: total, error } = e.data;
        finish({
          taskId: task.id,
          variantId,
          passed: total > 0 && testsPassed === total,
          testsPassed,
          testsTotal: total,
          ...(error !== undefined && { error }),
        });
      };

      worker.onerror = (e: ErrorEvent) => {
        e.preventDefault();
        // An error before "ready" means the file failed to load or run: not the code's fault.
        finish(failed(phase === "starting" ? START_ERROR : e.message || "Worker error"));
      };

      worker.onmessageerror = () => {
        finish(failed(phase === "starting" ? START_ERROR : "Worker reply could not be read"));
      };
    } catch {
      // Creating the worker failed synchronously.
      finish(failed(START_ERROR));
    }
  });
}
