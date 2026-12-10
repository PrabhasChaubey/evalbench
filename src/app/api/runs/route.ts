// /api/runs: POST creates a run, GET lists recent runs.

import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { createRun, listRuns } from "@/lib/runs";
import { getTaskById, tasks } from "@/lib/tasks";

// Generic message for database failures: driver errors can contain connection details.
const DB_ERROR = "Database error";

// At most this many new runs in any 24 hours. The site is public and uses our free Gemini
// quota (500 requests per day); a full run uses 24 requests, so 10 runs stays safely under
// it and also stops spam filling our free database.
const DAILY_RUN_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

// Longest custom prompt we accept: enough for a real system prompt, short enough to keep
// every call (and its input tokens) small on the free tier.
const CUSTOM_PROMPT_MAX_CHARS = 600;

const LIMIT_ERROR =
  "Daily run limit reached (10 per day). Please try again tomorrow, or open the seeded run to see a full result.";

// Runs created in the last 24 hours, not counting the seeded showcase run.
// createdAt is stored as an ISO string in UTC ("...Z"), and such strings sort in time
// order, so a plain string comparison against the cutoff works.
async function countRunsLast24h(): Promise<number> {
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const db = await getDb();
  return db.collection("runs").countDocuments({ createdAt: { $gte: since }, seeded: { $ne: true } });
}

// POST { taskIds?: string[]; customPrompt?: string } -> 201 with the new RunRecord.
// Missing taskIds means all tasks; customPrompt (optional) replaces Variant B's system prompt.
export async function POST(request: Request): Promise<Response> {
  // An empty body is allowed and means "all tasks".
  const text = await request.text();
  let body: unknown = {};
  if (text.trim() !== "") {
    try {
      body = JSON.parse(text);
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Body must be a JSON object" }, { status: 400 });
  }

  const raw = (body as { taskIds?: unknown }).taskIds;
  let taskIds: string[];
  if (raw === undefined) {
    taskIds = tasks.map((t) => t.id);
  } else if (Array.isArray(raw) && raw.every((id) => typeof id === "string")) {
    taskIds = [...new Set(raw as string[])]; // drop duplicates, keep order
  } else {
    return Response.json({ error: "taskIds must be an array of strings" }, { status: 400 });
  }

  if (taskIds.length === 0) {
    return Response.json({ error: "taskIds must not be empty" }, { status: 400 });
  }
  const unknown = taskIds.filter((id) => !getTaskById(id));
  if (unknown.length > 0) {
    return Response.json({ error: `Unknown taskIds: ${unknown.join(", ")}` }, { status: 400 });
  }

  // Optional custom prompt: replaces Variant B's system prompt in this run.
  // Validated here and never logged (it is user text).
  const rawPrompt = (body as { customPrompt?: unknown }).customPrompt;
  let customPrompt: string | undefined;
  if (rawPrompt !== undefined) {
    if (typeof rawPrompt !== "string") {
      return Response.json({ error: "The custom prompt must be text." }, { status: 400 });
    }
    customPrompt = rawPrompt.trim();
    if (customPrompt === "") {
      return Response.json({ error: "The custom prompt is empty. Please type a prompt." }, { status: 400 });
    }
    if (customPrompt.length > CUSTOM_PROMPT_MAX_CHARS) {
      return Response.json(
        {
          error: `The custom prompt is too long (${customPrompt.length} characters). Please keep it to ${CUSTOM_PROMPT_MAX_CHARS} characters or fewer.`,
        },
        { status: 400 },
      );
    }
  }

  try {
    // The daily limit counts every new run, custom or not.
    if ((await countRunsLast24h()) >= DAILY_RUN_LIMIT) {
      return Response.json({ error: LIMIT_ERROR }, { status: 429 });
    }
    const run = await createRun(taskIds, customPrompt);
    return Response.json(run, { status: 201 });
  } catch {
    return Response.json({ error: DB_ERROR }, { status: 500 });
  }
}

// GET -> the 50 most recent runs, newest first.
export async function GET(): Promise<Response> {
  // Wait for a real request: with cacheComponents a GET handler that reads no request
  // data would otherwise be prerendered at build time and return a frozen list.
  await connection();
  try {
    return Response.json(await listRuns());
  } catch {
    return Response.json({ error: DB_ERROR }, { status: 500 });
  }
}
