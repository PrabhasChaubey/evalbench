// The variants a run actually used, for display on the run page.
// Each run saves its own copy of the variants (B may be a user's custom prompt), so that copy
// is the truth. Old runs without a saved copy, or with a field missing, fall back to the
// global variant for that id.

import type { Variant, VariantId } from "@/lib/types";
import { getVariant } from "@/lib/variants";

const VARIANT_IDS: VariantId[] = ["A", "B"];

export function runVariants(saved: Variant[] | undefined): Variant[] {
  const list = Array.isArray(saved) ? saved : [];
  return VARIANT_IDS.map((id) => {
    const global = getVariant(id);
    const own = list.find((v) => v?.id === id);
    return {
      id,
      name: typeof own?.name === "string" && own.name !== "" ? own.name : global.name,
      systemPrompt:
        typeof own?.systemPrompt === "string" && own.systemPrompt !== "" ? own.systemPrompt : global.systemPrompt,
    };
  });
}

// "A: Baseline", "B: Custom"...
export function variantLabel(variants: Variant[], id: VariantId): string {
  const v = variants.find((x) => x.id === id);
  return v ? `${v.id}: ${v.name}` : id;
}
