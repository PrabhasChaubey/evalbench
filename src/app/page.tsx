"use client";

// Home: start a new run (quick or full) and see past runs.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CustomPromptInput } from "@/components/CustomPromptInput";
import { quickTaskIds, tasks } from "@/lib/tasks";
import type { RunRecord } from "@/lib/types";

type RunsState = { kind: "loading" } | { kind: "ready"; runs: RunRecord[] } | { kind: "error"; message: string };

// Fetch past runs. Never throws: problems come back as data.
async function fetchRuns(): Promise<RunsState> {
  try {
    const res = await fetch("/api/runs");
    if (!res.ok) return { kind: "error", message: `Could not load runs (status ${res.status})` };
    return { kind: "ready", runs: (await res.json()) as RunRecord[] };
  } catch (err) {
    return { kind: "error", message: `Could not load runs: ${err instanceof Error ? err.message : String(err)}` };
  }
}

export default function Home() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState("");
  const [runs, setRuns] = useState<RunsState>({ kind: "loading" });

  useEffect(() => {
    let active = true; // ignore a late reply if the page is gone
    fetchRuns().then((r) => {
      if (active) setRuns(r);
    });
    return () => {
      active = false;
    };
  }, []);

  // Create a run and open its page. The run is not started here: the user presses Start there.
  // With text in the prompt box, it is sent as customPrompt and becomes Variant B in this run;
  // an empty box (or only spaces) creates a normal run, exactly as before.
  async function createRun(taskIds: string[]) {
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    const trimmed = customPrompt.trim();
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(trimmed === "" ? { taskIds } : { taskIds, customPrompt: trimmed }),
      });
      if (!res.ok) {
        let message = `status ${res.status}`;
        try {
          const body = (await res.json()) as { error?: unknown };
          if (typeof body.error === "string") message = body.error;
        } catch {
          // keep the status message
        }
        // The prompt (400) and daily limit (429) messages are already full, friendly
        // sentences: show them as they are.
        if (res.status === 400 || res.status === 429) {
          setCreateError(message);
          setCreating(false);
          return;
        }
        throw new Error(message);
      }
      const run = (await res.json()) as RunRecord;
      router.push(`/runs/${run.id}`);
    } catch (err) {
      setCreateError(`Could not create run: ${err instanceof Error ? err.message : String(err)}`);
      setCreating(false);
    }
  }

  const allTaskIds = tasks.map((t) => t.id);
  const n = allTaskIds.length;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-16 font-sans">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-semibold tracking-tight">EvalBench</h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400">
          Compare two prompt styles on auto-graded coding tasks.
        </p>
      </header>

      <section className="flex flex-col gap-4">
        <CustomPromptInput value={customPrompt} onChange={setCustomPrompt} disabled={creating} />
        <div className="flex flex-col gap-4 sm:flex-row">
          <RunButton
            label="Start quick run"
            hint={`${quickTaskIds.length} tasks, ${quickTaskIds.length * 2} model calls, about 1 minute`}
            disabled={creating}
            onClick={() => createRun(quickTaskIds)}
          />
          <RunButton
            label="Start full run"
            hint={`${n} tasks, ${n * 2} model calls, about 2 to 3 minutes`}
            disabled={creating}
            onClick={() => createRun(allTaskIds)}
          />
        </div>
        {creating && <p className="text-sm text-zinc-600 dark:text-zinc-400">Creating run...</p>}
        {createError && (
          <div className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
            {createError}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Past runs</h2>
        {runs.kind === "loading" && <p className="text-zinc-600 dark:text-zinc-400">Loading...</p>}
        {runs.kind === "error" && <p className="text-red-600">{runs.message}</p>}
        {runs.kind === "ready" && runs.runs.length === 0 && (
          <p className="text-zinc-600 dark:text-zinc-400">No runs yet.</p>
        )}
        {runs.kind === "ready" && runs.runs.length > 0 && (
          <ul className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {runs.runs.map((run) => (
              <li key={run.id}>
                <Link
                  href={`/runs/${run.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900"
                >
                  <span className="font-medium">{new Date(run.createdAt).toLocaleString()}</span>
                  <span className="text-zinc-600 dark:text-zinc-400">{run.model}</span>
                  <span className="text-zinc-600 dark:text-zinc-400">
                    {run.taskIds.length} {run.taskIds.length === 1 ? "task" : "tasks"}
                  </span>
                  <span className={run.status === "done" ? "text-green-600" : "text-amber-600"}>{run.status}</span>
                  {run.seeded && (
                    <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-xs dark:bg-zinc-800">seeded</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

// A start button with a small hint underneath.
function RunButton({
  label,
  hint,
  disabled,
  onClick,
}: {
  label: string;
  hint: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {label}
      </button>
      <span className="text-xs text-zinc-600 dark:text-zinc-400">{hint}</span>
    </div>
  );
}
