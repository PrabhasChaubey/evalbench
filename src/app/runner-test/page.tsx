"use client";

// DEVELOPMENT TEST PAGE: runs util-slugify with variants A and B through the real pipeline
// (Gemini -> extract -> grade -> save). Each click makes 2+ real Gemini calls and leaves one
// test run in the database.

import { useState } from "react";
import { runTask, type ResultBody } from "@/lib/runner";
import { getTaskById } from "@/lib/tasks";
import type { RunRecord, VariantId } from "@/lib/types";

// Pause between the two variants, to stay well under the free tier's per-minute limit.
const PAUSE_BETWEEN_VARIANTS_MS = 5_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function RunnerTestPage() {
  const [rows, setRows] = useState<ResultBody[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const running = current !== null;

  async function run() {
    setRows([]);
    setSummary(null);
    setProblem(null);
    try {
      const task = getTaskById("util-slugify");
      if (!task) throw new Error('Task "util-slugify" not found');

      setCurrent("Creating run...");
      const created = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskIds: [task.id] }),
      });
      if (!created.ok) throw new Error(`Could not create run (status ${created.status})`);
      const run = (await created.json()) as RunRecord;

      // One after the other, never at the same time.
      const order: VariantId[] = ["A", "B"];
      for (const [i, variantId] of order.entries()) {
        if (i > 0) {
          setCurrent(`Waiting ${PAUSE_BETWEEN_VARIANTS_MS / 1000}s before variant ${variantId}...`);
          await sleep(PAUSE_BETWEEN_VARIANTS_MS);
        }
        setCurrent(`Running variant ${variantId}...`);
        const result = await runTask(run.id, task, variantId);
        setRows((prev) => [...prev, result]);
      }

      setCurrent("Reading run...");
      const res = await fetch(`/api/runs/${run.id}`);
      if (!res.ok) throw new Error(`Could not read run (status ${res.status})`);
      const data = (await res.json()) as { run: RunRecord; results: ResultBody[] };
      setSummary(`Run ${data.run.id}: status "${data.run.status}", ${data.results.length} results saved`);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setCurrent(null);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-16 font-sans">
      <h1 className="text-3xl font-semibold tracking-tight">Runner check</h1>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {running ? "Running..." : "Run slugify with A and B"}
        </button>
        {running && <span className="text-zinc-600 dark:text-zinc-400">{current}</span>}
      </div>

      {problem && <p className="text-red-600">{problem}</p>}

      {rows.length > 0 && (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-300 dark:border-zinc-700">
              <th className="py-2 pr-4">Variant</th>
              <th className="py-2 pr-4">Passed</th>
              <th className="py-2 pr-4">Tests</th>
              <th className="py-2 pr-4">Input tokens</th>
              <th className="py-2 pr-4">Output tokens</th>
              <th className="py-2 pr-4">Thought tokens</th>
              <th className="py-2 pr-4">Time (ms)</th>
              <th className="py-2">Error</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.variantId} className="border-b border-zinc-200 dark:border-zinc-800">
                <td className="py-2 pr-4">{r.variantId}</td>
                <td className={`py-2 pr-4 ${r.passed ? "text-green-600" : "text-red-600"}`}>
                  {r.passed ? "yes" : "no"}
                </td>
                <td className="py-2 pr-4">
                  {r.testsPassed}/{r.testsTotal}
                </td>
                <td className="py-2 pr-4">{r.inputTokens}</td>
                <td className="py-2 pr-4">{r.outputTokens}</td>
                <td className="py-2 pr-4">{r.thoughtTokens}</td>
                <td className="py-2 pr-4">{r.latencyMs}</td>
                <td className="py-2 font-mono text-xs">{r.error ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {summary && <p>{summary}</p>}
    </main>
  );
}
