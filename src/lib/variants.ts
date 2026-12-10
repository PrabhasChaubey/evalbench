import type { Variant, VariantId } from "@/lib/types";

// The two prompt styles being compared. Only the system prompt differs between them.
export const variants: Variant[] = [
  {
    id: "A",
    name: "Baseline",
    systemPrompt: "You are a helpful coding assistant. Solve the task you are given.",
  },
  {
    id: "B",
    name: "Compact",
    systemPrompt:
      "You are a coding assistant. Reply with ONLY one fenced javascript code block containing the requested function. No explanation, no comments, no example usage, no extra text. Keep the code short and correct, and handle the edge cases listed in the task.",
  },
];

// Look up a variant by id; throws if the id is unknown.
export function getVariant(id: VariantId): Variant {
  const variant = variants.find((v) => v.id === id);
  if (!variant) {
    throw new Error(`Unknown variant id: "${id}". Known ids: ${variants.map((v) => v.id).join(", ")}`);
  }
  return variant;
}

// The single place that shapes the user message; both variants use it so the comparison stays fair.
export function buildUserPrompt(taskPrompt: string): string {
  return taskPrompt;
}
