// /api/runs: POST creates a run, GET lists recent runs.

import { connection } from "next/server";
import { createRun, listRuns } from "@/lib/runs";
import { getTaskById, tasks } from "@/lib/tasks";

// Generic message for database failures: driver errors can contain connection details.
const DB_ERROR = "Database error";

// POST { taskIds?: string[] } -> 201 with the new RunRecord. Missing taskIds means all tasks.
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

  try {
    const run = await createRun(taskIds);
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
