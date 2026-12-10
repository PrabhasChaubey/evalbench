"use client";

// Text box for the user's own system prompt, which replaces Variant B in a new run.
// The server checks it again (trimmed, not empty, at most 600 characters).

// Must match the limit in POST /api/runs.
export const CUSTOM_PROMPT_MAX_CHARS = 600;

export function CustomPromptInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const count = value.length;
  const nearLimit = count >= CUSTOM_PROMPT_MAX_CHARS * 0.9;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="custom-prompt" className="text-sm font-medium">
        Your own prompt (optional)
      </label>
      <textarea
        id="custom-prompt"
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, CUSTOM_PROMPT_MAX_CHARS))}
        // maxLength stops typing and pasting past the limit; the slice above is a backup.
        maxLength={CUSTOM_PROMPT_MAX_CHARS}
        disabled={disabled}
        rows={4}
        placeholder="For example: You are a senior JavaScript engineer. Reply with only the function in one code block."
        aria-describedby="custom-prompt-help custom-prompt-count"
        className="w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder:text-zinc-600"
      />
      <div className="flex items-start justify-between gap-4 text-xs">
        <span id="custom-prompt-help" className="text-zinc-600 dark:text-zinc-400">
          Replaces the Compact prompt as Variant B. Compared against the Baseline.
        </span>
        <span
          id="custom-prompt-count"
          className={`shrink-0 tabular-nums ${nearLimit ? "text-amber-600" : "text-zinc-600 dark:text-zinc-400"}`}
        >
          {count} / {CUSTOM_PROMPT_MAX_CHARS}
        </span>
      </div>
    </div>
  );
}
