"use client";

import { useState } from "react";
import { gradeCode } from "@/lib/grader";
import { getTaskById } from "@/lib/tasks";
import type { GradeResult } from "@/lib/types";

// What we expect the grader to report for a sample.
type Expected = {
  passed: boolean;
  testsPassed?: number; // check the exact count when set
  timeout?: boolean; // expect a "Timed out" error when true
  error?: boolean; // expect some error message when true
};

// One hard-coded code sample to grade.
type Sample = { name: string; code: string; expected: Expected };

// One finished row of the results table.
type Row = { sample: Sample; result: GradeResult; ms: number };

const SAMPLES: Sample[] = [
  {
    name: "Correct slugify",
    code: String.raw`function slugify(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}`,
    expected: { passed: true, testsPassed: 6 },
  },
  {
    name: "Buggy slugify (no accent removal)",
    code: String.raw`function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}`,
    expected: { passed: false, testsPassed: 5 },
  },
  {
    name: "Infinite loop",
    code: `function slugify(s) { while (true) {} }`,
    expected: { passed: false, timeout: true },
  },
  {
    name: "Syntax error",
    code: `function slugify(s) { return s.toLowerCase( }`,
    expected: { passed: false, testsPassed: 0, error: true },
  },
];

// Does the grader's result agree with what we expected?
function matches(expected: Expected, result: GradeResult): boolean {
  if (result.passed !== expected.passed) return false;
  if (expected.testsPassed !== undefined && result.testsPassed !== expected.testsPassed) return false;
  if (expected.timeout && !result.error?.startsWith("Timed out")) return false;
  if (expected.error && !result.error) return false;
  return true;
}

// Human-readable summary of an expectation, for the table.
function describeExpected(expected: Expected, total: number): string {
  const verdict = expected.passed ? "pass" : "fail";
  if (expected.timeout) return `${verdict}, timeout`;
  if (expected.testsPassed !== undefined) {
    return `${verdict}, ${expected.testsPassed}/${total}${expected.error ? ", error" : ""}`;
  }
  return verdict;
}

export default function GraderTestPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const running = current !== null;

  async function runChecks() {
    setRows([]);
    setProblem(null);

    const task = getTaskById("util-slugify");
    if (!task) {
      setProblem('Task "util-slugify" not found.');
      return;
    }

    // One after another, so a timeout in one sample cannot affect the others.
    for (const sample of SAMPLES) {
      setCurrent(sample.name);
      const start = performance.now();
      const result = await gradeCode(task, "A", sample.code);
      const ms = Math.round(performance.now() - start);
      setRows((prev) => [...prev, { sample, result, ms }]);
    }
    setCurrent(null);
  }

  const total = getTaskById("util-slugify")?.tests.length ?? 0;
  const matched = rows.filter((r) => matches(r.sample.expected, r.result)).length;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-16 font-sans">
      <h1 className="text-3xl font-semibold tracking-tight">Grader check</h1>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={runChecks}
          disabled={running}
          className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {running ? "Running..." : "Run grader checks"}
        </button>
        {running && <span className="text-zinc-600 dark:text-zinc-400">Running: {current}</span>}
        {!running && rows.length === SAMPLES.length && (
          <span className={matched === SAMPLES.length ? "text-green-600" : "text-red-600"}>
            {matched}/{SAMPLES.length} samples match
          </span>
        )}
      </div>

      {problem && <p className="text-red-600">{problem}</p>}

      {rows.length > 0 && (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-300 dark:border-zinc-700">
              <th className="py-2 pr-4">Sample</th>
              <th className="py-2 pr-4">Expected</th>
              <th className="py-2 pr-4">Actual</th>
              <th className="py-2 pr-4">Error</th>
              <th className="py-2 pr-4">Time (ms)</th>
              <th className="py-2">Match</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ sample, result, ms }) => {
              const ok = matches(sample.expected, result);
              return (
                <tr key={sample.name} className="border-b border-zinc-200 dark:border-zinc-800">
                  <td className="py-2 pr-4">{sample.name}</td>
                  <td className="py-2 pr-4">{describeExpected(sample.expected, total)}</td>
                  <td className="py-2 pr-4">
                    {result.passed ? "pass" : "fail"}, {result.testsPassed}/{result.testsTotal}
                  </td>
                  <td className="py-2 pr-4 font-mono text-xs">{result.error ?? "—"}</td>
                  <td className="py-2 pr-4">{ms}</td>
                  <td className={`py-2 ${ok ? "text-green-600" : "text-red-600"}`}>
                    {ok ? "✓" : "✗"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
