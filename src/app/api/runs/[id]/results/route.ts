// POST /api/runs/[id]/results: save one graded result for a run.
// The body is a ResultRecord without runId and createdAt; the server adds those.

import { getRun, saveResult } from "@/lib/runs";
import type { ResultRecord } from "@/lib/types";

// Numeric fields that must be present and finite.
const NUMBER_FIELDS = [
  "inputTokens",
  "outputTokens",
  "thoughtTokens",
  "latencyMs",
  "testsPassed",
  "testsTotal",
] as const;

// Check the body shape. Returns an error message, or null when it is valid.
function validate(b: Record<string, unknown>): string | null {
  if (typeof b.taskId !== "string") return "taskId must be a string";
  if (b.variantId !== "A" && b.variantId !== "B") return 'variantId must be "A" or "B"';
  if (typeof b.output !== "string") return "output must be a string";
  if (typeof b.passed !== "boolean") return "passed must be a boolean";
  for (const field of NUMBER_FIELDS) {
    const value = b[field];
    if (typeof value !== "number" || !Number.isFinite(value)) return `${field} must be a number`;
  }
  if (b.error !== undefined && typeof b.error !== "string") return "error must be a string";
  return null;
}

export async function POST(request: Request, ctx: RouteContext<"/api/runs/[id]/results">): Promise<Response> {
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Body must be a JSON object" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  const problem = validate(b);
  if (problem) return Response.json({ error: problem }, { status: 400 });

  try {
    const run = await getRun(id);
    if (!run) return Response.json({ error: "Run not found" }, { status: 404 });
    if (!run.taskIds.includes(b.taskId as string)) {
      return Response.json({ error: `taskId is not part of this run: ${b.taskId}` }, { status: 400 });
    }

    // Copy only the known fields, so nothing unexpected is stored.
    const result: ResultRecord = {
      runId: run.id,
      taskId: b.taskId as string,
      variantId: b.variantId as ResultRecord["variantId"],
      output: b.output as string,
      inputTokens: b.inputTokens as number,
      outputTokens: b.outputTokens as number,
      thoughtTokens: b.thoughtTokens as number,
      latencyMs: b.latencyMs as number,
      passed: b.passed as boolean,
      testsPassed: b.testsPassed as number,
      testsTotal: b.testsTotal as number,
      ...(typeof b.error === "string" && { error: b.error }),
      createdAt: new Date().toISOString(),
    };
    await saveResult(result);
    return Response.json({ ok: true });
  } catch {
    // Generic message: driver errors can contain connection details.
    return Response.json({ error: "Database error" }, { status: 500 });
  }
}
