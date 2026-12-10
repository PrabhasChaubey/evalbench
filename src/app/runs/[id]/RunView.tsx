"use client";

// One run: shows its results, and starts, continues or stops it in this browser tab.
// The run happens here (not on the server) because grading uses a Web Worker.

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import RunBreakdown from "@/components/RunBreakdown";
import RunSummary from "@/components/RunSummary";
import { runAll, type ResultBody } from "@/lib/runner";
import { getTaskById } from "@/lib/tasks";
import type { ResultRecord, RunRecord, Variant } from "@/lib/types";
import PromptsUsed from "./PromptsUsed";
import { runVariants, variantLabel } from "./runVariants";

type RunData = { run: RunRecord; results: ResultBody[] };
type Notice = { kind: "error" | "info"; text: string };

type LoadResult = { kind: "ready"; data: RunData } | { kind: "notfound" } | { kind: "error"; message: string };

const VARIANT_ORDER = ["A", "B"];

// Fetch the run and its results. Never throws: problems come back as data.
async function fetchRun(id: string): Promise<LoadResult> {
  try {
    const res = await fetch(`/api/runs/${encodeURIComponent(id)}`);
    if (res.status === 404) return { kind: "notfound" };
    if (!res.ok) return { kind: "error", message: `status ${res.status}` };
    return { kind: "ready", data: (await res.json()) as RunData };
  } catch (err) {
    return { kind: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

// Results in task order, then variant A before B.
function sortResults(results: ResultBody[], taskIds: string[]): ResultBody[] {
  return [...results].sort(
    (a, b) =>
      taskIds.indexOf(a.taskId) - taskIds.indexOf(b.taskId) ||
      VARIANT_ORDER.indexOf(a.variantId) - VARIANT_ORDER.indexOf(b.variantId),
  );
}

// The next job without a saved result, in the same interleaved order runAll uses.
function nextJob(run: RunRecord, variants: Variant[], results: ResultBody[]): string | null {
  const saved = new Set(results.map((r) => `${r.taskId}/${r.variantId}`));
  for (const taskId of run.taskIds) {
    for (const v of variants) {
      if (!saved.has(`${taskId}/${v.id}`)) return `${taskId} / ${v.id}`;
    }
  }
  return null;
}

export default function RunView() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<RunData | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Result rows whose detail (the model's reply) is open, keyed "taskId/variantId".
  const [openRows, setOpenRows] = useState<Set<string>>(() => new Set());

  function toggleRow(key: string) {
    setOpenRows((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  const abortRef = useRef<AbortController | null>(null);
  // A ref, not state, so a double click can never start two runs before React re-renders.
  const runningRef = useRef(false);

  // Put a fetched run into state.
  const applyLoad = useCallback((r: LoadResult) => {
    if (r.kind === "ready") {
      setData(r.data);
      setLoadState("ready");
    } else if (r.kind === "notfound") {
      setLoadState("notfound");
    } else {
      setLoadState((s) => (s === "ready" ? s : "error"));
      setNotice({ kind: "error", text: `Could not load run: ${r.message}` });
    }
  }, []);

  useEffect(() => {
    let active = true; // ignore a late reply if the id changed or the page is gone
    fetchRun(id).then((r) => {
      if (active) applyLoad(r);
    });
    return () => {
      active = false;
    };
  }, [id, applyLoad]);

  // Leaving the page stops the loop, so it does not keep calling Gemini in the background.
  useEffect(() => () => abortRef.current?.abort(), []);

  async function start() {
    if (!data || runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setNotice(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const outcome = await runAll({
        runId: data.run.id,
        taskIds: data.run.taskIds,
        existing: data.results.map((r) => ({ taskId: r.taskId, variantId: r.variantId })),
        signal: controller.signal,
        onProgress: ({ result }) => {
          if (!result) return;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  results: [
                    ...prev.results.filter((r) => !(r.taskId === result.taskId && r.variantId === result.variantId)),
                    result,
                  ],
                }
              : prev,
          );
        },
      });

      if (outcome.error) setNotice({ kind: "error", text: outcome.error });
      else if (outcome.stopped) setNotice({ kind: "info", text: "Stopped. You can continue later." });
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      abortRef.current = null;
      runningRef.current = false;
      setRunning(false);
      applyLoad(await fetchRun(id)); // refresh the status (it becomes "done" when every job is saved)
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  if (loadState === "loading") {
    return <Shell><p className="text-zinc-600 dark:text-zinc-400">Loading run...</p></Shell>;
  }
  if (loadState === "notfound") {
    return <Shell><p className="text-red-600">Run not found.</p></Shell>;
  }
  if (!data) {
    return <Shell><p className="text-red-600">{notice?.text ?? "Could not load run."}</p></Shell>;
  }

  const { run } = data;
  // The names and prompts this run actually used (a custom B shows as "Custom" with its text).
  const variants = runVariants(run.variants);
  const results = sortResults(data.results, run.taskIds);
  const total = run.taskIds.length * variants.length;
  const done = results.length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const current = running ? nextJob(run, variants, data.results) : null;

  let button;
  if (running) {
    button = (
      <button type="button" onClick={stop} className="rounded-md bg-red-600 px-4 py-2 text-white hover:bg-red-700">
        Stop
      </button>
    );
  } else if (run.status === "done") {
    button = (
      <button type="button" disabled className="rounded-md bg-zinc-900 px-4 py-2 text-white opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
        Completed
      </button>
    );
  } else {
    button = (
      <button type="button" onClick={start} className="rounded-md bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
        {done === 0 ? "Start run" : "Continue run"}
      </button>
    );
  }

  return (
    <Shell>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          Run <span className="font-mono text-2xl">…{run.id.slice(-8)}</span>
        </h1>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <Field label="Model" value={run.model} />
          <Field label="Created" value={new Date(run.createdAt).toLocaleString()} />
          <Field
            label="Status"
            value={run.status}
            valueClass={run.status === "done" ? "text-green-600" : "text-amber-600"}
          />
          <Field label="Tasks" value={String(run.taskIds.length)} />
          <Field label="Variants" value={variants.map((v) => `${v.id}: ${v.name}`).join(", ")} />
        </dl>
      </header>

      <PromptsUsed variants={variants} />

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-sm">
          <span>
            Progress: {done} / {total}
          </span>
          <span className="text-zinc-600 dark:text-zinc-400">{percent}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div className="h-full bg-green-600 transition-all" style={{ width: `${percent}%` }} />
        </div>
      </section>

      {/* Results added during a run lack runId/createdAt, which the summary never reads. */}
      <RunSummary results={results as ResultRecord[]} variants={variants} />
      <RunBreakdown results={results as ResultRecord[]} variants={variants} />

      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-4">
          {button}
          {current && (
            <span className="text-zinc-600 dark:text-zinc-400">
              Now: <span className="font-mono">{current}</span>
            </span>
          )}
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Keep this tab open while the run is in progress. One call is made about every 5 seconds.
        </p>
      </section>

      {notice && (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
              : "border-zinc-300 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          }`}
        >
          {notice.text}
        </div>
      )}

      {results.length > 0 && (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-300 dark:border-zinc-700">
              <th className="py-2 pr-4">Task</th>
              <th className="py-2 pr-4">Variant</th>
              <th className="py-2 pr-4">Passed</th>
              <th className="py-2 pr-4">Tests</th>
              <th className="py-2 pr-4">Output tokens</th>
              <th className="py-2 pr-4">Thought tokens</th>
              <th className="py-2 pr-4">Time (ms)</th>
              <th className="py-2 pr-4">Error</th>
              <th className="py-2">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => {
              const key = `${r.taskId}/${r.variantId}`;
              const isOpen = openRows.has(key);
              const detailId = `detail-${r.taskId}-${r.variantId}`;
              return (
                <Fragment key={key}>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800">
                    <td className="py-2 pr-4 font-mono text-xs">{r.taskId}</td>
                    <td className="py-2 pr-4">{variantLabel(variants, r.variantId)}</td>
                    <td className={`py-2 pr-4 ${r.passed ? "text-green-600" : "text-red-600"}`}>
                      {r.passed ? "yes" : "no"}
                    </td>
                    <td className="py-2 pr-4">
                      {r.testsPassed}/{r.testsTotal}
                    </td>
                    <td className="py-2 pr-4">{r.outputTokens}</td>
                    <td className="py-2 pr-4">{r.thoughtTokens}</td>
                    <td className="py-2 pr-4">{r.latencyMs}</td>
                    <td className="py-2 pr-4 font-mono text-xs">{r.error ?? "—"}</td>
                    <td className="py-2">
                      <button
                        type="button"
                        onClick={() => toggleRow(key)}
                        aria-expanded={isOpen}
                        aria-controls={detailId}
                        className="rounded border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        {isOpen ? "Hide" : "View"}
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr id={detailId} className="border-b border-zinc-200 dark:border-zinc-800">
                      <td colSpan={9} className="py-3">
                        <ResultDetail result={r} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </Shell>
  );
}

// Page frame shared by every state.
function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-16 font-sans">{children}</main>;
}

// One label/value pair in the header.
function Field({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex gap-2">
      <dt className="text-zinc-600 dark:text-zinc-400">{label}:</dt>
      <dd className={valueClass}>{value}</dd>
    </div>
  );
}

// The evidence for one result: task, tests, error and the model's full raw reply.
// The reply is shown as plain text (React escapes it), never rendered as HTML.
function ResultDetail({ result }: { result: ResultBody }) {
  const title = getTaskById(result.taskId)?.title ?? result.taskId;
  return (
    <div className="flex flex-col gap-2 rounded-md bg-zinc-50 p-4 dark:bg-zinc-900">
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-zinc-600 dark:text-zinc-400">
          Tests passed: {result.testsPassed} / {result.testsTotal}
        </span>
      </div>
      {result.error && (
        <p className="text-sm text-red-700 dark:text-red-300">
          Error: <span className="font-mono">{result.error}</span>
        </p>
      )}
      <pre className="max-h-[300px] overflow-auto whitespace-pre-wrap break-words rounded border border-zinc-200 bg-white p-3 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-950">
        {result.output === "" ? "(no reply saved)" : result.output}
      </pre>
    </div>
  );
}
