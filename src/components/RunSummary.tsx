// A vs B summary card for one run: the one-line verdict plus the key numbers side by side.
// All numbers count only tasks that BOTH variants completed (see getPairedResults), so a
// half-finished run cannot favour the variant that happened to get further.

import { getPairedResults, getVerdict, summarize } from "@/lib/stats";
import type { ResultRecord, Variant, VariantId } from "@/lib/types";

// "+3" / "-3" / "0": a signed whole number.
function signed(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : `${r}`;
}

// Percent change from A to B with a sign, or "-" when A is 0 (no meaningful percent).
function percentChange(a: number, b: number): string {
  return a === 0 ? "-" : `${signed(((b - a) / a) * 100)}%`;
}

// Column title for a variant, for example "A: Baseline".
function variantLabel(variants: Variant[], id: VariantId): string {
  const v = variants.find((x) => x.id === id);
  return v ? `${v.id}: ${v.name}` : id;
}

export default function RunSummary({ results, variants }: { results: ResultRecord[]; variants: Variant[] }) {
  const paired = getPairedResults(results);
  const pairs = paired.A.length;
  const a = summarize(paired.A);
  const b = summarize(paired.B);
  const verdict = getVerdict(a, b, pairs);

  const rows: { metric: string; a: string; b: string; change: string }[] = [
    {
      metric: "Pass rate",
      a: `${Math.round(a.passRate)}%`,
      b: `${Math.round(b.passRate)}%`,
      change: `${signed(b.passRate - a.passRate)} pts`,
    },
    { metric: "Tasks passed", a: `${a.passed} / ${a.n}`, b: `${b.passed} / ${b.n}`, change: "" },
    {
      metric: "Avg generated tokens",
      a: `${Math.round(a.avgGeneratedTokens)}`,
      b: `${Math.round(b.avgGeneratedTokens)}`,
      change: percentChange(a.avgGeneratedTokens, b.avgGeneratedTokens),
    },
    {
      metric: "Avg input tokens",
      a: `${Math.round(a.avgInputTokens)}`,
      b: `${Math.round(b.avgInputTokens)}`,
      change: percentChange(a.avgInputTokens, b.avgInputTokens),
    },
    {
      metric: "Median time (s)",
      a: (a.medianLatencyMs / 1000).toFixed(1),
      b: (b.medianLatencyMs / 1000).toFixed(1),
      change: percentChange(a.medianLatencyMs, b.medianLatencyMs),
    },
  ];

  return (
    <section className="flex flex-col gap-4 rounded-md border border-zinc-200 p-5 dark:border-zinc-800">
      <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Summary</h2>
      {/* The verdict talks about "B"; name both sides with this run's own labels. */}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {variantLabel(variants, "B")} compared with {variantLabel(variants, "A")}
      </p>
      <p className="text-2xl font-semibold tracking-tight">{verdict.headline}</p>

      {pairs > 0 && (
        <>
          {verdict.smallSample && (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Based on {pairs} {pairs === 1 ? "task" : "tasks"}. Treat this as a rough guide, not proof.
            </p>
          )}
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-300 dark:border-zinc-700">
                <th className="py-2 pr-4">Metric</th>
                <th className="py-2 pr-4">{variantLabel(variants, "A")}</th>
                <th className="py-2 pr-4">{variantLabel(variants, "B")}</th>
                <th className="py-2">Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.metric} className="border-b border-zinc-200 dark:border-zinc-800">
                  <td className="py-2 pr-4">{row.metric}</td>
                  <td className="py-2 pr-4">{row.a}</td>
                  <td className="py-2 pr-4">{row.b}</td>
                  <td className="py-2">{row.change}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Time is the median of single calls, so it is a rough hint. Token counts are the reliable measure.
          </p>
        </>
      )}
    </section>
  );
}
