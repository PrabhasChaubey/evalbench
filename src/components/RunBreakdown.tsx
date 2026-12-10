// A vs B broken down by task type and by difficulty, as simple labelled bars.
// Only tasks that BOTH variants completed are counted (getGroupStats uses paired results),
// so a half-finished run cannot favour one variant inside a group.

import { getGroupStats, type GroupStats } from "@/lib/stats";
import { tasks } from "@/lib/tasks";
import type { ResultRecord, Variant, VariantId } from "@/lib/types";

// Bar colours: clearly different for A and B. The text label always says which is which,
// so the colour is never the only way to tell them apart.
const BAR_COLOR: Record<VariantId, string> = { A: "bg-sky-500", B: "bg-amber-500" };

// Label for a variant, for example "A: Baseline".
function variantLabel(variants: Variant[], id: VariantId): string {
  const v = variants.find((x) => x.id === id);
  return v ? `${v.id}: ${v.name}` : id;
}

// One labelled horizontal bar. `fraction` is 0..1 of the full width.
function Bar({ label, value, fraction, id }: { label: string; value: string; fraction: number; id: VariantId }) {
  const width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
  return (
    <div className="grid grid-cols-[10rem_1fr] items-center gap-3 text-sm">
      <span className="truncate">
        {label} <span className="font-medium">{value}</span>
      </span>
      <div className="h-3 w-full overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800" aria-hidden="true">
        <div className={`h-full ${BAR_COLOR[id]}`} style={{ width }} />
      </div>
    </div>
  );
}

// One group (for example "tricky"): pass rate bars and generated-token bars for A and B.
function GroupBlock({ group, variants }: { group: GroupStats; variants: Variant[] }) {
  const labelA = variantLabel(variants, "A");
  const labelB = variantLabel(variants, "B");
  // Token bars: the larger of A and B fills the bar.
  const maxTokens = Math.max(group.A.avgGeneratedTokens, group.B.avgGeneratedTokens);
  const tokenFraction = (n: number) => (maxTokens > 0 ? n / maxTokens : 0);

  return (
    <div className="flex flex-col gap-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
      <h4 className="font-medium">
        {group.key}{" "}
        <span className="font-normal text-zinc-600 dark:text-zinc-400">
          ({group.pairs} {group.pairs === 1 ? "task" : "tasks"})
        </span>
      </h4>

      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Pass rate</span>
        <Bar id="A" label={labelA} value={`${Math.round(group.A.passRate)}%`} fraction={group.A.passRate / 100} />
        <Bar id="B" label={labelB} value={`${Math.round(group.B.passRate)}%`} fraction={group.B.passRate / 100} />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
          Avg generated tokens
        </span>
        <Bar
          id="A"
          label={labelA}
          value={`${Math.round(group.A.avgGeneratedTokens)}`}
          fraction={tokenFraction(group.A.avgGeneratedTokens)}
        />
        <Bar
          id="B"
          label={labelB}
          value={`${Math.round(group.B.avgGeneratedTokens)}`}
          fraction={tokenFraction(group.B.avgGeneratedTokens)}
        />
      </div>
    </div>
  );
}

export default function RunBreakdown({ results, variants }: { results: ResultRecord[]; variants: Variant[] }) {
  const byType = getGroupStats(results, tasks, "type");
  const byDifficulty = getGroupStats(results, tasks, "difficulty");
  if (byType.length === 0 && byDifficulty.length === 0) return null;

  const sections = [
    { title: "By task type", groups: byType },
    { title: "By difficulty", groups: byDifficulty },
  ];

  return (
    <section className="flex flex-col gap-6 rounded-md border border-zinc-200 p-5 dark:border-zinc-800">
      <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Breakdown</h2>
      {sections.map((s) => (
        <div key={s.title} className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold tracking-tight">{s.title}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {s.groups.map((g) => (
              <GroupBlock key={g.key} group={g} variants={variants} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
