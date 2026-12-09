import type { GradeResult, Task, VariantId } from "@/lib/types";

// Default time a single grading call may take before the worker is killed.
export const GRADE_TIMEOUT_MS = 2000;

// The shape the worker posts back (see public/grader.worker.js).
type WorkerReply = { testsPassed: number; testsTotal: number; error?: string };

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

    // Settle exactly once: the first of reply / error / timeout wins, later ones are ignored.
    const finish = (result: GradeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(result);
    };

    // The timeout lives here on the main thread because a worker stuck in an
    // infinite loop never gets back to its event loop, so it can never report
    // back by itself. Only the page can stop it, by terminating it.
    const timer = setTimeout(() => finish(failed(`Timed out after ${timeoutMs}ms`)), timeoutMs);

    try {
      worker = new Worker("/grader.worker.js");

      worker.onmessage = (e: MessageEvent<WorkerReply>) => {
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
        finish(failed(e.message || "Worker error"));
      };

      worker.onmessageerror = () => {
        finish(failed("Worker reply could not be read"));
      };

      worker.postMessage({ code, entry: task.entry, tests: task.tests });
    } catch (err) {
      // Creating the worker or posting to it failed synchronously.
      finish(failed(err instanceof Error ? err.message : String(err)));
    }
  });
}
