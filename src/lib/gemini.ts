// The only module that knows how to call Gemini. If the SDK or model changes, edit only this file.
// SERVER ONLY: this file reads GEMINI_API_KEY, so it must only be imported from server code
// (API routes, server components). Never import it from a "use client" file.

import { GoogleGenAI } from "@google/genai";

// What one model call produced. Token counts default to 0 when the API omits them.
export type GenerateResult = {
  output: string;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  latencyMs: number;
};

// Read a required env var, or throw a clear error naming it (never its value).
function requireEnv(name: "GEMINI_API_KEY" | "GEMINI_MODEL"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Set it in .env.local.`);
  }
  return value;
}

// Ask the model once. Errors are not caught here: the caller turns them into data.
export async function generate(systemPrompt: string, userPrompt: string): Promise<GenerateResult> {
  const apiKey = requireEnv("GEMINI_API_KEY");
  const model = requireEnv("GEMINI_MODEL");

  const ai = new GoogleGenAI({ apiKey });

  // Exactly ONE request per call. The free tier allows only 5 requests per minute, so the
  // SDK's hidden retries (by default up to 4 more on 408/409/429/5xx) would waste quota and
  // hide real errors; the browser runner decides when to retry instead.
  // - automatic_continuation: false stops the SDK sending extra "continuation" requests
  //   when a reply hits the per-request output limit (we get the partial reply instead).
  // - retries: { strategy: "none" } turns off the SDK's automatic retries.
  // - timeout_ms: 55s, so a stuck call fails before the route's 60s maxDuration.
  const start = performance.now();
  const interaction = await ai.interactions.create(
    {
      model,
      input: userPrompt,
      system_instruction: systemPrompt,
      automatic_continuation: false,
      // Same setting for both variants, so the comparison stays fair; lower thinking makes
      // runs faster and token counts less noisy.
      generation_config: { thinking_level: "low" },
    },
    { retries: { strategy: "none" }, timeout_ms: 55_000 },
  );
  const latencyMs = Math.round(performance.now() - start);

  const usage = interaction.usage;
  return {
    output: interaction.output_text ?? "",
    inputTokens: usage?.total_input_tokens ?? 0,
    outputTokens: usage?.total_output_tokens ?? 0,
    thoughtTokens: usage?.total_thought_tokens ?? 0,
    latencyMs,
  };
}
