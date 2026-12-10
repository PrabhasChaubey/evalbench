// POST /api/generate: asks Gemini to solve one task with one prompt variant.
// The browser sends only { taskId, variantId }; the server looks up the prompts itself,
// so the API key stays here and the endpoint cannot be used as a general chatbot.

import { generate } from "@/lib/gemini";
import { getTaskById } from "@/lib/tasks";
import type { VariantId } from "@/lib/types";
import { buildUserPrompt, getVariant } from "@/lib/variants";

// A Gemini call takes about 8 seconds; allow up to 60.
export const maxDuration = 60;
// No `runtime` export: with cacheComponents enabled, Next.js rejects it (even "nodejs").
// Route handlers already run on the Node.js runtime by default.

// A JSON error response.
function errorResponse(status: number, body: { error: string; retryable?: boolean }): Response {
  return Response.json(body, { status });
}

// The HTTP status on an SDK error, if it has one.
function errorStatus(err: unknown): unknown {
  return (err as { status?: unknown } | null)?.status;
}

// True when the SDK error means we hit a rate limit or used up our quota.
function isRateLimit(err: unknown): boolean {
  if (errorStatus(err) === 429) return true;
  const message = err instanceof Error ? err.message : String(err);
  return /\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(message);
}

// True when Gemini is temporarily overloaded (503 / "high demand").
function isUnavailable(err: unknown): boolean {
  if (errorStatus(err) === 503) return true;
  const message = err instanceof Error ? err.message : String(err);
  return /\b503\b|UNAVAILABLE|high demand|overloaded/i.test(message);
}

// True when the call ran out of time (the SDK throws RequestTimeoutError, "Request timed out").
// A timeout says nothing about whether the answer would have been right, so it is retryable.
function isTimeout(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  if (name === "RequestTimeoutError" || name === "ContinuationTimeoutError") return true;
  const message = err instanceof Error ? err.message : String(err);
  return /timed out/i.test(message);
}

// A short, safe error message: never the API key, never a stack trace.
function safeMessage(err: unknown): string {
  let message = err instanceof Error ? err.message : String(err);
  const key = process.env.GEMINI_API_KEY;
  if (key) message = message.split(key).join("[redacted]");
  return message.length > 300 ? message.slice(0, 300) + "…" : message;
}

export async function POST(request: Request): Promise<Response> {
  // 1. Parse and validate the body: only { taskId, variantId } is accepted.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, { error: "Invalid JSON body" });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return errorResponse(400, { error: "Body must be a JSON object with taskId and variantId" });
  }

  const { taskId, variantId } = body as { taskId?: unknown; variantId?: unknown };
  if (variantId !== "A" && variantId !== "B") {
    return errorResponse(400, { error: 'variantId must be "A" or "B"' });
  }
  const task = typeof taskId === "string" ? getTaskById(taskId) : undefined;
  if (!task) {
    return errorResponse(400, { error: `Unknown taskId: ${JSON.stringify(taskId ?? null)}` });
  }

  // 2. Build the prompts on the server and ask Gemini.
  const variant = getVariant(variantId as VariantId);
  try {
    const result = await generate(variant.systemPrompt, buildUserPrompt(task.prompt));
    return Response.json({
      taskId: task.id,
      variantId: variant.id,
      output: result.output,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      thoughtTokens: result.thoughtTokens,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    // 3. Turn failures into data the caller can act on. The SDK makes no retries of its own
    // (the free tier is only 5 requests per minute, so hidden retries would waste quota and
    // hide real errors). Instead we tell the browser runner which failures are worth retrying.
    if (isRateLimit(err)) {
      return errorResponse(429, { error: safeMessage(err), retryable: true });
    }
    if (isUnavailable(err) || isTimeout(err)) {
      return errorResponse(503, { error: safeMessage(err), retryable: true });
    }
    return errorResponse(502, { error: safeMessage(err), retryable: false });
  }
}
