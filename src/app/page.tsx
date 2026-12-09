import { tasks } from "@/lib/tasks";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-6 py-16 font-sans">
      <h1 className="text-4xl font-semibold tracking-tight">EvalBench</h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        A mini eval harness that compares two prompt variants on auto-graded
        coding tasks.
      </p>
      <p className="text-lg">Tasks loaded: {tasks.length}</p>
    </main>
  );
}
