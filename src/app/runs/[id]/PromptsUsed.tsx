// "Prompts used": the exact system prompt each variant used in this run, so the reader can see
// what is being compared. B may be text a user typed, so prompts are shown as plain text only
// (React escapes it; nothing is rendered as HTML or Markdown).

import type { Variant } from "@/lib/types";

export default function PromptsUsed({ variants }: { variants: Variant[] }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Prompts used</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {variants.map((v) => (
          <div key={v.id} className="flex min-w-0 flex-col gap-2 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
            <h3 className="text-sm font-medium">
              {v.id}: {v.name}
            </h3>
            <pre
              tabIndex={0}
              aria-label={`System prompt for variant ${v.id}`}
              className="max-h-40 overflow-auto whitespace-pre-wrap wrap-break-word rounded border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs dark:border-zinc-800 dark:bg-zinc-900"
            >
              {v.systemPrompt}
            </pre>
          </div>
        ))}
      </div>
    </section>
  );
}
